import { client } from '../../api/client.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { el } from '../../lib/dom.js';
import { formatDate, formatPhone } from '../../lib/format.js';
import { loadPageSize, savePageSize } from '../../lib/pageSize.js';
import { createPager } from '../../ui/pager.js';
import { renderTable } from '../../ui/table.js';

const moscowDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
});

const openingMethods = new Map([
  ['progressive_web_apps', 'Мобильное приложение'],
  ['приложение', 'Мобильное приложение'],
  ['мобильное приложение', 'Мобильное приложение'],
  ['call', 'Звонок'],
  ['звонок', 'Звонок'],
]);

function openingMethod(method) {
  return openingMethods.get(method?.trim().toLowerCase()) || method || '—';
}

function passageLabel({ name, direction }) {
  const arrow = direction === 'Заехать' ? '↑' : direction === 'Выехать' ? '↓' : '';
  return [name, arrow, direction].filter(Boolean).join(' ');
}

function passageWithIcon(device) {
  const icon = device.name === 'Двор' ? '🏠' : device.name === 'Паркинг' ? '🅿️' : '';
  return el('span', {}, [
    icon ? el('span', { 'aria-hidden': 'true' }, icon + ' ') : null,
    passageLabel(device),
  ]);
}

export function gatePassageLogPage(container) {
  let offset = 0;
  let pageSize = loadPageSize();
  let sequence = 0;
  let syncing = false;
  let devicesByID = new Map();
  let phoneTimer;
  const date = el('input', { type: 'date', value: moscowDate.format(new Date()), required: true });
  const phone = el('input', { type: 'search', inputmode: 'tel', placeholder: 'Например, 930' });
  const deviceOptions = el('div', { class: 'passage-device-options', role: 'group', 'aria-labelledby': 'passage-device-label' });
  const deviceFilter = el('div', { class: 'field', hidden: true }, [
    el('span', { id: 'passage-device-label' }, 'Проезд'), deviceOptions,
  ]);
  let deviceInputs = [];
  const host = el('div', {});
  const syncStatus = el('p', { role: 'status', hidden: true });
  const syncButton = el('button', { type: 'submit', class: 'btn' }, 'Обновить');
  const pager = createPager({
    pageSize,
    onPrevious: () => { offset = Math.max(0, offset - pageSize); load(); },
    onNext: () => { offset += pageSize; load(); },
    onSizeChange: (size) => { pageSize = size; savePageSize(size); refresh(); },
  });
  const filters = el('form', { class: 'table-toolbar', onsubmit: (event) => {
    event.preventDefault();
    sync();
  } }, [
    el('label', { class: 'field' }, [el('span', {}, 'Дата'), date]),
    el('label', { class: 'field' }, [el('span', {}, 'Телефон'), phone]),
    deviceFilter,
    syncButton,
  ]);
  deviceOptions.addEventListener('change', () => { protectLastDevice(); syncStatus.hidden = true; refresh(); });
  date.addEventListener('change', () => { syncStatus.hidden = true; if (date.validity.valid) refresh(); });
  phone.addEventListener('input', () => {
    syncStatus.hidden = true;
    clearTimeout(phoneTimer);
    phoneTimer = setTimeout(refresh, 250);
  });
  container.replaceChildren(el('div', { class: 'page' }, [
    el('h1', {}, 'Журнал въездов и выездов'), filters, syncStatus, host, pager.element,
  ]));
  load();

  function refresh() { offset = 0; load(); }

  function updateDeviceFilter(devices) {
    if (devices.length === deviceInputs.length && devices.every(({ id }, index) => id === deviceInputs[index].value)) return;
    const excluded = new Set(deviceInputs.filter((input) => !input.checked).map((input) => input.value));
    const options = devices.map((item) => {
      const input = el('input', { type: 'checkbox', value: item.id, checked: !excluded.has(item.id) });
      return { input, label: el('label', { class: 'field-checkbox-label' }, [input, passageWithIcon(item)]) };
    });
    deviceInputs = options.map(({ input }) => input);
    if (!deviceInputs.some((input) => input.checked)) deviceInputs.forEach((input) => { input.checked = true; });
    deviceOptions.replaceChildren(...options.map(({ label }) => label));
    deviceFilter.hidden = !options.length;
    protectLastDevice();
  }

  function protectLastDevice() {
    const checked = deviceInputs.filter((input) => input.checked);
    deviceInputs.forEach((input) => { input.disabled = syncing || (checked.length === 1 && checked[0] === input); });
  }


  function selectedDevices() {
    const selected = deviceInputs.filter((input) => input.checked);
    return selected.length === deviceInputs.length ? '' : selected.map((input) => input.value).join(',');
  }

  async function sync() {
    if (syncing || !date.validity.valid) return;
    const body = { date: date.value, device: selectedDevices() };
    syncing = true;
    sequence += 1;
    date.disabled = syncButton.disabled = true;
    protectLastDevice();
    pager.setLoading();
    syncButton.textContent = 'Синхронизация…';
    syncStatus.hidden = false;
    syncStatus.textContent = 'Загружаем свежие записи из ELDES…';
    try {
      const { failedDevices } = await client.post('/api/v1/gate-access/passage-log/sync', body, { quiet: true });
      syncStatus.textContent = failedDevices.length
        ? `Не удалось обновить: ${failedDevices.map((id) => devicesByID.has(id) ? passageLabel(devicesByID.get(id)) : id).join(', ')}.`
        : 'Синхронизация завершена.';
    } catch (error) {
      syncStatus.textContent = `Синхронизация не выполнена. ${describeApiError(error).message}`;
    } finally {
      syncing = false;
      date.disabled = syncButton.disabled = false;
      syncButton.textContent = 'Обновить';
      protectLastDevice();
      refresh();
    }
  }

  async function load() {
    if (syncing || !date.validity.valid) return;
    const current = ++sequence;
    pager.setLoading();
    host.replaceChildren(el('p', { role: 'status' }, 'Загрузка…'));
    try {
      const phoneDigits = phone.value.replace(/\D/g, '');
      const { items, devices, hasMore } = await client.get('/api/v1/gate-access/passage-log', {
        query: { date: date.value, device: selectedDevices(), phone: phoneDigits, limit: pageSize, offset },
      });
      if (current !== sequence) return;
      devicesByID = new Map(devices.map((item) => [item.id, item]));
      updateDeviceFilter(devices);
      if (!items.length && offset > 0) { offset = Math.max(0, offset - pageSize); return load(); }

      host.replaceChildren(renderTable({ rows: items, emptyMessage: 'За выбранный день записей нет',
        rowClass: (row) => openingMethod(row.method) === 'Мобильное приложение' ? 'passage-app-row' : null, columns: [
        { key: 'dateTime', label: 'Время (МСК)', primary: true, render: ({ dateTime }) => {
          const [day, time = ''] = dateTime.split('T');
          return `${formatDate(day)} ${time.length === 5 ? time + ':00' : time.slice(0, 8)}`;
        } },
        { key: 'deviceId', label: 'Проезд', render: ({ deviceId }) => devicesByID.has(deviceId) ? passageWithIcon(devicesByID.get(deviceId)) : deviceId },
        { key: 'name', label: 'Имя', render: (row) => row.name || '—' },
        { key: 'property', label: 'Объект', render: (row) => row.property || '—' },
        { key: 'method', label: 'Способ открытия', render: (row) => openingMethod(row.method) },
        { key: 'label', label: 'Метка ELDES', render: (row) => row.label || '—' },
        { key: 'phone', label: 'Телефон', render: (row) => formatPhone(row.phone) || '—' },
      ] }));
      pager.update({ offset, count: items.length, limit: pageSize, hasMore });
    } catch (error) {
      if (current === sequence) host.replaceChildren(el('p', { role: 'alert' }, describeApiError(error).message));
    }
  }
}
