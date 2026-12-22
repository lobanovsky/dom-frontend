import { client } from '../api/client.js';
import { buildingsApi } from '../api/resources.js';
import { el } from '../lib/dom.js';
import { buildingLabel } from '../lib/buildings.js';
import { describeApiError } from '../lib/apiErrors.js';
import { formatDateTime } from '../lib/format.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { renderTable } from '../ui/table.js';

const path = '/api/v1/resident-mailings';
const groups = { apartment: 'Квартиры', parking_space: 'Машиноместа', commercial: 'Коммерческие помещения' };
const groupNames = kinds => kinds.map(k => groups[k]).join(', ');
const pending = row => row.total - row.sent - row.failed;
const signatureText = `С уважением,
Правление ТСН «МР17ДОМ1»
Наш сайт http://mr17dom1.ru`;

function newRequestId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // В локальной сети без HTTPS доступен только getRandomValues.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function mailingsPage(container) {
  const building = el('select', { required: true });
  const checks = Object.keys(groups).map(value => el('input', { type: 'checkbox', value }));
  const subject = el('input', { required: true, maxlength: 180 });
  const message = el('textarea', { required: true, rows: 8, maxlength: 19000 });
  const signature = el('textarea', { rows: 3, maxlength: 998 }, signatureText);
  const field = (label, input) => el('label', { class: 'field' }, [label, input]);
  const preview = el('button', { class: 'btn btn-primary', disabled: true }, 'Предпросмотр');
  const notice = el('p', { class: 'form-error' });
  const history = el('div');
  let timer, modal, historyModal, requestId, enabled = false, disposed = false, version = 0;

  function useTemplate() {
    if ((subject.value || message.value) && !confirm('Заменить тему и текст письма шаблоном?')) return;
    subject.value = 'Исправленные квитанции за квартиру';
    message.value = `Уважаемые собственники!

В ранее отправленных квитанциях за квартиры была ошибка. Мы её исправили и уже отправили новые квитанции. Пожалуйста, используйте для оплаты последнюю версию.

Приносим извинения за неудобства.`;
    requestId = null;
  }

  async function showDetails(row) {
    const content = el('div', { style: 'overflow-wrap:anywhere' }, 'Загрузка…');
    historyModal = openModal({ title: 'Рассылка от ' + formatDateTime(row.created_at), wide: true, content });
    try {
      const { body, recipients } = await client.get(path + '/' + row.id);
      content.replaceChildren(
        el('h3', {}, row.subject),
        el('p', {}, row.building + ' · ' + groupNames(row.kinds)),
        el('p', { style: 'white-space:pre-wrap' }, body),
        el('details', {}, [
          el('summary', {}, 'Адреса получателей (' + recipients.length + ')'),
          el('ul', {}, recipients.map(email => el('li', {}, email))),
        ]),
      );
    } catch (e) {
      content.textContent = describeApiError(e).message;
    }
  }

  async function refresh() {
    const current = ++version;
    clearTimeout(timer);
    try {
      const result = await client.get(path);
      if (disposed || version !== current) return;
      enabled = result.enabled;
      notice.textContent = enabled ? '' : 'Отправка почты не настроена. Доступен только предпросмотр.';
      const rows = result.items || [];
      history.replaceChildren(renderTable({ rows, columns: [
        { label: 'Тема', primary: true, render: row => el('button', {
          type: 'button', class: 'link-button', onclick: () => showDetails(row),
        }, row.subject) },
        { label: 'Дата', render: row => formatDateTime(row.created_at) },
        { label: 'Автор', key: 'author' },
        { label: 'Дом', key: 'building' },
        { label: 'Группы', render: row => groupNames(row.kinds) },
        { label: 'Всего', key: 'total' },
        { label: 'В очереди', render: pending },
        { label: 'Принято сервером', key: 'sent' },
        { label: 'Ошибки', key: 'failed' },
      ] }));
      if (rows.some(row => pending(row) > 0) && enabled) timer = setTimeout(refresh, 5000);
    } catch (e) {
      if (!disposed && version === current) history.textContent = describeApiError(e).message;
    }
  }

  async function review(event) {
    event.preventDefault();
    if (preview.disabled) return;
    const kinds = checks.filter(c => c.checked).map(c => c.value);
    if (!kinds.length) return toast.error('Выберите хотя бы одну группу');
    if (!subject.value.trim() || !message.value.trim()) return toast.error('Заполните тему и текст письма');
    const house = building.selectedOptions[0].textContent;
    requestId ||= newRequestId();
    const draft = { building_id: Number(building.value), kinds, request_id: requestId,
      subject: subject.value.trim(), body: [message.value.trim(), signature.value.trim()].filter(Boolean).join('\n\n') };
    preview.disabled = true;
    try {
      const result = await client.post(path + '/preview', draft);
      if (disposed || requestId !== draft.request_id) return;
      const send = el('button', { class: 'btn btn-primary', disabled: !enabled || !result.count, onclick: async () => {
        send.disabled = true;
        preview.disabled = true;
        try {
          await client.post(path + '/send', { ...draft, preview: result.preview });
          modal.close();
          toast.success('Писем в очереди — ' + result.count);
          if (requestId === draft.request_id) {
            form.reset();
            requestId = null;
          }
          if (!disposed) refresh();
        } catch (e) {
          toast.error(describeApiError(e).message);
          send.disabled = false;
        } finally { preview.disabled = false; }
      } }, 'Отправить (' + result.count + ')');
      modal = openModal({ title: 'Проверка рассылки', wide: true, content: [
        el('strong', {}, house + ' · ' + groupNames(kinds)),
        el('p', {}, 'Уникальных адресов — ' + result.count + '. Собственников без подходящего email — ' +
          result.missing + '. Повторяющихся адресов исключено — ' + result.duplicates + '.'),
        el('h3', { style: 'overflow-wrap:anywhere' }, draft.subject),
        el('div', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, draft.body),
        el('div', { class: 'form-actions' }, [
          el('button', { class: 'btn', onclick: () => modal.close() }, 'Вернуться к редактированию'), send,
        ]),
      ] });
    } catch (e) {
      toast.error(describeApiError(e).message);
    } finally { preview.disabled = false; }
  }

  const form = el('form', { class: 'card', onsubmit: review, oninput: () => { requestId = null; } }, [
    field('Дом', building),
    el('div', { class: 'table-toolbar' }, checks.map(c => el('label', {}, [c, ' ' + groups[c.value]]))),
    el('p', {}, 'Каждый основной email действующих собственников получит одно письмо, даже если собственник входит в несколько групп.'),
    el('button', { type: 'button', class: 'btn', style: 'margin-bottom:var(--space-4)', onclick: useTemplate }, 'Шаблон об исправленных квитанциях'),
    field('Тема', subject), field('Текст письма', message), field('Подпись', signature), notice, preview,
  ]);
  container.replaceChildren(el('h1', {}, 'Рассылки жителям'), form, el('h2', {}, 'История рассылок'), history);
  buildingsApi.list({ limit: 200 }).then(({ items }) => {
    if (items.length !== 1) building.append(el('option', { value: '' }, 'Выберите дом'));
    for (const b of items) building.append(el('option', { value: b.id }, buildingLabel(b)));
    preview.disabled = !items.length;
  }).catch(e => toast.error(describeApiError(e).message));
  refresh();
  return () => { disposed = true; clearTimeout(timer); modal?.close(); historyModal?.close(); };
}
