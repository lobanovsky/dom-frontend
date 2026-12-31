import { transferAdjustment } from '../../ui/transferAdjustment.js';
import { transfersApi } from '../../api/resources.js';
import { el } from '../../lib/dom.js';
import { formatMoney, formatDate, formatDateTime, formatTime } from '../../lib/format.js';
import { accountPurposes } from '../../lib/labels.js';
import { numberField, textField } from '../../lib/fields.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { entityPicker } from '../../ui/picker.js';
import { openEntityForm } from '../../ui/entityForm.js';
import { createCrudList } from '../../ui/crudList.js';
import { confirmDialog } from '../../ui/confirmDialog.js';
import { isAdmin } from '../../lib/permissions.js';
import { paymentPopover } from '../../ui/paymentPopover.js';
import { toast } from '../../ui/toast.js';

export function exportWarning(row) {
  if (!row.export_id && !row.export_file_name) return '';
  const file = row.export_file_name ? ' «' + row.export_file_name + '»' : '';
  return `Готовый реестр${file} останется без изменений. Если он уже загружен во внешнюю систему, скорректируйте зачисление вручную.`;
}

export function transferFilters(row) {
  return { purpose: row.personal_account_purpose, status: 'active', contains: true, exclude_id: row.personal_account_id };
}

function remainder(row) {
  return (Math.round(row.amount * 100) - Math.round(row.transfer_amount * 100)) / 100;
}

export function transferSummary(row) {
  const rest = remainder(row);
  const from = row.transfer_source ? `ЛС ${row.transfer_source} → ` : '';
  const moved = `${formatMoney(row.transfer_amount)} · ${from}ЛС ${row.transfer_target}`;
  return rest ? `Частичный перенос. ${moved}. На исходном ЛС осталось ${formatMoney(rest)}` : `Перенесён. ${moved}`;
}

export function paymentSource(row) {
  const query = '?payment_id=' + row.payment_id;
  if (row.registry_id) return {
    href: '/payment-registries/' + row.registry_id + query,
    label: 'Реестр № ' + (row.registry_number || row.registry_id),
  };
  if (row.statement_id) return {
    href: '/bank-statements/' + row.statement_id + query,
    label: 'Выписка № ' + row.statement_id,
  };
  return { href: '/payments/incoming' + query, label: 'Платёж № ' + row.payment_id };
}

function paymentCell(row) {
  const { href, label } = paymentSource(row);
  const date = [formatDate(row.payment_date), formatTime(row.payment_time)].filter(Boolean).join(' ');
  return el('div', { class: 'transfer-payment' }, [
    el('a', { href }, label),
    row.payer_name && el('div', {}, row.payer_name),
    el('div', {}, [row.registry_id || row.statement_id ? '№ ' + row.payment_id : '', date,
      formatMoney(row.original_amount)].filter(Boolean).join(' · ')),
  ]);
}

export function transferIndicator(row, onHistory) {
  const summary = transferSummary(row);
  const details = el('div', { class: 'transfer-details' });
  const control = paymentPopover(summary, '⇄', [
    el('strong', {}, remainder(row) ? 'Частичный перенос' : 'Перенос платежа'),
    el('div', { class: 'transfer-details' }, [
      el('div', {}, ['Исходный ЛС ', el('strong', {}, row.transfer_source || '—')]),
      el('div', {}, ['На ЛС ', el('strong', {}, row.transfer_target)]),
      el('div', {}, 'Перенесено ' + formatMoney(row.transfer_amount)),
      remainder(row) ? el('div', {}, 'Остаток на исходном ЛС ' + formatMoney(remainder(row))) : null,
    ]),
    details,
    isAdmin() && el('a', { href: '/payment-transfers?payment_id=' + row.id, onclick: onHistory }, 'История переносов'),
  ], 'payment-moved');
  if (isAdmin()) {
    const panel = control.querySelector('[popover]');
    panel.addEventListener('beforetoggle', async event => {
      if (event.newState !== 'open') return;
      details.textContent = 'Загрузка…';
      try {
        const { items } = await transfersApi.list({ payment_id: row.id, limit: 1 });
        const transfer = items[0];
        if (transfer?.id !== row.transfer_id || transfer.cancelled_at) {
          details.textContent = 'Перенос изменился. Обновите страницу.';
          return;
        }
        details.replaceChildren(
          el('div', {}, [formatDateTime(transfer.created_at), transfer.author].join(' · ')),
          el('div', {}, 'Основание — ' + transfer.reason),
        );
        if (transfer.comment) details.append(el('div', {}, transfer.comment));
      } catch (error) {
        details.textContent = describeApiError(error).message;
      }
    });
  }
  return control;
}

export function transferActions(row, reload, onHistory) {
  if (!row.personal_account_id || row.deleted_at) return [];
  const history = el('a', { href: `/payment-transfers?payment_id=${row.id}`, onclick: onHistory }, 'История переносов');
  if (row.transfer_id || !accountPurposes[row.personal_account_purpose]) return [history];
  function open() {
    openEntityForm({
      title: `Перенос с ЛС ${row.personal_account_number} (${accountPurposes[row.personal_account_purpose]}) · ${formatDate(row.payment_date)} · ${formatMoney(row.amount)}`,
      fields: [
        ...(row.export_id ? [{ type: 'section', virtual: true, label: 'Платёж уже выгружен', help: exportWarning(row) }] : []),
        { type: 'picker', name: 'target_id', label: 'На лицевой счёт', required: true, full: true, component: entityPicker('personal_account', { filters: transferFilters(row), limit: 30 }), help: 'Введите от двух цифр из любой части номера. Сначала показаны совпадения по последним цифрам. Выберите открытый счёт той же организации.' },
        numberField('amount', 'Сумма переноса, ₽', { required: true, min: 0.01, max: row.amount, step: 0.01, help: 'Для частичного переноса уменьшите сумму.' }),
        textField('reason', 'Основание', { required: true }),
        textField('comment', 'Комментарий', { full: true }),
      ],
      fixed: { payment_id: row.id, source_id: row.personal_account_id, updated_at: row.updated_at },
      initialValues: { amount: String(row.amount) },
      save: transfersApi.create, onSaved: reload, submitLabel: 'Подтвердить перенос', successMessage: 'Перенос выполнен',
    });
  }
  return [el('button', { type: 'button', class: 'btn btn-sm', onclick: open }, 'Перенести платёж'), history];
}

export function transfersPage(container, params, query = {}) {
  const payment = query.payment_id;
  async function cancel(row) {
    if (!await confirmDialog({ title: 'Отменить перенос?', message: `Вернуть ${formatMoney(row.amount)} с ЛС ${row.target_number} на ЛС ${row.source_number}? ${exportWarning(row)} ${row.adjustment_id ? "Корректировочный реестр останется в журнале. Если он загружен, отмените корректировку в Домовладельце вручную." : ""}`, confirmLabel: 'Вернуть сумму' })) return;
    try {
      await transfersApi.cancel(row.id);
      toast.success('Перенос отменён');
      list.reload();
    } catch (error) {
      toast.error(describeApiError(error).message);
    }
  }
  const list = createCrudList({
    entityTitle: 'Перенос', api: transfersApi, canEdit: false, fixedQuery: payment ? { payment_id: payment } : {},
    columns: [
      { key: 'created_at', label: 'Перенос', primary: true, render: r => `${formatDateTime(r.created_at)} · ${r.author}` },
      { key: 'payment_id', label: 'Платёж', render: paymentCell },
      { key: 'source_number', label: 'С ЛС' },
      { key: 'target_number', label: 'На ЛС' },
      { key: 'amount', label: 'Перенесено', render: r => formatMoney(r.amount) },
      { key: 'reason', label: 'Основание', render: r => [r.reason, r.comment].filter(Boolean).join(' · ') },
      { key: 'adjustment_id', label: 'Домовладелец', render: r => transferAdjustment(r, () => list.reload()) },
      { key: 'cancelled_at', label: 'Статус', render: r => r.cancelled_at
        ? `Отменён · ${formatDateTime(r.cancelled_at)} · ${r.cancelled_user}`
        : el('button', { type: 'button', class: 'btn btn-sm', onclick: () => cancel(r) }, 'Отменить перенос') },
    ],
    emptyMessage: 'Переносов нет',
  });
  container.replaceChildren(el('div', { class: 'page' }, [
    el('h1', {}, payment ? `Переносы платежа № ${payment}` : 'Переносы платежей'),
    payment ? el('a', { href: '/payment-transfers' }, 'Все переносы') : null, list.element,
  ]));
}
