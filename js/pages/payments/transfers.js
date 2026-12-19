import { transferAdjustment } from '../../ui/transferAdjustment.js';
import { transfersApi } from '../../api/resources.js';
import { el } from '../../lib/dom.js';
import { formatMoney, formatDate, formatDateTime } from '../../lib/format.js';
import { accountPurposes } from '../../lib/labels.js';
import { numberField, textField } from '../../lib/fields.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { entityPicker } from '../../ui/picker.js';
import { openEntityForm } from '../../ui/entityForm.js';
import { createCrudList } from '../../ui/crudList.js';
import { confirmDialog } from '../../ui/confirmDialog.js';
import { toast } from '../../ui/toast.js';

export function exportWarning(row) {
  if (!row.export_id && !row.export_file_name) return '';
  const file = row.export_file_name ? ' «' + row.export_file_name + '»' : '';
  return `Готовый реестр${file} останется без изменений. Если он уже загружен во внешнюю систему, скорректируйте зачисление вручную.`;
}

export function transferFilters(row) {
  return { purpose: row.personal_account_purpose, status: 'active', contains: true, exclude_id: row.personal_account_id };
}

export function transferSummary(row) {
  const rest = Math.round(row.amount * 100) - Math.round(row.transfer_amount * 100);
  const moved = `${formatMoney(row.transfer_amount)} → ЛС ${row.transfer_target}`;
  return rest ? `Частичный перенос. ${moved}. На исходном ЛС осталось ${formatMoney(rest / 100)}` : `Перенесён. ${moved}`;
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
      { key: 'payment_id', label: 'Платёж', render: r => `№ ${r.payment_id} от ${formatDate(r.payment_date)} · ${formatMoney(r.original_amount)}` },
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
