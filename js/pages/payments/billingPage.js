import { billingApi, buildingsApi } from '../../api/resources.js';
import { el } from '../../lib/dom.js';
import { formatMoney, formatDateTime, monthLabel } from '../../lib/format.js';
import { accountPurposes, premisesKinds } from '../../lib/labels.js';
import { canWrite } from '../../lib/permissions.js';
import { billingActionDisabled, billingActions, billingStatuses, billingMonth, billingTotals, filterBilling } from '../../lib/billing.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { statusText } from '../../lib/calculation.js';
import { renderTable } from '../../ui/table.js';
import { openModal } from '../../ui/modal.js';
import { openCalculationDialog } from '../../ui/calculationDialog.js';
import { saveFile } from '../../ui/saveFile.js';
import { toast } from '../../ui/toast.js';

const button = (text, onclick, primary = false) => el('button', { type: 'button', class: primary ? 'btn btn-primary' : 'btn', onclick }, text);
const field = (label, input) => el('label', { class: 'field' }, [label, input]);
const select = entries => el('select', {}, entries.map(([value, name]) => el('option', { value }, name)));
const money = cents => formatMoney(cents / 100);
const errorText = err => describeApiError(err).message;
const badge = (text, ok) => el('span', { class: ok ? 'badge badge-success' : 'badge badge-warning' }, text);
const title = p => [monthLabel(p.month), p.building, accountPurposes[p.purpose]].join(' · ');

function runDialog(period, action, refresh) {
  const month = el('input', { type: 'month', required: true, value: billingMonth() });
  const building = select([['', 'Все дома']]);
  const purpose = select([['', 'ЖКУ и капремонт'], ...Object.entries(accountPurposes)]);
  const reason = el('input', { required: action === 'reopen', placeholder: 'Основание операции' });
  const submit = el('button', { class: 'btn btn-primary', type: 'submit' }, billingActions[action]);
  const error = el('p', { class: 'form-error', role: 'alert' });
  const form = el('form', { class: 'form', onsubmit: async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      const ids = await billingApi.run({ action, reason: reason.value.trim(), ...(period
        ? { period_id: period.id }
        : { month: month.value, building_id: Number(building.value), purpose: purpose.value }) });
      modal.close();
      toast.success(`Заданий в очереди: ${ids.length}`);
      refresh();
    } catch (err) {
      error.textContent = errorText(err);
      submit.disabled = false;
    }
  } }, [
    period ? el('strong', {}, title(period)) : el('div', { class: 'table-toolbar' }, [
      field('Месяц', month), field('Дом', building), field('Вид ЛС', purpose),
    ]),
    el('p', {}, ({
      all: 'Для всех выбранных счетов будут сохранены новые версии. Закрытые периоды пропускаются.',
      errors: 'Будут пересчитаны счета с ошибками, без услуг, новые и устаревшие счета.',
      close: 'После проверки состава счетов и исходных данных расчёты будут зафиксированы. Для изменений потребуется повторно открыть месяц.',
      reopen: 'Предыдущие версии сохранятся. Чтобы изменить начисления, выполните перерасчёт.',
    })[action]),
    field(action === 'reopen' ? 'Причина открытия (обязательно)' : 'Комментарий', reason), error,
    el('div', { class: 'form-actions' }, [button('Отмена', () => modal.close()), submit]),
  ]);
  const modal = openModal({ title: billingActions[action], content: form });
  if (!period) {
    submit.disabled = true;
    buildingsApi.list({ limit: 200 }).then(({ items }) => {
      for (const b of items) building.append(el('option', { value: b.id }, b.name || b.address));
      submit.disabled = false;
    }).catch(err => { error.textContent = errorText(err); });
  }
}

function journal(periods) {
  return renderTable({ rows: periods, emptyMessage: 'Начислений пока нет', columns: [
    { label: 'Месяц', primary: true, render: p => el('a', { href: `/billing/${p.id}` }, monthLabel(p.month)) },
    { key: 'building', label: 'Дом' },
    { label: 'Вид ЛС', render: p => accountPurposes[p.purpose] },
    { key: 'accounts', label: 'ЛС' }, { key: 'ready', label: 'Рассчитано' },
    { label: 'Ошибок', render: p => p.accounts - p.ready },
    { label: 'Начислено', render: p => money(p.cents) },
    { label: 'Состояние', render: p => badge(p.closed_at ? 'Закрыт' : 'Открыт', p.closed_at) },
    { label: 'Последняя операция', render: p => runText(p.run) },
  ] });
}

function runText(run) {
  if (!run) return '';
  const state = run.finished_at ? run.failure || 'Готово' : run.total ? `${run.processed} из ${run.total}` : 'В очереди';
  return el('span', { class: run.failure ? 'form-error' : '' }, `${billingActions[run.action]} · ${state}`);
}

function periodView(p, d, refresh) {
  const sum = billingTotals(d.rows);
  const search = el('input', { type: 'search', placeholder: 'ЛС, помещение или ФИО' });
  const kind = select([['', 'Все виды'], ...[...new Set(d.rows.map(r => r.info.kind))].map(k => [k, premisesKinds[k] || k])]);
  const status = select([['', 'Все счета'], ['issues', 'Только проблемные'], ...Object.entries(billingStatuses)]);
  const host = el('div');
  function draw() {
    host.replaceChildren(renderTable({
      rows: filterBilling(d.rows, search.value, kind.value, status.value),
      getRowKey: r => r.account_id, emptyMessage: 'Счета не найдены',
      columns: [
        { label: 'Лицевой счёт', primary: true, render: r => r.info.number },
        { label: 'Помещение', render: r => `${premisesKinds[r.info.kind] || r.info.kind} № ${r.info.premises}` },
        { label: 'Собственники', render: r => r.info.owners || '—' },
        { label: 'Площадь, м²', render: r => r.info.area ?? '—' },
        { label: 'Начислено', render: r => r.status === 'ready' ? money(r.cents) : '—' },
        { label: 'Состояние', render: r => el('div', {}, [badge(billingStatuses[r.status], r.status === 'ready'),
          ...(r.lines || []).filter(l => l.status !== 'ok').map(l => el('div', {}, `${l.name} — ${statusText(l)}`)),
        ]) },
      ],
      rowActions: r => [button('Расчёт', () => openCalculationDialog({
        account: { id: r.account_id, number: r.info.number }, month: d.month, periodId: p.id, staleVersion: r.status === 'stale' ? r.version : null, refresh,
      }))],
    }));
  }
  draw();
  const actions = [button('Скачать Excel', async () => {
    try { saveFile(await billingApi.export(p.id)); } catch (err) { toast.error(errorText(err)); }
  })];
  if (canWrite()) {
    for (const [action, label] of d.closed ? [['reopen', 'Открыть месяц повторно']] :
      [['all', 'Пересчитать всё'], ['errors', 'Пересчитать проблемные'], ['close', 'Закрыть месяц']]) {
      const b = button(label, () => runDialog(p, action, refresh), action === 'close');
      b.disabled = billingActionDisabled(action, sum);
      actions.push(b);
    }
  }
  return [
    el('div', { class: 'header-actions billing-actions' }, actions),
    el('div', { class: 'card' }, [
      badge(d.closed ? 'Закрыт' : 'Открыт', d.closed),
      el('strong', {}, `  Начислено ${money(sum.cents)} · Рассчитано ${sum.ready} из ${d.rows.length}`),
      sum.errors ? el('p', { class: 'text-warning' }, `Требуют проверки: ${sum.errors}. Частичные начисления ${money(sum.partial)} в итог не включены.`) : null,
    ]),
    ...(d.events[0]?.failure ? [el('p', { class: 'form-error' }, d.events[0].failure)] : []),
    el('details', {}, [el('summary', {}, 'История операций'), ...d.events.map(e => el('p', {}, [
      `${formatDateTime(e.created_at)} · ${e.author} · `, runText(e), e.account_id ? ` · ID ЛС ${e.account_id}` : '', e.reason ? ` · ${e.reason}` : '',
    ]))]),
    el('div', { class: 'table-toolbar', oninput: draw, onchange: draw }, [field('Поиск', search), field('Помещение', kind), field('Состояние', status)]), host,
  ];
}

export function billingPage(container, { id } = {}) {
  const page = el('div', { class: 'page' });
  container.replaceChildren(page);
  let timer, seq = 0;
  async function refresh() {
    if (!page.isConnected) return;
    clearTimeout(timer);
    const mine = ++seq;
    try {
      const periods = await billingApi.periods();
      if (mine !== seq) return;
      if (!id) {
        page.replaceChildren(el('div', { class: 'section-header' }, [el('h1', {}, 'Начисления'),
          canWrite() ? button('Рассчитать начисления', () => runDialog(null, 'all', refresh), true) : null]),
        el('small', {}, 'Итоги последнего расчёта. При просмотре открытого периода проверяется актуальность начислений.'), journal(periods));
        if (periods.some(p => p.run && !p.run.finished_at)) timer = setTimeout(refresh, 2000);
        return;
      }
      const p = periods.find(item => String(item.id) === String(id));
      if (!p) throw new Error('Период не найден');
      page.replaceChildren(el('a', { href: '/billing' }, '← Все начисления'), el('h1', {}, title(p)));
      if (p.run && !p.run.finished_at) {
        page.append(runText(p.run));
        timer = setTimeout(refresh, 2000);
        return;
      }
      page.append(el('p', {}, 'Загрузка и проверка начислений…'));
      const detail = await billingApi.detail(id);
      if (mine === seq) page.lastChild.replaceWith(...periodView(p, detail, refresh));
    } catch (err) {
      if (mine === seq) page.replaceChildren(el('p', { class: 'form-error' }, errorText(err)), button('Повторить', refresh));
    }
  }
  refresh();
  return () => { seq++; clearTimeout(timer); };
}
