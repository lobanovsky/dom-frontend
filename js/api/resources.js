import { client } from './client.js';
import { maybeGzip } from '../lib/gzip.js';
import { setPremisesKinds, setKinships } from '../lib/labels.js';

// Тонкая обёртка над CRUD-маршрутами бэкенда: /api/v1/<name>[/<id>].
function resource(name) {
  const base = `/api/v1/${name}`;
  return {
    list: (query) => client.get(base, { query }),
    get: (id) => client.get(`${base}/${id}`),
    create: (body) => client.post(base, body),
    update: (id, body) => client.put(`${base}/${id}`, body),
    // Удаление мягкое: запись уходит в «удалённые» и её можно восстановить.
    remove: (id) => client.delete(`${base}/${id}`),
    restore: (id) => client.post(`${base}/${id}/restore`),
  };
}

// Пользователи системы (только администратор): list/create/update; удаления нет — пользователя отключают (active: false).
export const usersApi = {
  list: (query) => client.get('/api/v1/users', { query }),
  create: (body) => client.post('/api/v1/users', body),
  update: (id, body) => client.put(`/api/v1/users/${id}`, body),
  logins: (query) => client.get('/api/v1/users/logins', { query }), // история входов, новые сверху
};

export const organizationsApi = resource('organizations');
export const buildingsApi = {
  ...resource('buildings'),
  // Реестр собственников дома в PDF на дату (по умолчанию сегодня): {blob, fileName}.
  ownersRegistryPdf: (id, date) => client.download(`/api/v1/buildings/${id}/owners-registry`, { query: date ? { date } : undefined }),
  // Импорт помещений, собственников и счетов из xlsx; kind — вид помещений файла.
  importFile: (id, kind, file) => {
    const body = new FormData();
    body.set('kind', kind);
    body.set('file', file);
    return client.post(`/api/v1/buildings/${id}/import`, body);
  },
};
export const premisesApi = {
  ...resource('premises'),
  receiptPeriods: (id) => client.get(`/api/v1/premises/${id}/receipt-periods`),
  receipt: (id, period) => client.download(`/api/v1/premises/${id}/receipt`, { query: { period } }),
  ownerships: (id, query) => client.get(`/api/v1/premises/${id}/ownerships`, { query }),
  accounts: (id, query) => client.get(`/api/v1/premises/${id}/accounts`, { query }),
};
// Помещения, которыми владелец владеет сегодня.
export const personsApi = {
  ...resource('persons'),
  properties: (id) => client.get(`/api/v1/persons/${id}/properties`),
  // Отчёт «физлица и их недвижимость» в PDF на дату (по умолчанию сегодня): {blob, fileName}.
  propertiesReportPdf: (date) => client.download('/api/v1/persons/properties-report', { query: date ? { date } : undefined }),
};
export const legalEntitiesApi = {
  ...resource('legal-entities'),
  properties: (id) => client.get(`/api/v1/legal-entities/${id}/properties`),
};
export const ownershipsApi = resource('ownerships');
export const residenciesApi = resource('residencies');
// calculation: расчёт стоимости услуг счёта за месяц (period — «2026-10»), ничего не сохраняет.
export const accountsApi = {
  ...resource('accounts'),
  calculation: (id, period) => client.get(`/api/v1/accounts/${id}/calculation`, { query: { period } }),
};
export const accountHoldersApi = resource('account-holders');

// Счётчики воды и электроэнергии (индивидуальные у помещений, общедомовые у дома) и их показания.
export const metersApi = {
  ...resource('meters'),
  applyMeterDefaultReading: (id) => client.post(`/api/v1/meters/${id}/apply-defaults`, {}),
  applyDefaultReadings: () => client.post('/api/v1/meter-readings/apply-defaults', {}),
  exportExcel: (query) => client.download('/api/v1/meters/export', { query }),
};
export const electricityApi = {
  createContract: (body) => client.post('/api/v1/electricity-contracts', body),
  archiveContract: (id) => client.delete(`/api/v1/electricity-contracts/${id}`),
  listContracts: () => client.get('/api/v1/electricity-contracts'),
  updateContract: (id, body) => client.put(`/api/v1/electricity-contracts/${id}`, body),
  calculation: (period) => client.get('/api/v1/electricity-contracts/calculation', { query: { period } }),
};
export const waterApi = {
  sendHotWaterReport: (period) => client.post('/api/v1/water-contracts/hot-water-report/send?period=' + encodeURIComponent(period), {}),
  hotWaterReport: (period) => client.download('/api/v1/water-contracts/hot-water-report', { query: { period } }),
  createContract: (body) => client.post('/api/v1/water-contracts', body),
  archiveContract: (id) => client.delete(`/api/v1/water-contracts/${id}`),
  listContracts: () => client.get('/api/v1/water-contracts'),
  updateContract: (id, body) => client.put(`/api/v1/water-contracts/${id}`, body),
  calculation: (period) => client.get('/api/v1/water-contracts/calculation', { query: { period } }),
};
export const debtorsApi = {
  reports: () => client.get('/api/v1/debtors/reports'),
  list: (period) => client.get('/api/v1/debtors', { query: { period } }),
  undoReport: (period) => client.delete(`/api/v1/debtors/reports/${encodeURIComponent(period)}`),
  exportExcel: (query) => client.download('/api/v1/debtors/export', { query }),
  import: (period, file) => {
    const body = new FormData();
    body.set('period', period);
    body.set('file', file);
    return client.post('/api/v1/debtors/import', body);
  },
};
export const servicesApi = resource('services');
// Справочник тарифов («Электроэнергия Т1») с ценами по периодам: цены услуг ведутся только здесь, услуга ссылается на тариф.
export const tariffsApi = resource('tariffs');
export const tariffPricesApi = resource('tariff-prices');
// Нормативы услуг «площадь × норматив» (Гкал на м²) по домам и периодам.
export const serviceNormsApi = resource('service-norms');
// Назначения услуг лицевым счетам. bulk*: массовое назначение услуги подходящим счетам (preview ничего не пишет), bulkClose — закрыть датой, bulkPeriod* — массово заменить период назначений.
export const accountServicesApi = {
  ...resource('account-services'),
  bulkPreview: (body) => client.post('/api/v1/account-services/bulk/preview', body),
  bulkApply: (body) => client.post('/api/v1/account-services/bulk', body),
  saveServiceKinds: (body) => client.post('/api/v1/account-services/service-kinds', body),
  bulkRemove: (body) => client.post('/api/v1/account-services/bulk-remove', body),
  bulkClose: (body) => client.post('/api/v1/account-services/bulk-close', body),
  bulkPeriodPreview: (body) => client.post('/api/v1/account-services/bulk-period/preview', body),
  bulkPeriodApply: (body) => client.post('/api/v1/account-services/bulk-period', body),
};
export const meterReadingsApi = {
  exportExcel: (query) => client.download('/api/v1/meter-readings/export', { query }),
  ...resource('meter-readings'),
  // Загрузка показаний одного ресурса дома из xlsx на дату readingDate за расчётный месяц period («2026-10», пусто — месяц даты); installedAt задан — неизвестные счётчики создаются.
  importFile: ({ buildingId, resource: kind, readingDate, period, installedAt, file }) => {
    const body = new FormData();
    body.set('building_id', String(buildingId));
    body.set('resource', kind);
    body.set('reading_date', readingDate);
    if (period) body.set('period', period);
    if (installedAt) body.set('installed_at', installedAt);
    body.set('file', file);
    return client.post('/api/v1/meter-readings/import', body);
  },
  importUM31File: ({ buildingId, averageMonths, file, confirmHighUsage = false }) => {
    const body = new FormData();
    body.set('building_id', String(buildingId));
    body.set('average_months', String(averageMonths));
    body.set('confirm_high_usage', String(confirmHighUsage));
    body.set('file', file);
    return client.post('/api/v1/meter-readings/import-um31', body);
  },
  importPulsarFile: ({ buildingId, file, confirmHighUsage = false }) => {
    const body = new FormData();
    body.set('building_id', String(buildingId));
    body.set('confirm_high_usage', String(confirmHighUsage));
    body.set('file', file);
    return client.post('/api/v1/meter-readings/import-pulsar', body);
  },
  importHistory: (query = {}) => client.get('/api/v1/meter-reading-imports', { query }),
  undoImport: (id) => client.post(`/api/v1/meter-reading-imports/${id}/undo`, {}),
};

// Справочник видов помещений. Подписи и списки выбора по всему интерфейсу берутся из lib/labels.js#premisesKinds,
// поэтому после входа и после любой правки справочника его содержимое перезагружается.
export async function refreshPremisesKinds() {
  try {
    const { items } = await client.get('/api/v1/premises-kinds', { query: { limit: 200 } });
    setPremisesKinds(items);
  } catch {
    // остаются прежние значения; ошибку сети уже показал общий обработчик
  }
}

const premisesKindsResource = resource('premises-kinds');
const thenRefresh = (call) => async (...args) => {
  const result = await call(...args);
  await refreshPremisesKinds();
  return result;
};
export const premisesKindsApi = {
  ...premisesKindsResource,
  create: thenRefresh(premisesKindsResource.create),
  update: thenRefresh(premisesKindsResource.update),
  remove: thenRefresh(premisesKindsResource.remove),
  restore: thenRefresh(premisesKindsResource.restore),
};

// Справочник родства: подписи и список выбора в форме проживающего берутся из lib/labels.js#relations,
// поэтому после входа и после любой правки справочника его содержимое перезагружается.
export async function refreshKinships() {
  try {
    const { items } = await client.get('/api/v1/kinships', { query: { limit: 200 } });
    setKinships(items);
  } catch {
    // остаются прежние значения; ошибку сети уже показал общий обработчик
  }
}

const kinshipsResource = resource('kinships');
const kinshipsThenRefresh = (call) => async (...args) => {
  const result = await call(...args);
  await refreshKinships();
  return result;
};
export const kinshipsApi = {
  ...kinshipsResource,
  create: kinshipsThenRefresh(kinshipsResource.create),
  update: kinshipsThenRefresh(kinshipsResource.update),
  remove: kinshipsThenRefresh(kinshipsResource.remove),
  restore: kinshipsThenRefresh(kinshipsResource.restore),
};

// Платежи. Банковский счёт организации (bank-accounts) — не лицевой счёт помещения (accounts).
export const bankAccountsApi = resource('bank-accounts');
export const paymentCategoriesApi = resource('payment-categories');
// exportExcel(query) — выгрузка в Excel по тем же фильтрам, что у списка: {blob, fileName}.
export const incomingPaymentsApi = {
  ...resource('incoming-payments'),
  exportExcel: (query) => client.download('/api/v1/incoming-payments/export', { query }),
};
export const outgoingPaymentsApi = {
  ...resource('outgoing-payments'),
  exportExcel: (query) => client.download('/api/v1/outgoing-payments/export', { query }),
};
// Контрагенты из платежей (только чтение): ?direction=outgoing|incoming, ?q=.
export const counterpartiesApi = {
  list: (query) => client.get('/api/v1/counterparties', { query }),
};
export const paymentRegistriesApi = {
  list: (query) => client.get('/api/v1/payment-registries', { query }),
  get: (id) => client.get(`/api/v1/payment-registries/${id}`),
  // Повторное сопоставление реестров с платежами выписок: {linked, unmatched:[{registry_id, file_name, reason}]}.
  relink: () => client.post('/api/v1/payment-registries/relink', {}),
  // Ссылка на исходный файл реестра (cookie-сессия, тот же origin).
  fileUrl: (id) => `/api/v1/payment-registries/${id}/file`,
  // Один запрос: реестры .txt и/или zip-архивы; счёт бэкенд определяет по номеру или коду реестра в имени файла.
  importFiles: async (files) => {
    const body = new FormData();
    for (const file of await Promise.all(files.map(maybeGzip))) body.append('file', file);
    return client.post('/api/v1/payment-registries/import', body);
  },
};

// Выгрузка входящих платежей в реестр Сбер-формата для внешней системы. Фильтр платежей уходит параметрами запроса
// (как у списка входящих), выбор — телом (lib/paymentExport.js#exportBody).
export const paymentExportsApi = {
  list: (query) => client.get('/api/v1/payment-exports', { query }),
  preview: (query, body) => client.post('/api/v1/payment-exports/preview', body, { query }),
  create: (query, body) => client.post('/api/v1/payment-exports', body, { query }),
  // Отзыв: платежи снова считаются невыгруженными.
  revoke: (id) => client.delete(`/api/v1/payment-exports/${id}`),
  fileUrl: (id) => `/api/v1/payment-exports/${id}/file`,
};

// Корректировочные реестры: файл с условным платежом на лицевой счёт (смена собственника), платежи в системе не создаются.
export const adjustmentRegistriesApi = {
  setComment: (id, comment) => client.put(`/api/v1/adjustment-registries/${id}/comment`, { comment }),
  fromTransfer: (id) => client.post(`/api/v1/payment-transfers/${id}/adjustment`),
  setUploaded: (id, uploaded) => client.post(`/api/v1/adjustment-registries/${id}/${uploaded ? 'uploaded' : 'unuploaded'}`),
  list: (query) => client.get('/api/v1/adjustment-registries', { query }),
  create: (body) => client.post('/api/v1/adjustment-registries', body),
  resolve: (id) => client.post(`/api/v1/adjustment-registries/${id}/resolve`),
  unresolve: (id) => client.post(`/api/v1/adjustment-registries/${id}/unresolve`),
  remove: (id) => client.delete(`/api/v1/adjustment-registries/${id}`),
  filePath: (id) => `/api/v1/adjustment-registries/${id}/file`,
  download: (id) => client.download(`/api/v1/adjustment-registries/${id}/file`),
};

// Банковские выписки (xlsx). Счёт определяется из шапки файла.
export const bankStatementsApi = {
  list: (query) => client.get('/api/v1/bank-statements', { query }),
  get: (id) => client.get(`/api/v1/bank-statements/${id}`),
  fileUrl: (id) => `/api/v1/bank-statements/${id}/file`,
  importFiles: async (files) => {
    const body = new FormData();
    // Большие .txt сжимаются в браузере: загрузка укладывается в таймаут прокси даже на медленном канале.
    for (const file of await Promise.all(files.map(maybeGzip))) body.append('file', file);
    return client.post('/api/v1/bank-statements/import', body);
  },
};

// Получение выписок напрямую из банка (Sber API): состояние, запуск, токены.
// Реестры из почты: статус и журнал запусков, ручная проверка ящика (только администратор).
export const mailApi = {
  status: () => client.get('/api/v1/mail/status'),
  sync: () => client.post('/api/v1/mail/sync'),
};

export const sberApi = {
  status: () => client.get('/api/v1/sber/status'),
  sync: (body) => client.post('/api/v1/sber/sync', body),
  balances: () => client.get('/api/v1/sber/balances'),
  setTokens: (refreshToken) => client.put('/api/v1/sber/tokens', { refresh_token: refreshToken }),
};

// Правила определения лицевых счетов и запуски определения (предпросмотр, применение, откат).
export const paymentRulesApi = {
  ...resource('payment-rules'),
  reorder: (ids) => client.post('/api/v1/payment-rules/reorder', { ids }),
};
export const paymentAssignmentsApi = {
  preview: (body) => client.post('/api/v1/payment-assignments/preview', body),
  apply: (body) => client.post('/api/v1/payment-assignments', body),
  runs: (query) => client.get('/api/v1/payment-assignments', { query }),
  rollback: (id) => client.post(`/api/v1/payment-assignments/${id}/rollback`),
};

// Управление кабинетами собственников, доступно только администратору.
export const residentAccessApi = {
 usage: () => client.get('/api/v1/resident-access/usage'),
 list: (ids) => client.get('/api/v1/resident-access', { query: { person_ids: ids.join(',') } }),
 get: (id) => client.get(`/api/v1/resident-access/${id}`),
 update: (id, body) => client.put(`/api/v1/resident-access/${id}`, body),
 invite: (id, body) => client.post(`/api/v1/resident-access/${id}/invite`, body),
 setPassword: (id, body) => client.put(`/api/v1/resident-access/${id}/password`, body),
 inviteOwners: () => client.post('/api/v1/resident-access/invite-owners', {}),
};

// Заявки на въезд доступны только администратору и охране.
export const gateApi = {
 list: (query) => client.get('/api/v1/gate-access', { query }),
 lookupPhone: (phone) => client.get('/api/v1/gate-access/lookup', { query: { phone } }),
 lookupRecipient: (recipient) => client.get('/api/v1/gate-access/lookup', { query: { recipient } }),
 lookupVehicle: (vehicle) => client.get('/api/v1/gate-access/lookup', { query: { vehicle } }),
 create: (body) => client.post('/api/v1/gate-access', body),
 restore: (id) => client.post(`/api/v1/gate-access/${id}/restore`, {}),
 events: (id) => client.get(`/api/v1/gate-access/${id}/events`),
 decision: (id, body) => client.post(`/api/v1/gate-access/${id}/decision`, body),
 update: (id, body) => client.put(`/api/v1/gate-access/${id}`, body),
 updateVehicle: (id, body) => client.put(`/api/v1/gate-vehicles/${id}`, body),
 deleteVehicle: (id) => client.delete(`/api/v1/gate-vehicles/${id}`),
 remove: (id) => client.delete(`/api/v1/gate-access/${id}`),
};

export const gateServiceAccessApi = {
 list: () => client.get('/api/v1/gate-service-accesses'),
 create: (body) => client.post('/api/v1/gate-service-accesses', body),
 rename: (id, name) => client.put(`/api/v1/gate-service-accesses/${id}/name`, { name }),
 revoke: (id, zone) => client.post(`/api/v1/gate-service-accesses/${id}/${zone}/revoke`),
};

export const transfersApi = {
  ...resource('payment-transfers'),
  cancel: (id) => client.post(`/api/v1/payment-transfers/${id}/cancel`, {}),
};

export const billingApi = {
  periods: () => client.get('/api/v1/billing'),
  detail: id => client.get(`/api/v1/billing/${id}`),
  run: body => client.post('/api/v1/billing/runs', body),
  history: (id, month) => client.get(`/api/v1/accounts/${id}/billing`, { query: { month } }),
  export: id => client.download(`/api/v1/billing/${id}/export`),
};

export const paperReceiptsApi = {
  list: id => client.get(`/api/v1/buildings/${id}/paper-receipts`),
  set: (id, enabled) => client.put(`/api/v1/premises/${id}/paper-receipt`, { enabled }),
  pdf: (id, period) => client.download(`/api/v1/buildings/${id}/paper-receipts/pdf`, { query: { period } }),
};
