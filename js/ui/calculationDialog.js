import { el } from '../lib/dom.js';
import { openModal } from './modal.js';
import { renderTable } from './table.js';
import { billingMonth, billingActions } from '../lib/billing.js';
import { canWrite } from '../lib/permissions.js';
import { billingApi, accountsApi } from '../api/resources.js';
import { describeApiError } from '../lib/apiErrors.js';
import { createMonthPicker } from './monthPicker.js';
import { formatQuantity, sortLinesByKind, meterUseText, statusText, warningText } from '../lib/calculation.js';
import { formatMoney, unitShort } from '../lib/services.js';
import { formatReading } from '../lib/meters.js';
import { formatDateTime, monthLabel } from '../lib/format.js';
import { serviceKindGroup } from '../lib/labels.js';

function comparison(data, previous) {
  const before = new Map(previous.lines.map(l => [l.service_id, l]));
  const after = new Map(data.lines.map(l => [l.service_id, l]));
  const amount = line => line ? formatMoney(line.amount) || 'Ошибка' : 'Нет услуги';
  const changes = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(id), b = after.get(id);
    if (a?.amount !== b?.amount || a?.status !== b?.status) {
      changes.push(el('div', {}, `${(b || a).name} · ${amount(a)} → ${amount(b)}`));
    }
  }
  return el('details', { class: 'no-print' }, [
    el('summary', {}, `Сравнить с предыдущей версией · ${formatMoney(previous.total)} → ${formatMoney(data.total)}`),
    ...(changes.length ? changes : ['Суммы и статусы услуг не изменились']),
  ]);
}

export function openCalculationDialog({ account, month: initialMonth = billingMonth(), periodId, staleVersion, refresh }) {
  const result = el('div', { class: 'calculation-result' });
  let requestId = 0;
  const picker = createMonthPicker({ value: initialMonth, onChange: () => load() });

  async function load() {
    const month = picker.value;
    const mine = ++requestId;
    result.replaceChildren(el('div', { class: 'table-status' }, 'Загрузка расчёта…'));
    try {
      const versions = await billingApi.history(account.id, month);
      if (mine !== requestId) return;
      if (!versions[0]?.current) {
        versions.unshift({ result: await accountsApi.calculation(account.id, month) });
      }
      if (mine !== requestId) return;
      const history = el('select', { class: 'no-print', 'aria-label': 'История расчётов', onchange: show },
        versions.map(v => el('option', {}, v.version ? `Версия ${v.version} · ${formatDateTime(v.created_at)} · ${formatMoney(v.result.total)}` : 'Предварительный расчёт')));
      const target = versions[0].period_id || (month === initialMonth && periodId);

      async function recalculate() {
        if (!window.confirm('Сохранить новую версию для этого ЛС? При изменении общедомового расхода или долей потребуется пересчитать весь период.')) return;
        result.replaceChildren('Пересчёт…');
        try {
          const [job] = await billingApi.run({ period_id: target, action: 'single', account_id: account.id });
          refresh?.();
          while (mine === requestId) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            const run = (await billingApi.periods()).find(p => p.id === target)?.run;
            if (!run || run.id !== job || run.finished_at) {
              refresh?.();
              if (mine !== requestId) return;
              await load();
              if (run?.id === job && run.failure) result.prepend(el('p', { class: 'form-error' }, run.failure));
              return;
            }
          }
        } catch (err) {
          if (mine === requestId) {
            show();
            result.prepend(el('p', { class: 'form-error' }, describeApiError(err).message));
          }
        }
      }

      function show() {
        const index = Math.max(0, history.selectedIndex);
        const v = versions[index], previous = versions[index + 1];
        printPeriod.textContent = `Расчёт за ${monthLabel(month).toLowerCase()}`;
        const controls = el('div', { class: 'form-actions no-print' });
        if (versions.length > 1) controls.append(history);
        if (target) {
          controls.append(el('a', { href: `/billing/${target}`, onclick: () => modal.close() }, 'Открыть период'));
          if (!index && !v.closed && canWrite()) controls.append(el('button', { type: 'button', class: 'btn', onclick: recalculate }, 'Пересчитать'));
        }
        result.replaceChildren(controls, el('p', {}, v.version
          ? [v.current ? (v.closed ? 'Месяц закрыт' : 'Сохранённый черновик') : 'Архив', `Версия ${v.version}`, billingActions[v.action], formatDateTime(v.created_at), v.author, v.reason].filter(Boolean).join(' · ')
          : 'Предварительный расчёт. Результат не сохранён.'),
          ...(v.current && !v.closed && month === initialMonth && staleVersion === v.version
            ? [el('p', { class: 'text-warning' }, 'Исходные данные изменились. Расчёт устарел.')] : []),
          ...(previous && v.version ? [comparison(v.result, previous.result)] : []), ...renderResult(v.result));
        history.selectedIndex = index;
      }
      show();
    } catch (err) {
      if (mine === requestId) result.replaceChildren(el('div', { class: 'table-status table-status-error' }, describeApiError(err).message));
    }
  }

  // Для печати: месяц расчёта текстом (кнопки выбора месяца на бумагу не попадают).
  const printPeriod = el('p', { class: 'print-only' });
  const content = el('div', { class: 'calculation' }, [
    el('p', { class: 'field-help no-print' }, 'Услуги, назначенные счёту хотя бы на один день месяца, считаются за весь месяц. Расход по счётчикам — показание этого месяца минус показание предыдущего месяца, у которого есть показания.'),
    el('div', { class: 'field no-print' }, [el('label', {}, 'За какой месяц'), picker.element]),
    printPeriod,
    result,
    el('div', { class: 'form-actions no-print' }, [
      el('button', { type: 'button', class: 'btn', onclick: printDialog }, 'Печать / PDF'),
    ]),
  ]);
  const modal = openModal({ title: `Расчёт по счёту № ${account.number}`, content, wide: true, onClose: () => { requestId++; } });
  modal.dialog.classList.add('modal-dialog--xl'); // таблица расчёта шире обычного окна
  load();
  return modal;
}

// Печать окна браузером: в диалоге печати можно выбрать «Сохранить как PDF». Остальная страница на бумагу не попадает.
function printDialog() {
  document.body.classList.add('print-modal');
  window.addEventListener('afterprint', () => document.body.classList.remove('print-modal'), { once: true });
  window.print();
}

function details(line) {
  const parts = [];
  if (line.calc_method === 'per_area_norm' && line.area !== null && line.norm !== null) {
    parts.push(`${formatQuantity(line.area)} м² × ${formatQuantity(line.norm)} Гкал/м²`);
  }
  if (line.calc_method === 'common_meter' && line.common_total !== null && line.share_base) {
    parts.push(`${formatQuantity(line.common_total)} × ${formatQuantity(line.area)} м² / ${formatQuantity(line.share_base)} м²`);
  }
  // У составной услуги, которая не посчиталась, причина названа в статусе (со слагаемым): неудачные счётчики не повторяем.
  for (const m of line.meters || []) {
    if (line.status === 'component_failed' && m.status !== 'ok') continue;
    parts.push(meterUseText(m, formatReading));
  }
  return parts;
}

// Причина уже видна в строке счётчика: отдельным текстом её не повторяем.
const SHOWN_BY_METER = new Set(['no_reading', 'no_previous', 'negative']);

function problem(line) {
  if (SHOWN_BY_METER.has(line.status) && (line.meters || []).some((m) => m.status !== 'ok')) return null;
  return el('div', { class: 'text-warning' }, statusText(line));
}

function renderResult(data) {
  if (!data.lines?.length) {
    return [el('div', { class: 'table-status' }, `На ${monthLabel(data.period)} счёту не назначено ни одной услуги`)];
  }
  const table = renderTable({
    columns: [
      { key: 'name', label: 'Услуга', primary: true, render: (l) => el('div', {}, [
        el('div', {}, l.name),
        ...details(l).map((d) => el('div', { class: 'text-muted' }, d)),
        ...(l.status === 'ok' ? (l.warnings || []).map((w) => el('div', { class: 'text-warning' }, warningText(w))) : [problem(l)]),
      ]) },
      { key: 'quantity', label: 'Количество', render: (l) => (l.quantity === null ? '' : el('span', { class: 'nowrap' }, `${formatQuantity(l.quantity)} ${unitShort(l.unit)}`.trim())) },
      { key: 'price', label: 'Цена', render: (l) => (l.price === null ? '' : el('span', { class: 'nowrap' }, formatMoney(l.price))) },
      { key: 'amount', label: 'Сумма', render: (l) => (l.amount === null ? el('span', { class: 'badge badge-warning' }, 'Не посчитано') : el('strong', { class: 'nowrap' }, formatMoney(l.amount))) },
    ],
    rows: sortLinesByKind(data.lines),
    groupBy: (l) => serviceKindGroup(l.kind),
    getRowKey: (l) => l.service_id,
  });
  const total = el('div', { class: 'calculation-total' }, [
    el('span', {}, `Итого за ${monthLabel(data.period).toLowerCase()}: `),
    el('strong', {}, formatMoney(data.total)),
    data.complete ? null : el('div', { class: 'text-warning' }, 'Итог неполный: часть услуг не посчитана (причины указаны в строках).'),
  ]);
  return [table, total];
}
