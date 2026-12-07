import { client } from '../../api/client.js';
import { el } from '../../lib/dom.js';
import { formatMoney, formatDate } from '../../lib/format.js';
import { renderTable } from '../../ui/table.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { loadPaymentRefs } from './common.js';
import { openModal } from '../../ui/modal.js';

const filterLabels = {
  bank_account_id: 'Банковский счёт', statement_id: 'Выписка', category_id: 'Категория',
  date_from: 'С даты', date_to: 'По дату', amount_from: 'Сумма от', amount_to: 'Сумма до',
  q: 'Поиск', unlinked: 'Без категории', exclude_category_ids: 'Исключены категории', exclude_uncategorized: 'Исключена категория «Без категории»',
};

export async function outgoingPaymentReportPage(container) {
  await renderOutgoingPaymentReport(container, Object.fromEntries(new URLSearchParams(location.search)), { showTitle: true });
}

export function openOutgoingPaymentReport(query) {
  const content = el('div');
  const modal = openModal({ title: 'Отчёт по исходящим платежам', content, wide: true });
  modal.dialog.classList.add('modal-dialog--xl', 'modal-dialog--full-screen');
  renderOutgoingPaymentReport(content, query);
  return modal;
}

async function renderOutgoingPaymentReport(container, query, { showTitle = false } = {}) {
  const page = el('div', { class: 'page outgoing-report' });
  const printButton = el('button', { class: 'btn no-print', type: 'button', onclick: () => {
    const printClass = page.closest('.modal-dialog') ? 'print-modal' : 'print-report';
    document.body.classList.add(printClass);
    window.print();
    document.body.classList.remove(printClass);
  } }, 'Печать / Сохранить в PDF');
  page.append(el('div', { class: 'section-header' }, [showTitle ? el('h1', {}, 'Отчёт по исходящим платежам') : null, printButton]));
  const filters = el('div', { class: 'outgoing-report-filters' }, 'Загружаем параметры фильтра…');
  const content = el('div', { role: 'status' }, 'Формируем отчёт…');
  page.append(filters, content);
  container.replaceChildren(page);

  try {
    const [refs, result] = await Promise.all([
      loadPaymentRefs(),
      client.get('/api/v1/outgoing-payments/report', { query }),
    ]);
    const categoryNames = new Map(refs.categories.map((category) => [String(category.id), category.name]));

    const descriptions = Object.entries(query).filter(([key, value]) => value && filterLabels[key]).map(([key, value]) => {
      let label = value;
      if (key === 'date_from' || key === 'date_to') label = formatDate(value);
      else if (key === 'category_id') label = categoryNames.get(value) || value;
      else if (key === 'bank_account_id') label = refs.bankName(Number(value)) || value;
      else if (key === 'exclude_category_ids') label = value.split(',').map((id) => categoryNames.get(id) || id).join(', ');
      else if (key === 'unlinked') label = 'Да';
      return `${filterLabels[key]}: ${label}`;
    });
    filters.classList.add('muted');
    filters.textContent = `Фильтр: ${descriptions.join(' · ') || 'все исходящие платежи'}`;

    const colors = result.items.map((_, index) => `hsl(${Math.round(index * 360 / Math.max(result.items.length, 1))} 62% 52%)`);
    let position = 0;
    const stops = result.items.map((item, index) => {
      const start = position;
      position += result.total > 0 ? Math.max(item.amount, 0) / result.total * 100 : 0;
      return `${colors[index]} ${start}% ${position}%`;
    });
    const pie = el('div', { class: 'outgoing-report-pie', role: 'img', 'aria-label': 'Круговая диаграмма затрат по категориям', style: `background:conic-gradient(${stops.length ? stops.join(',') : '#d9dee7 0 100%'})` },
      el('div', { class: 'outgoing-report-pie-center' }, [el('strong', {}, formatMoney(result.total)), el('span', {}, `${result.payments} платежей`)]));
    const legend = el('ul', { class: 'outgoing-report-legend' }, result.items.map((item, index) => el('li', {}, [
      el('span', { class: 'outgoing-report-swatch', style: `background:${colors[index]}` }),
      el('span', { class: 'outgoing-report-legend-name' }, item.name),
      el('strong', {}, formatMoney(item.amount)),
    ])));
    const chart = el('section', { class: 'outgoing-report-chart' }, [el('h2', {}, 'Распределение по категориям'), el('div', { class: 'outgoing-report-chart-content' }, [pie, legend])]);
    const table = renderTable({ rows: result.items, columns: [
      { key: 'name', label: 'Категория', primary: true },
      { key: 'count', label: 'Платежей' },
      { key: 'amount', label: 'Сумма', render: (row) => formatMoney(row.amount) },
    ] });
    content.replaceChildren(chart, el('h2', { class: 'outgoing-report-table-title' }, 'Суммы по категориям'), table,
      el('div', { class: 'outgoing-report-total' }, `Итого: ${formatMoney(result.total)} · ${result.payments} платежей`));
  } catch (error) {
    filters.textContent = '';
    content.className = 'table-status table-status-error';
    content.textContent = describeApiError(error).message;
  }
}
