import { adjustmentRegistriesApi as api } from '../api/resources.js';
import { transferStatus } from '../lib/adjustment.js';
import { el } from '../lib/dom.js';
import { canWrite } from '../lib/permissions.js';
import { formatMoney } from '../lib/format.js';
import { describeApiError } from '../lib/apiErrors.js';
import { saveFile } from './saveFile.js';
import { toast } from './toast.js';
import { confirmDialog } from './confirmDialog.js';

export function transferAdjustment(row, reload) {
  const id = row.adjustment_id;
  const controls = [el('span', { class: row.uploaded_at && !row.cancelled_at ? 'badge badge-success' : 'badge' }, transferStatus(row))];
  function button(label, action) {
    const node = el('button', { type: 'button', class: 'btn btn-sm', onclick: async () => {
      node.disabled = true;
      try {
        await action();
      } catch (error) {
        toast.error(describeApiError(error).message);
      } finally {
        node.disabled = false;
      }
    } }, label);
    controls.push(node);
  }
  if (id && !row.cancelled_at) {
    button('Скачать', async () => saveFile(await api.download(id)));
  }
  if (canWrite() && !row.cancelled_at && !id) {
    button('Сформировать корректировочный реестр', async () => {
      const amount = formatMoney(row.amount);
      const ok = await confirmDialog({
        title: 'Корректировка для Домовладельца',
        message: `ЛС ${row.source_number} −${amount}, ЛС ${row.target_number} +${amount}. Итог 0 ₽. Используйте файл только если платёж зачислен на исходный ЛС и перенос ещё не учтён. Сначала проверьте поддержку отрицательных сумм и нулевого итога в Домовладельце.`,
        confirmLabel: 'Сформировать и скачать',
      });
      if (!ok) return;
      const registry = await api.fromTransfer(row.id);
      reload();
      saveFile(await api.download(registry.id));
    });
  }
  if (canWrite() && id && (!row.cancelled_at || row.uploaded_at)) {
    button(row.uploaded_at ? 'Снять отметку о загрузке' : 'Отметить загрузку в Домовладелец', async () => {
      await api.setUploaded(id, !row.uploaded_at);
      reload();
    });
  }
  return el('div', { class: 'contact-list' }, controls);
}
