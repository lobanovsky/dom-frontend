import { canManageGate, isAdmin } from '../lib/permissions.js';
import { describeApiError } from '../lib/apiErrors.js';
import { definitionList } from './common.js';
import { el } from '../lib/dom.js';
import { client } from '../api/client.js';
import { buildingsApi } from '../api/resources.js';
import { openModal } from '../ui/modal.js';
import { confirmDialog } from '../ui/confirmDialog.js';
import { toast } from '../ui/toast.js';
import { renderTable } from '../ui/table.js';
import { createPager } from '../ui/pager.js';
import { loadPageSize, savePageSize } from '../lib/pageSize.js';
import { formatPhone } from '../lib/format.js';

const path = '/api/v1/resident-requests';
const statuses = { new: 'Новая', in_progress: 'В работе', done: 'Выполнена', rejected: 'Отклонена' };
const channels = { phone: 'Телефон', whatsapp: 'WhatsApp', telegram: 'Telegram', max: 'MAX', any: 'Неважно' };
const statusStyles = { new: ['badge-request-new', '●'], in_progress: ['badge-warning', '◷'], done: ['badge-success', '✓'], rejected: ['badge-danger', '✕'] };
function statusBadge(status) {
  const [style, icon] = statusStyles[status];
  return el('span', { class: `badge ${style}` }, [el('span', { 'aria-hidden': 'true' }, icon), ' ', statuses[status]]);
}
const date = (value) => new Date(value).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
const places = (r) => el('div', {}, (r.properties ?? [r]).map((p) =>
  el('div', {}, `${p.address} · ${p.premises_kind} № ${p.premises_number}`)));
const option = (value, label) => el('option', { value }, label);

export async function residentRequestsPage(container) {
  const editable = canManageGate();
  const admin = isAdmin();
  let offset = 0;
  let pageSize = loadPageSize();
  const pager = createPager({
    pageSize,
    onPrevious: () => { offset = Math.max(0, offset - pageSize); load(); },
    onNext: () => { offset += pageSize; load(); },
    onSizeChange: (size) => { pageSize = size; savePageSize(size); refresh(); },
  });
  let sequence = 0;
  const host = el('div', {});
  const status = el('select', {}, [option('open', 'Открытые'), option('', 'Все'), ...Object.entries(statuses).map(([v, l]) => option(v, l))]);
  const urgent = el('select', {}, [option('', 'Все'), option('true', 'Срочные'), option('false', 'Обычные')]);
  const building = el('select', {}, option('', 'Все дома'));
  const search = el('input', { type: 'search', maxlength: 120, placeholder: 'Номер заявки, помещение или имя' });
  const filters = el('form', { class: 'table-toolbar', onsubmit: (event) => {
    event.preventDefault();
    refresh();
  } }, [
    el('label', { class: 'field' }, ['Статус', status]),
    el('label', { class: 'field' }, ['Срочность', urgent]),
    el('label', { class: 'field' }, ['Дом', building]),
    el('label', { class: 'field' }, ['Поиск', search]),
    el('button', { type: 'submit', class: 'btn' }, 'Найти'),
  ]);
  for (const select of [status, urgent, building]) select.addEventListener('change', refresh);
  container.replaceChildren(el('div', { class: 'page' }, [el('h1', {}, 'Заявки от жителей'), filters, host, pager.element]));
  await Promise.all([load(), loadBuildings()]);

  function refresh() { offset = 0; return load(); }

  async function loadBuildings() {
    try {
      if (!isAdmin()) {
        const { items } = await client.get('/api/v1/gate-access/scheme/buildings');
        building.append(...items.map((b) => option(b.id, b.address)));
        return;
      }
      for (let start = 0; ; start += 200) {
        const { items } = await buildingsApi.list({ limit: 200, offset: start });
        building.append(...items.map((b) => option(b.id, b.name || b.address)));
        if (items.length < 200) break;
      }
    } catch { building.options[0].textContent = 'Не удалось загрузить список домов'; }
  }

  async function load() {
    const current = ++sequence;
    const start = offset;
    const limit = pageSize;
    pager.setLoading();
    host.replaceChildren(el('p', { role: 'status' }, 'Загрузка…'));
    try {
      const { items, has_more: more } = await client.get(path, { query: {
        offset: start, limit, status: status.value, urgent: urgent.value, building_id: building.value, q: search.value.trim(),
      } });
      if (current !== sequence) return;
      if (!items.length && start > 0) { offset = Math.max(0, start - limit); return load(); }
      host.replaceChildren(renderTable({ rows: items,
        rowActions: (r) => [
          el('button', { type: 'button', class: 'btn btn-sm', onclick: () => open(r.id) }, 'Просмотреть'),
          ...(admin && r.status === 'rejected' ? [el('button', { type: 'button', class: 'btn btn-sm btn-danger', onclick: () => remove(r) }, 'Удалить')] : []),
        ],
        emptyMessage: 'Заявок по этим условиям нет', columns: [
        { key: 'id', primary: true, label: '№', render: (r) => el('button', { type: 'button', class: 'link-button', onclick: () => open(r.id) }, String(r.id)) },
        { key: 'created_at', label: 'Дата (МСК)', render: (r) => date(r.created_at) },
        { key: 'premises_number', label: 'Помещения', render: places },
        { key: 'author', label: 'Заявитель' },
        { key: 'description', label: 'Описание', render: (r) => r.description.length > 100 ? r.description.slice(0, 100) + '…' : r.description },
        { key: 'urgent', label: 'Срочность', render: (r) => r.urgent ? el('strong', {}, 'Срочно') : 'Обычная' },
        { key: 'status', label: 'Статус', render: (r) => statusBadge(r.status) },
      ] }));
      pager.update({ offset: start, count: items.length, limit, hasMore: more });
    } catch (error) {
      if (current === sequence) host.replaceChildren(el('p', { role: 'alert' }, error.message));
    }
  }

  async function remove(request) {
    const confirmed = await confirmDialog({
      title: 'Удалить заявку от жителя',
      message: `Удалить заявку № ${request.id} без возможности восстановления?`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await client.delete(`${path}/${request.id}`);
      toast.success(`Заявка № ${request.id} удалена.`);
      await load();
    } catch (error) {
      toast.error(describeApiError(error).message);
    }
  }

  async function open(id) {
    const content = el('div', {}, 'Загрузка…');
    openModal({ title: `Заявка № ${id}`, content, wide: true });
    const details = async () => {
      try {
        const r = await client.get(`${path}/${id}`);
        const error = el('p', { role: 'alert' });
        const actions = el('fieldset', { class: 'request-status-actions' }, el('legend', {}, 'Сменить статус'));
        async function change(next, comment = '') {
          actions.disabled = true;
          error.textContent = '';
          try {
            await client.post(`${path}/${id}/status`, { previous_status: r.status, status: next, comment });
            await Promise.all([details(), load()]);
          } catch (e) {
            if (e.status === 409) {
              await Promise.all([details(), load()]);
              content.prepend(el('p', { role: 'alert' }, 'Статус изменился. Показана актуальная заявка.'));
            } else error.textContent = e.message;
          } finally { actions.disabled = false; }
        }
        const next = r.status === 'new' ? 'in_progress' : 'done';
        if (editable && ['new', 'in_progress'].includes(r.status)) {
          actions.append(
            el('button', { type: 'button', class: 'btn', onclick: () => change(next) }, r.status === 'new' ? 'Взять в работу' : 'Отметить выполненной'),
            el('button', { type: 'button', class: 'btn btn-danger-text', onclick: () => {
              const comment = el('textarea', { maxlength: 2000, rows: 4 });
              actions.replaceChildren(el('legend', {}, 'Отклонить заявку'), el('form', {
                onsubmit: (event) => { event.preventDefault(); change('rejected', comment.value); },
              }, [
                el('label', { class: 'field' }, ['Комментарий (необязательно)', comment]),
                el('p', { class: 'field-help' }, 'Комментарий увидит житель.'),
                el('div', { class: 'request-status-buttons' }, [
                  el('button', { type: 'submit', class: 'btn btn-danger' }, 'Отклонить заявку'),
                  el('button', { type: 'button', class: 'btn', onclick: details }, 'Отмена'),
                ]),
              ]));
            } }, 'Отклонить'),
          );
        }
        content.replaceChildren(
          el('p', {}, [statusBadge(r.status), `${r.urgent ? ' · Срочно' : ''} · ${date(r.created_at)} МСК`]),
          el('section', { class: 'request-description' }, [
            el('h3', {}, 'Описание заявки'),
            el('p', {}, r.description),
          ]),
          definitionList([
            ['Помещения', places(r)],
            ['Заявитель', r.author],
            ['Телефон', el('a', { href: `tel:+${r.phone}` }, formatPhone(r.phone))],
            ['Способ связи', [channels[r.channel], r.handle].filter(Boolean).join(' · ')],
            ['Удобное время', r.available_from ? `${r.available_from.slice(0, 5)}–${r.available_to.slice(0, 5)} МСК` : null],
          ]),
          error,
          ...(actions.children.length > 1 ? [actions] : []),
          el('section', { class: 'request-status-history' }, [
            el('h3', {}, 'История статусов'),
            el('ul', {}, (r.history || []).map((e) => el('li', { style: 'overflow-wrap: anywhere' }, `${date(e.created_at)} МСК · ${e.admin} · ${statuses[e.previous_status]} → ${statuses[e.status]}${e.comment ? ' · ' + e.comment : ''}`))),
          ]),
        );
      } catch (e) { content.replaceChildren(el('p', { role: 'alert' }, e.message)); }
    };
    await details();
  }
}
