import { client } from '../api/client.js';
import { el } from '../lib/dom.js';
import { describeApiError } from '../lib/apiErrors.js';
import { formatDateTime } from '../lib/format.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { renderTable } from '../ui/table.js';

const path = '/api/v1/resident-announcements';
const states = { active:'Опубликовано', withdrawn:'Снято', expired:'Истёк срок', hidden:'Скрыто', deleted:'Удалено', inactive:'Нет права собственности' };
const categories = { flat:'Квартиры', parking:'Машиноместа', storage:'Кладовые', things:'Вещи', other:'Прочее' };
const kinds = { sell:'Продам', let:'Сдам в аренду', give:'Отдам бесплатно', buy:'Куплю', rent:'Сниму', seek:'Ищу' };
const price = a => a.kind === 'give' ? 'Бесплатно' : !a.price ? 'Договорная' :
  a.price.toLocaleString('ru-RU') + ' ₽' + ({ day:' / сутки', month:' / месяц' }[a.unit] || '');

function button(text, fn) {
  return el('button', { type:'button', class:'btn', onclick:async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try { await fn(); }
    catch (err) { toast.error(describeApiError(err).message); }
    finally { b.disabled = false; }
  } }, text);
}
function options(title, choices) {
  return el('select', { 'aria-label':title }, Object.entries({ '':title, ...choices }).map(([value,name]) => el('option', { value }, name)));
}

export function announcementsPage(container) {
  const search = el('input', { type:'search', placeholder:'Заголовок, текст, автор' });
  const status = options('Все состояния', states);
  const category = options('Все категории', categories);
  const reports = el('input', { type:'checkbox' });
  const host = el('div');
  let seq = 0;

  async function detail(id) {
    const url = path+'/'+id;
    const a = await client.get(url);
    const contacts = el('div');
    contacts.append(button('Показать контакты', async () => {
      const c = await client.get(url+'/contacts');
      contacts.textContent = [c.phone,c.telegram && '@'+c.telegram].filter(Boolean).join(' · ');
    }));
    const command = (title,action) => button(title, async () => {
      const reason = action==='hide' ? prompt('Причина скрытия для автора (до 500 символов)') : '';
      if (reason===null) return;
      await client.post(url+'/'+action,{reason});
      modal.close();
      await load();
    });
    const modal = openModal({ title:a.title, content:el('div', { style:'overflow-wrap:anywhere' }, [
      el('p', {}, [a.address,a.author,a.name,states[a.status]].join(' · ')),
      el('p', {}, 'Уникальных просмотров — ' + (a.views ?? 0)),
      el('strong', {}, [categories[a.category],kinds[a.kind],price(a)].join(' · ')),
      el('p', { style:'white-space:pre-wrap' }, a.description), contacts,
      a.hidden_reason && el('p', {}, 'Причина скрытия — '+a.hidden_reason),
      ...(a.complaints || []).map(c => el('p', {}, (c.resolved_at?'Обработано':'Жалоба')+' — '+c.reason)),
      el('div', { class:'form-actions' }, [
        a.status==='deleted' ? null : a.status==='hidden' ? command('Восстановить','restore') : command('Скрыть','hide'),
        a.reports>0 && command('Закрыть все жалобы','resolve'),
      ]),
    ]) });
  }

  async function load(offset=0) {
    const ticket = ++seq;
    try {
      const rows = await client.get(path, { query:{ offset, q:search.value.trim(), category:category.value,
        status:status.value, reports:reports.checked?'1':'0' } });
      if (ticket!==seq) return;
      host.replaceChildren(renderTable({ rows, columns:[
        { label:'Объявление', primary:true, render:a => button(a.title,()=>detail(a.id)) },
        { label:'Автор', key:'author' }, { label:'Дом', key:'address' },
        { label:'Категория', render:a=>categories[a.category] },
        { label:'Цена', render:price },
        { label:'Дата', render:a=>formatDateTime(a.published_at) },
        { label:'Состояние', render:a=>states[a.status] },
        { label:'Просмотры', key:'views' },
        { label:'Жалобы', key:'reports' },
      ] }), el('div', { class:'form-actions' }, [
        offset>0 && button('Назад',()=>load(offset-20)),
        rows.length===20 && button('Далее',()=>load(offset+20)),
      ]));
    } catch (e) {
      if (ticket===seq) host.replaceChildren(el('p', { class:'form-error' }, describeApiError(e).message));
    }
  }
  container.replaceChildren(el('h1', {}, 'Объявления жителей'),
    el('form', { class:'table-toolbar', onsubmit:e=>{ e.preventDefault(); load(); } }, [
      search, category, status, el('label', {}, [reports,' С жалобами']), el('button', { class:'btn' }, 'Найти'),
    ]), host);
  load();
}
