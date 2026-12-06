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

export function gatePassageLogPage(container) {
  let offset = 0;
  let pageSize = loadPageSize();
  let sequence = 0;
  const date = el('input', { type: 'date', value: moscowDate.format(new Date()), required: true });
  const device = el('select', {}, el('option', { value: '' }, 'Все'));
  const host = el('div', {});
  const pager = createPager({
    pageSize,
    onPrevious: () => { offset = Math.max(0, offset - pageSize); load(); },
    onNext: () => { offset += pageSize; load(); },
    onSizeChange: (size) => { pageSize = size; savePageSize(size); refresh(); },
  });
  const filters = el('form', { class: 'table-toolbar', onsubmit: (event) => {
    event.preventDefault();
    refresh();
  } }, [
    el('label', { class: 'field' }, [el('span', {}, 'Дата'), date]),
    el('label', { class: 'field' }, [el('span', {}, 'Проезд'), device]),
    el('button', { type: 'submit', class: 'btn' }, 'Обновить'),
  ]);
  date.addEventListener('change', () => { if (date.validity.valid) refresh(); });
  device.addEventListener('change', refresh);
  container.replaceChildren(el('div', { class: 'page' }, [
    el('h1', {}, 'Журнал въездов и выездов'), filters, host, pager.element,
  ]));
  load();

  function refresh() { offset = 0; load(); }

  async function load() {
    if (!date.validity.valid) return;
    const current = ++sequence;
    const selected = device.value;
    pager.setLoading();
    host.replaceChildren(el('p', { role: 'status' }, 'Загрузка…'));
    try {
      const { items, devices, hasMore } = await client.get('/api/v1/gate-access/passage-log', {
        query: { date: date.value, device: selected, limit: pageSize, offset },
      });
      if (current !== sequence) return;
      const deviceLabels = new Map(devices.map((item) => [item.id, `${item.name} · ${item.direction}`]));
      device.replaceChildren(el('option', { value: '' }, 'Все'),
        ...devices.map((item) => el('option', { value: item.id }, deviceLabels.get(item.id))));
      device.value = deviceLabels.has(selected) ? selected : '';
      if (!items.length && offset > 0) { offset = Math.max(0, offset - pageSize); return load(); }

      host.replaceChildren(renderTable({ rows: items, emptyMessage: 'За выбранный день записей нет', columns: [
        { key: 'dateTime', label: 'Время (МСК)', primary: true, render: ({ dateTime }) => {
          const [day, time = ''] = dateTime.split('T');
          return `${formatDate(day)} ${time.length === 5 ? time + ':00' : time.slice(0, 8)}`;
        } },
        { key: 'deviceId', label: 'Проезд', render: (row) => deviceLabels.get(row.deviceId) || row.deviceId },
        { key: 'name', label: 'Имя', render: (row) => row.name || '—' },
        { key: 'label', label: 'Метка ELDES', render: (row) => row.label || '—' },
        { key: 'phone', label: 'Телефон', render: (row) => formatPhone(row.phone) || '—' },
      ] }));
      pager.update({ offset, count: items.length, limit: pageSize, hasMore });
    } catch (error) {
      if (current === sequence) host.replaceChildren(el('p', { role: 'alert' }, describeApiError(error).message));
    }
  }
}
