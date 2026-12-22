import { debtorsApi } from '../../api/resources.js';
import { el } from '../../lib/dom.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { confirmDialog } from '../../ui/confirmDialog.js';
import { formatMoney, formatPhone } from '../../lib/format.js';
import { debtorPeriod } from '../../lib/debtorPeriod.js';
import { monthLabel } from '../../lib/format.js';
import { openModal } from '../../ui/modal.js';
import { saveFile } from '../../ui/saveFile.js';
import { canWrite } from '../../lib/permissions.js';
import { openPersonCard } from '../../ui/personCard.js';
import { renderTable } from '../../ui/table.js';

const categories = [
  ['utilities:apartment', 'Квартиры · ЖКУ'],
  ['utilities:parking_space', 'Машиноместа · ЖКУ'],
  ['capital_repair:apartment', 'Квартиры · капремонт'],
  ['capital_repair:parking_space', 'Машиноместа · капремонт'],
  ['other', 'Коммерческие помещения'],
];

function categoryOf(row) {
  if (row.premises_kind === 'apartment' || row.premises_kind === 'parking_space') return `${row.purpose}:${row.premises_kind}`;
  return 'other';
}

function formatPeriod(value) {
  const date = String(value).slice(0, 10);
  return monthLabel(date.slice(0, 7));
}

function categoryLabel(row) {
  const kind = row.premises_kind === 'apartment' ? 'Квартира'
    : row.premises_kind === 'parking_space' ? 'Машиноместо'
      : 'Коммерческое помещение';
  const purpose = row.purpose === 'capital_repair' ? 'капремонт' : 'ЖКУ';
  return `${kind} · ${purpose}`;
}

function ownerCell(row) {
  const owners = row.holders?.length
    ? row.holders
    : (row.holder_names || []).map((name) => ({ name }));
  if (!owners.length) return 'Не указан';
  return el('div', { class: 'person-record' }, owners.flatMap((owner, index) => [
    index ? ', ' : '',
    owner.person_id
      ? el('button', { type: 'button', class: 'link-button', onclick: () => openPersonCard(owner.person_id, { showPropertiesInline: true }) }, owner.name)
      : owner.name,
  ]));
}

function openDebtorsReport({ period, rows, selectedCategories, search }) {
  const content = el('div');
  const modal = openModal({ title: 'Отчёт по должникам', content, wide: true });
  modal.dialog.classList.add('modal-dialog--xl', 'modal-dialog--full-screen');
  const page = el('div', { class: 'page outgoing-report' });
  const printButton = el('button', { type: 'button', class: 'btn no-print', onclick: () => {
    const previousTitle = document.title;
    document.body.classList.add('print-modal');
    document.title = 'Отчёт по должникам';
    try { window.print(); }
    finally {
      document.title = previousTitle;
      document.body.classList.remove('print-modal');
    }
  } }, 'Печать / Сохранить в PDF');
  page.append(el('div', { class: 'section-header' }, printButton));

  const selectedLabels = categories.filter(([value]) => selectedCategories.includes(value)).map(([, label]) => label);
  const description = [
    `Период: ${monthLabel(period)}`,
    `Категории: ${selectedLabels.length === categories.length ? 'все' : selectedLabels.join(', ')}`,
    search ? `Поиск: ${search}` : null,
  ].filter(Boolean).join(' · ');
  page.append(el('p', { class: 'muted outgoing-report-filters' }, `Фильтр: ${description}`));

  const grouped = new Map();
  for (const row of rows) {
    const key = categoryOf(row);
    if (!grouped.has(key)) grouped.set(key, { name: categories.find(([value]) => value === key)?.[1] || key, count: 0, amount: 0 });
    const item = grouped.get(key);
    item.count += 1;
    item.amount += Number(row.debt || 0);
  }
  const reportRows = [...grouped.values()].sort((a, b) => b.amount - a.amount);
  const total = reportRows.reduce((sum, row) => sum + row.amount, 0);
  const colors = reportRows.map((_, index) => `hsl(${Math.round(index * 360 / Math.max(reportRows.length, 1))} 62% 52%)`);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 240 240');
  svg.setAttribute('aria-hidden', 'true');
  const positiveTotal = reportRows.reduce((sum, row) => sum + Math.max(row.amount, 0), 0);
  if (!positiveTotal) {
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '120'); circle.setAttribute('cy', '120'); circle.setAttribute('r', '115'); circle.setAttribute('fill', '#d9dee7');
    svg.append(circle);
  } else if (reportRows.filter((row) => row.amount > 0).length === 1) {
    const index = reportRows.findIndex((row) => row.amount > 0);
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '120'); circle.setAttribute('cy', '120'); circle.setAttribute('r', '115'); circle.setAttribute('fill', colors[index]);
    svg.append(circle);
  } else {
    let angle = -90;
    reportRows.forEach((row, index) => {
      if (row.amount <= 0) return;
      const nextAngle = angle + row.amount / positiveTotal * 360;
      const radians = (degrees) => degrees * Math.PI / 180;
      const x1 = 120 + 115 * Math.cos(radians(angle));
      const y1 = 120 + 115 * Math.sin(radians(angle));
      const x2 = 120 + 115 * Math.cos(radians(nextAngle));
      const y2 = 120 + 115 * Math.sin(radians(nextAngle));
      const sector = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      sector.setAttribute('d', `M 120 120 L ${x1} ${y1} A 115 115 0 ${nextAngle - angle > 180 ? 1 : 0} 1 ${x2} ${y2} Z`);
      sector.setAttribute('fill', colors[index]);
      sector.setAttribute('stroke', '#fff');
      sector.setAttribute('stroke-width', '1');
      svg.append(sector);
      angle = nextAngle;
    });
  }
  const pie = el('div', { class: 'outgoing-report-pie', role: 'img', 'aria-label': 'Круговая диаграмма задолженности по категориям' }, [svg,
    el('div', { class: 'outgoing-report-pie-center' }, [el('strong', {}, formatMoney(total)), el('span', {}, `${rows.length} должников`)]),
  ]);
  const legend = el('ul', { class: 'outgoing-report-legend' }, reportRows.map((row, index) => el('li', {}, [
    el('span', { class: 'outgoing-report-swatch', style: `background:${colors[index]}` }),
    el('span', { class: 'outgoing-report-legend-name' }, row.name),
    el('strong', {}, formatMoney(row.amount)),
  ])));
  const chart = el('section', { class: 'outgoing-report-chart' }, [el('h2', {}, 'Распределение задолженности по категориям'), el('div', { class: 'outgoing-report-chart-content' }, [pie, legend])]);
  const table = renderTable({ rows: reportRows, columns: [
    { key: 'name', label: 'Категория', primary: true },
    { key: 'count', label: 'Должников' },
    { key: 'amount', label: 'Сумма долга', render: (row) => formatMoney(row.amount) },
  ], emptyMessage: 'По выбранным условиям должников нет.' });
  page.append(chart, el('h2', { class: 'outgoing-report-table-title' }, 'Задолженность по категориям'), table,
    el('div', { class: 'outgoing-report-total' }, `Итого: ${formatMoney(total)} · ${rows.length} должников`));
  content.replaceChildren(page);
}

export async function debtorsPage(container) {
  const editable = canWrite();
  let reports = [];
  let rows = [];
  let selectedPeriod = '';
  const selectedCategories = new Set(categories.map(([value]) => value));
  let search = '';
  const page = el('div', { class: 'page' });
  const output = el('div', {});

  const periodSelect = el('select', { class: 'form-control', 'aria-label': 'Месяц задолженности', onchange: async () => {
    selectedPeriod = periodSelect.value;
    await loadRows();
  } });

  const upload = async (file, period, button) => {
    if (!file || !period) return;
    if (reports.some((item) => String(item.period).startsWith(period))) {
      const ok = await confirmDialog({
        title: 'Заменить отчёт',
        message: `Отчёт за ${monthLabel(period)} уже загружен. Новый файл полностью заменит текущий список за этот месяц. Продолжить?`,
        confirmLabel: 'Заменить',
      });
      if (!ok) return;
    }
    fileInput.disabled = periodInput.disabled = button.disabled = true;
    try {
      await debtorsApi.import(period, file);
      await loadReports(period);
    } catch (error) {
      openModal({ title: 'Не удалось загрузить отчёт', content: el('p', {}, describeApiError(error).message) });
    } finally {
      fileInput.disabled = periodInput.disabled = false;
      syncUpload();
    }
  };

  const periodBox = el('div', { class: 'debtors-upload-period', 'aria-live': 'polite' });
  const periodInput = el('input', { type: 'month', class: 'form-control', required: true, oninput: syncUpload });
  const fileInput = el('input', { type: 'file', accept: '.xlsx', class: 'form-control', 'aria-label': 'Файл с долгами', onchange: selectFile });
  const uploadButton = el('button', { type: 'button', class: 'btn btn-primary', disabled: true,
    onclick: () => upload(fileInput.files?.[0], periodInput.value, uploadButton) }, 'Загрузить Excel');

  function syncUpload() {
    uploadButton.disabled = !fileInput.files?.length || !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodInput.value);
  }

  function editPeriod() {
    periodBox.replaceChildren(el('label', {}, ['Месяц отчёта', periodInput]));
    periodInput.focus();
  }

  function selectFile() {
    const file = fileInput.files?.[0];
    periodInput.value = debtorPeriod(file?.name);
    syncUpload();
    periodBox.replaceChildren();
    if (!file) return;
    if (!periodInput.value) return editPeriod();
    periodBox.append(`Период: ${monthLabel(periodInput.value).toLowerCase()} `,
      el('button', { type: 'button', class: 'link-button', onclick: editPeriod }, 'Изменить'));
  }

  const searchInput = el('input', { type: 'search', class: 'form-control', placeholder: 'Лицевой счёт, помещение, ФИО, телефон или email', oninput: () => { search = searchInput.value.trim().toLocaleLowerCase('ru'); render(); } });
  const reportButton = el('button', { type: 'button', class: 'btn', disabled: true, onclick: () => {
    openDebtorsReport({ period: selectedPeriod, rows: filteredRows(), selectedCategories: [...selectedCategories], search: searchInput.value.trim() });
  } }, 'Сформировать отчёт');
  const categoryHint = el('span', { class: 'field-help', role: 'status', 'aria-live': 'polite' }, 'Выберите одну или несколько категорий. Оставьте выбранной минимум одну.');
  const categoryFilters = el('div', { class: 'debtors-category-filters', role: 'group', 'aria-label': 'Категории должников' }, categories.map(([value, label]) => {
    const checkbox = el('input', { type: 'checkbox', checked: true, onchange: () => {
      if (!checkbox.checked && selectedCategories.size === 1) {
        checkbox.checked = true;
        categoryHint.textContent = 'Должна оставаться выбранной хотя бы одна категория.';
        return;
      }
      if (checkbox.checked) selectedCategories.add(value);
      else selectedCategories.delete(value);
      categoryHint.textContent = 'Выберите одну или несколько категорий. Оставьте выбранной минимум одну.';
      render();
    } });
    return el('label', { class: 'debtors-category-option' }, [checkbox, el('span', {}, label)]);
  }));
  const exportButton = el('button', { type: 'button', class: 'btn', disabled: true, onclick: async () => {
    exportButton.disabled = true;
    try {
      saveFile(await debtorsApi.exportExcel({ period: selectedPeriod, categories: [...selectedCategories].join(','), q: searchInput.value.trim() }));
    } catch (error) {
      openModal({ title: 'Не удалось выгрузить Excel', content: el('p', {}, describeApiError(error).message) });
    } finally { exportButton.disabled = !selectedPeriod; }
  } }, 'Выгрузить в Excel');
  const undoButton = el('button', { type: 'button', class: 'btn btn-ghost', disabled: true, onclick: async () => {
    if (!selectedPeriod) return;
    const period = selectedPeriod;
    if (!await confirmDialog({
      title: 'Откатить загрузку должников',
      message: `Удалить весь загруженный снимок за ${monthLabel(period)}? После этого можно будет загрузить исправленный файл за этот месяц.`,
      confirmLabel: 'Удалить снимок',
      danger: true,
    })) return;
    undoButton.disabled = true;
    try {
      await debtorsApi.undoReport(period);
      selectedPeriod = '';
      await loadReports();
    } catch (error) {
      openModal({ title: 'Не удалось отменить загрузку', content: el('p', {}, describeApiError(error).message) });
    } finally { undoButton.disabled = !selectedPeriod; }
  } }, 'Откатить загрузку');

  async function loadReports(preferred = '') {
    try {
      const result = await debtorsApi.reports();
      reports = result.items;
      periodSelect.replaceChildren(...reports.map((report) => el('option', {
        value: String(report.period).slice(0, 7),
        selected: String(report.period).startsWith(preferred || selectedPeriod),
      }, `${formatPeriod(report.period)} · ${report.rows_count} должников`)));
      if (!reports.length) {
        selectedPeriod = '';
        rows = [];
        exportButton.disabled = true;
        reportButton.disabled = true;
        undoButton.disabled = true;
        render();
        return;
      }
      selectedPeriod = periodSelect.value || String(reports[0].period).slice(0, 7);
      periodSelect.value = selectedPeriod;
      exportButton.disabled = false;
      undoButton.disabled = false;
      await loadRows();
    } catch (error) {
      output.replaceChildren(el('div', { class: 'card empty-state' }, describeApiError(error).message));
    }
  }

  async function loadRows() {
    reportButton.disabled = true;
    if (!selectedPeriod) { rows = []; render(); return; }
    output.replaceChildren(el('p', { class: 'muted' }, 'Загрузка списка должников…'));
    try {
      const result = await debtorsApi.list(selectedPeriod);
      rows = result.items;
      reportButton.disabled = false;
      render();
    } catch (error) {
      rows = [];
      output.replaceChildren(el('div', { class: 'card empty-state' }, describeApiError(error).message));
    }
  }

  function filteredRows() {
    return rows.filter((row) => {
      if (!selectedCategories.has(categoryOf(row))) return false;
      if (!search) return true;
      const text = [row.account_number, row.premises_number, ...(row.holder_names || []), ...(row.phones || []), ...(row.emails || [])].join(' ').toLocaleLowerCase('ru');
      return text.includes(search);
    });
  }

  function render() {
    if (!selectedPeriod) {
      output.replaceChildren(el('div', { class: 'card empty-state' }, 'Отчёты о задолженности ещё не загружены.'));
      return;
    }
    const filtered = filteredRows();
    const total = filtered.reduce((sum, row) => sum + Number(row.debt || 0), 0);
    const summary = el('div', { class: 'electricity-total' }, [
      el('div', {}, [el('span', {}, `Должников: ${filtered.length}`), el('small', {}, `Данные на ${selectedPeriod ? monthLabel(selectedPeriod) : '—'}`)]),
      el('strong', {}, formatMoney(total)),
    ]);
    const table = el('table', { class: 'data-table' }, [
      el('thead', {}, el('tr', {}, ['Лицевой счёт', 'Помещение', 'Тип счёта', 'Собственник', 'Телефон', 'Email', 'Долг'].map((title) => el('th', {}, title)))),
      el('tbody', {}, filtered.map((row) => el('tr', {}, [
        el('td', {}, row.premises_id ? el('a', { href: `/premises/${row.premises_id}` }, row.account_number) : row.account_number),
        el('td', {}, row.premises_number || 'Не найдено'),
        el('td', {}, categoryLabel(row)),
        el('td', {}, ownerCell(row)),
        el('td', {}, (row.phones || []).map(formatPhone).join(', ') || '—'),
        el('td', {}, (row.emails || []).join(', ') || '—'),
        el('td', { class: 'numeric' }, el('strong', {}, formatMoney(Number(row.debt)))),
      ]))),
    ]);
    output.replaceChildren(summary, el('div', { class: 'card electricity-table-scroll' }, filtered.length ? table : el('div', { class: 'empty-state' }, 'По выбранным условиям должников нет.')));
  }

  page.append(
    el('div', { class: 'section-header' }, [el('h1', {}, 'Должники'), el('div', { class: 'header-actions debtors-header-actions' }, [periodSelect, editable ? undoButton : null, exportButton, reportButton])]),
    editable ? el('div', { class: 'card debtors-import-card' }, [
      el('p', { class: 'muted' }, 'Загрузите Excel-отчёт из «Домовладельца». Берётся столбец «Долг на конец»; в список попадают только положительные долги. Повторная загрузка месяца заменит его снимок.'),
      el('div', { class: 'debtors-upload-controls' }, [fileInput, periodBox, uploadButton]),
    ]) : null,
    el('div', { class: 'debtors-list-toolbar' }, [
      el('div', {}, [categoryFilters, categoryHint]),
      searchInput,
    ]),
    output,
  );
  container.replaceChildren(page);
  await loadReports();
}
