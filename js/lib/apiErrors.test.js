import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeApiError, uploadErrorText } from './apiErrors.js';
import { ApiError } from '../api/client.js';

const err = (message, status = 422) => new ApiError({ status, message });

test('field validation errors are split and translated', () => {
  assert.deepEqual(describeApiError(err('name: is required')), { field: 'name', message: 'Обязательное поле' });
  assert.deepEqual(describeApiError(err('kind: must be one of: uk, tsn, tszh')), { field: 'kind', message: 'Недопустимое значение' });
  assert.deepEqual(describeApiError(err('year_built: must be between 1700 and 2200')), { field: 'year_built', message: 'Должно быть от 1700 до 2200' });
  assert.deepEqual(
    describeApiError(err('person_id: exactly one of person_id and legal_entity_id must be set')),
    { field: 'person_id', message: 'Укажите физлицо или юрлицо' },
  );
});

test('unknown reason keeps original text at the field', () => {
  assert.deepEqual(describeApiError(err('foo: something new')), { field: 'foo', message: 'something new' });
});

test('conflicts use constraint-specific messages', () => {
  assert.equal(
    describeApiError(err('already exists: premises_building_id_kind_number_key', 409)).message,
    'Помещение с таким видом и номером уже есть в этом доме',
  );
  assert.equal(describeApiError(err('already exists: unknown_key', 409)).message, 'Такая запись уже есть');
});

test('foreign key message depends on action', () => {
  const e = err('referenced or dependent record conflict: ownerships_premises_id_fkey');
  assert.match(describeApiError(e, { action: 'delete' }).message, /Нельзя удалить/);
  assert.equal(describeApiError(e).message, 'Связанная запись не найдена');
});

test('share sum error goes to share field', () => {
  assert.deepEqual(
    describeApiError(err('sum of ownership shares for the premises exceeds 1')),
    { field: 'share_num', message: 'Сумма долей собственников превысит 1' },
  );
});

test('contact validation errors are translated and attached to the list field', () => {
  assert.deepEqual(
    describeApiError(err('phones: "12-34": must contain at least 5 digits')),
    { field: 'phones', message: '«12-34»: в номере должно быть не меньше 5 цифр' },
  );
  assert.deepEqual(
    describeApiError(err('emails: "abc": is not a valid email')),
    { field: 'emails', message: '«abc»: некорректный адрес' },
  );
  assert.deepEqual(describeApiError(err('phones: must contain at most 10 items')), { field: 'phones', message: 'Не больше 10 значений' });
});

test('soft-delete guards are translated', () => {
  assert.equal(
    describeApiError(err('cannot delete: has active premises')).message,
    'Нельзя удалить: есть действующие помещения. Сначала удалите их.',
  );
  assert.equal(
    describeApiError(err('cannot delete: has active account holders')).message,
    'Нельзя удалить: есть действующие плательщики. Сначала удалите их.',
  );
  assert.equal(
    describeApiError(err('cannot save: building is deleted')).message,
    'Связанная запись удалена: дом. Сначала восстановите её.',
  );
  assert.equal(
    describeApiError(err('cannot save: legal entity is deleted')).message,
    'Связанная запись удалена: юрлицо. Сначала восстановите её.',
  );
});

test('import row errors', async () => {
  const { describeImportRowError } = await import('./apiErrors.js');
  assert.equal(describeImportRowError('last_name is required'), 'не заполнено: фамилия');
  assert.equal(describeImportRowError('area: "abc" is not a positive number'), 'площадь «abc» — нужно число больше нуля');
  assert.equal(describeImportRowError('duplicate account "0001" (already in row 4)'), 'повтор: лицевой счёт «0001» уже в строке 4');
  assert.equal(describeImportRowError('something new'), 'something new');
});

test('import errors: row prefix from DB conflicts and file errors', () => {
  assert.equal(
    describeApiError(err('row 7: already exists: personal_accounts_number_key', 409)).message,
    'Строка 7: Лицевой счёт с таким номером уже есть',
  );
  assert.equal(describeApiError(err('not a valid xlsx file: zip: not a valid zip file')).message, 'Не удалось прочитать файл: нужен xlsx (Excel)');
  assert.equal(describeApiError(err('building not found', 404)).message, 'Дом не найден');
});

test('payments and registry errors', () => {
  assert.deepEqual(describeApiError(err('amount: must have at most 2 decimal places')), { field: 'amount', message: 'Не больше двух знаков после запятой' });
  assert.deepEqual(describeApiError(err('number: must contain exactly 20 digits')), { field: 'number', message: 'Должно быть ровно 20 цифр' });
  const dup = describeApiError(err('registry file already loaded: registry 7', 409));
  assert.equal(dup.registryId, 7);
  assert.equal(dup.message, 'Этот файл уже загружен: реестр № 7');
  assert.equal(describeApiError(err('all 10 payments of the file are already loaded', 409)).message, 'Все платежи файла (10) уже загружены раньше');
  assert.equal(describeApiError(err('already exists: incoming_payments_external_id_key', 409)).message, 'Платёж с таким номером операции уже есть на этом счёте');
  assert.equal(describeApiError(err('cannot delete: has active incoming payments')).message, 'Нельзя удалить: есть действующие входящие платежи. Сначала удалите их.');
  assert.equal(describeApiError(err('row 3: already exists: incoming_payments_external_id_key', 409)).message, 'Строка 3: Платёж с таким номером операции уже есть на этом счёте');
});

test('registry row errors are translated', async () => {
  const { describeImportRowError } = await import('./apiErrors.js');
  assert.equal(describeImportRowError('date "2026-01-03": expected dd-mm-yyyy'), 'дата «2026-01-03»: нужен формат дд-мм-гггг');
  assert.equal(describeImportRowError('expected 13 fields, got 5'), 'ожидалось полей: 13, найдено: 5');
});

test('statement errors', async () => {
  const { describeImportRowError } = await import('./apiErrors.js');
  const dup = describeApiError(err('statement file already loaded: statement 3', 409));
  assert.equal(dup.statementId, 3);
  assert.equal(dup.message, 'Эта выписка уже загружена: № 3');
  assert.equal(describeApiError(err('bank account 40703810338000009999 is not in the system', 404)).message, 'Банковский счёт 40703810338000009999 не найден в системе');
  assert.equal(describeImportRowError('amount "abc" is not valid'), 'сумма «abc» неверна');
  assert.equal(describeApiError(err('row 4: already exists: incoming_payments_dedup_key_key', 409)).message, 'Строка 4: Такая операция из выписки уже есть на этом счёте');
});

test('rule errors map to the action/conditions fields', () => {
  assert.deepEqual(describeApiError(err('action.type: must be set_category for outgoing payments')), { field: 'action', message: 'для исходящих платежей правило может только ставить категорию' });
  assert.deepEqual(describeApiError(err('action.pattern: must contain a capture group')), { field: 'action', message: 'в выражении нужна группа захвата в скобках, например (\\d+)' });
  assert.deepEqual(describeApiError(err('action.premises_id: is required')), { field: 'action', message: 'Обязательное поле' });
  assert.deepEqual(describeApiError(err('conditions: condition 2: amount "x" is not a number')), { field: 'conditions', message: 'Условие 2: сумма «x» — не число' });
  assert.equal(describeApiError(err('assignment run is already rolled back', 409)).message, 'Этот запуск уже откатан');
});




test('1C statement errors', () => {
  assert.match(describeApiError(err('not a 1C client-bank exchange file (1CClientBankExchange header is missing)')).message, /нет строки 1CClientBankExchange/);
  assert.equal(describeApiError(err('unsupported 1C format version "2.0" (supported: 1.xx, usually 1.03)')).message, 'Версия формата 1С «2.0» не поддерживается (нужна 1.03)');
  const day = describeApiError(err('day totals do not match the documents (2 days): 4070 05.01.2026: debit 0.00 in the section, 0.00 in documents; credit 999.00 in the section, 100.50 in documents')).message;
  assert.match(day, /Итоги по дням в файле не совпадают с суммой документов \(дней: 2\)/);
  assert.match(day, /выгрузите период из банка заново/);
  assert.equal(describeApiError(err('the file has no payment documents')).message, 'В файле нет платёжных документов');
});


test('upload errors say what happened and what to do', () => {
  assert.match(uploadErrorText(err('Не удалось связаться с сервером', 0)), /соединение оборвано.*по одному/s);
  assert.match(uploadErrorText(err('x', 413)), /Слишком большой запрос/);
  assert.match(uploadErrorText(err('x', 504)), /не дождался/);
  assert.match(uploadErrorText(err('x', 500)), /logs\/dom-backend\.log/);
  assert.equal(uploadErrorText(err('building not found', 404)), 'Дом не найден');
});

test('export errors are translated', () => {
  assert.match(describeApiError(err('payments belong to several bank accounts')).message, /только одного банковского счёта/);
  assert.match(describeApiError(err('no payments to export')).message, /Нет платежей для выгрузки/);
  assert.match(describeApiError(err('too many payments: at most 20000 per registry')).message, /не больше 20000/);
  assert.match(describeApiError(err('too many payments: at most 20000 for export')).message, /В выгрузке не больше 20000/);
  assert.match(describeApiError(err('selection changed: expected 5 payments, found 7', 409)).message, /было 5, стало 7/);
});

test('user and permission errors are translated', () => {
  assert.equal(describeApiError(err('forbidden', 403)).message, 'Недостаточно прав для этого действия');
  assert.match(describeApiError(err('cannot remove the last admin', 409)).message, /последнего администратора/);
  assert.equal(describeApiError(err('already exists: users_username_key', 409)).message, 'Пользователь с таким логином уже есть');
  assert.deepEqual(describeApiError(err('username: must be 3-50 characters')), { field: 'username', message: 'От 3 до 50 символов' });
  assert.deepEqual(describeApiError(err('username: must not contain spaces')), { field: 'username', message: 'Без пробелов' });
  assert.deepEqual(describeApiError(err('password: must be at least 8 characters')), { field: 'password', message: 'Не короче 8 символов' });
  assert.deepEqual(describeApiError(err('new_password: must be at least 8 characters')), { field: 'new_password', message: 'Не короче 8 символов' });
  assert.deepEqual(describeApiError(err('current_password: is incorrect')), { field: 'current_password', message: 'Неверный пароль' });
});

test('mail errors are translated', () => {
  assert.equal(describeApiError(err('mail is not configured', 409)).message, 'Почта не настроена на сервере');
  assert.match(describeApiError(err('mail sync is already running', 409)).message, /уже идёт/);
});

test('meter validation errors are translated', () => {
  assert.deepEqual(describeApiError(err('t1: must not be less than previous reading')), { field: 't1', message: 'Меньше предыдущего показания' });
  assert.deepEqual(describeApiError(err('t3: is required for this meter')), { field: 't3', message: 'Обязательно для этого счётчика' });
  assert.deepEqual(describeApiError(err('initial_t1: must have at most 3 decimal places')), { field: 'initial_t1', message: 'Не больше трёх знаков после запятой' });
  assert.deepEqual(describeApiError(err('reading_date: must not be before the meter installation date')), { field: 'reading_date', message: 'Раньше ввода счётчика в эксплуатацию' });
  assert.equal(describeApiError(err('already exists: meters_serial_number_key', 409)).message, 'Счётчик с таким номером и видом ресурса уже есть');
  assert.equal(describeApiError(err('already exists: meter_readings_meter_date_key', 409)).message, 'Показание на эту дату уже есть');
  assert.match(describeApiError(err('cannot delete: has active meters')).message, /действующие счётчики/);
  assert.match(describeApiError(err('cannot delete: has active readings')).message, /действующие показания/);
});

test('ошибки загрузки показаний счётчиков', async () => {
  const { describeApiError, describeImportRowError } = await import('./apiErrors.js');
  assert.equal(describeImportRowError('premises number is required'), 'не заполнен номер квартиры');
  assert.equal(describeImportRowError('t2: "abc" is not a number'), 'Т2: «abc» — не число');
  assert.equal(describeImportRowError('t1: must not be negative'), 'Т1: показание не может быть отрицательным');
  assert.equal(describeImportRowError('duplicate meter number "5" (already in row 2)'), 'повтор: номер счётчика «5» уже в строке 2');
  const msg = (raw) => describeApiError(Object.assign(new Error(raw), { status: 422 })).message;
  assert.equal(msg('row 4: premises: apartment "99" not found in this building'), 'Строка 4: квартира «99» не найдена в этом доме');
  assert.equal(msg('row 3: meter "7" belongs to another premises'), 'Строка 3: счётчик «7» установлен в другом помещении');
  assert.equal(msg('row 3: t1: must not be less than previous reading'), 'Строка 3: Меньше предыдущего показания');
});

test('ошибки услуг и тарифов', async () => {
  const { describeApiError } = await import('./apiErrors.js');
  const msg = (raw, status = 422) => describeApiError(Object.assign(new Error(raw), { status })).message;
  assert.match(msg('already exists: service_tariffs_no_overlap', 409), /пересекается с другим тарифом/);
  assert.match(msg('already exists: services_org_kind_name_key', 409), /Услуга с таким названием/);
  assert.equal(msg('component_ids: must contain at least 1 item'), 'Выберите хотя бы 1');
  assert.match(msg('component_ids: components must be plain services of the same organization, unit and account purpose'), /простые/);
  assert.match(msg('cannot delete: has active composite services'), /составные услуги/);
  assert.match(msg('already exists: service_norms_no_overlap', 409), /другим нормативом/);
  assert.match(msg('already exists: tariffs_org_name_key', 409), /Тариф с таким названием/);
  assert.match(msg('already exists: tariff_prices_no_overlap', 409), /другой ценой/);
  assert.match(msg('tariff does not match service organization or unit'), /той же организации/);
  assert.match(msg('service has own tariffs'), /собственные цены/);
  assert.match(msg('service uses a catalog tariff'), /справочника тарифов/);
  assert.match(msg('tariff is used by services'), /используют услуги/);
  assert.match(msg('service_id: service already uses a catalog tariff'), /уже берёт цену/);
  assert.match(msg('cannot delete: has active prices'), /цены/);
  assert.match(msg('unit: must be gcal for an area-norm service'), /Гкал/);
  assert.match(msg('service has no norms'), /только у услуги/);
  assert.match(msg('building belongs to another organization'), /другой организации/);
  assert.match(msg('cannot delete: has active norms'), /нормативы/);
  assert.match(msg('cannot delete: has active service norms'), /нормативы услуг/);
});

test('ошибки расчёта и показаний по месяцам', async () => {
  const { describeApiError } = await import('./apiErrors.js');
  const msg = (raw, status = 422) => describeApiError(Object.assign(new Error(raw), { status })).message;
  assert.match(msg('already exists: meter_readings_meter_period_key', 409), /за этот месяц/);
  assert.match(msg('meter_ids: meters must be common meters of the service resource, with the service tariff, in a building of the service organization'), /общедомовые счётчики/);
  assert.match(msg('period: month must be YYYY-MM'), /ГГГГ-ММ/);
});

test('ошибки назначения услуг счетам', async () => {
  const { describeApiError } = await import('./apiErrors.js');
  const err = (raw, status = 422) => describeApiError(Object.assign(new Error(raw), { status }));
  assert.match(err('already exists: account_services_no_overlap', 409).message, /пересекающийся период/);
  assert.match(err('service purpose does not match account purpose').message, /Тип лицевого счёта/);
  assert.match(err('service is not available for this premises kind').message, /виду помещений|видов помещений|виду/);
  assert.match(err('service is not active').message, /выключена/);
  assert.match(err('valid_from: the new period overlaps other assignments of the same service on 3 accounts').message, /пересекается.*: 3/);
  assert.equal(err('quantity is required for this service').field, 'quantity');
  assert.match(err('cannot delete: has active account services').message, /назначения услуг/);
  assert.match(err('cannot save: service is deleted').message, /услуга/);
});

test('справочник видов помещений', () => {
  assert.match(describeApiError(err('already exists: premises_kinds_code_uq')).message, /таким кодом/);
  assert.match(describeApiError(err('already exists: premises_kinds_name_uq')).message, /таким названием/);
  const changed = describeApiError(err('code: cannot be changed'));
  assert.equal(changed.field, 'code');
  assert.match(changed.message, /менять нельзя/);
  assert.equal(describeApiError(err('code: must be a code of 1 to 40 latin lowercase letters, digits or underscores, starting with a letter')).field, 'code');
  assert.match(describeApiError(err('cannot save: premises kind is unknown or deleted')).message, /Вид помещения/);
  assert.match(describeApiError(err('cannot save: kinship is unknown or deleted')).message, /Родство не найдено/);
  assert.match(describeApiError(err('cannot save: premises kind does not allow residents')).message, /не бывает проживающих/);
  assert.match(describeApiError(err('cannot save: premises kind allows a single owner')).message, /один собственник/);
  assert.match(describeApiError(err('cannot delete: has active premises'), { action: 'delete' }).message, /помещения/);
});


test('ошибки договоров Мосводоканала понятны администратору', () => {
  assert.match(describeApiError(new Error('tariff_ids: must be active m3 tariffs of the same organization')).message, /м³ одной организации/);
  assert.match(describeApiError(new Error('meter_ids: meter already belongs to another water contract')).message, /другой договор Мосводоканала/);
  assert.match(describeApiError(new Error('tariff is used by water contracts')).message, /Мосводоканала/);
  assert.match(describeApiError(new Error('meter is used by water contracts')).message, /дату окончания работы/);
});


test('ошибки решений по въезду понятны администратору', () => {
 assert.match(describeApiError(err('gate: request status changed')).message, /Статус заявки уже изменился/);
 assert.match(describeApiError(err('gate: property or expiry is no longer eligible')).message, /право собственности утрачено/);
});

test('при смене назначения ЛС объясняется запрет переноса', () => {
  assert.equal(describeApiError(err('payment account purpose mismatch')).message,
    'Перенос между лицевыми счетами ЖКУ и капитального ремонта запрещён.');
});
