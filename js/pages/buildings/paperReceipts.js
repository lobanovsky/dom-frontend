import { paperReceiptsApi } from '../../api/resources.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { buildingLabel, paperPeriods } from '../../lib/buildings.js';
import { el } from '../../lib/dom.js';
import { monthLabel } from '../../lib/format.js';
import { premisesKinds } from '../../lib/labels.js';
import { openModal } from '../../ui/modal.js';
import { saveFile } from '../../ui/saveFile.js';

const field = (title, control) => el('label', { class: 'field' }, [title, control]);

export async function openPaperReceipts(building) {
  const content = el('div', {}, 'Загрузка списка…');
  openModal({ title: 'Создание квитанций для печати', content, wide: true });
  let data;
  try {
    data = await paperReceiptsApi.list(building.id);
  } catch (error) {
    content.replaceChildren(describeApiError(error).message);
    return;
  }
  const { items, periods, available } = data;
  const month = el('select', { onchange: update });
  const downloadLabel = 'Скачать единый PDF';
  const download = el('button', { type: 'button', class: 'btn btn-primary', onclick: print }, downloadLabel);
  const summary = el('strong');
  const status = el('p', { class: 'field-help', role: 'status' });
  const error = el('p', { class: 'form-error', role: 'alert' });
  const search = el('input', { type: 'search', placeholder: 'Номер помещения', oninput: draw });
  const kinds = [...new Set(items.map(item => item.kind))];
  const kind = el('select', { onchange: draw }, [
    el('option', { value: '' }, 'Все виды'),
    ...kinds.map(k => el('option', { value: k }, premisesKinds[k])),
  ]);
  const only = el('input', { type: 'checkbox', onchange: draw });
  const list = el('div', { class: 'paper-list' });
  const filters = el('fieldset', { class: 'paper-selection' }, [
    el('legend', {}, 'Необходима бумажная квитанция'),
    el('div', { class: 'table-toolbar' }, [
      field('Вид помещения', kind), field('Поиск', search), el('label', {}, [only, ' Только отмеченные']),
    ]), list,
  ]);

  function update() {
    const count = items.filter(item => item.paper_receipt).length;
    summary.textContent = `Выбрано помещений — ${count} · Страниц — ${count * 2}`;
    const valid = paperPeriods(items, periods, available);
    const prev = month.value;
    const needsChoice = month.options.length > 0 && !valid.includes(prev);
    month.replaceChildren(...valid.map(value => el('option', { value }, monthLabel(value))));
    if (valid.length && needsChoice) {
      month.prepend(el('option', { value: '' }, 'Выберите другой месяц'));
      month.value = '';
    } else if (valid.includes(prev)) month.value = prev;
    month.disabled = !valid.length;
    download.disabled = !count || !month.value;
    status.textContent = !count ? 'Отметьте помещения для печати.' : !valid.length
      ? 'Нет месяца с полным комплектом архивов для выбранных видов помещений.'
      : 'В PDF войдут все отмеченные помещения независимо от фильтров. Сначала ЖКУ, затем капремонт для каждого помещения.';
  }

  function draw() {
    const rows = items.filter(item => (!only.checked || item.paper_receipt) &&
      (!kind.value || item.kind === kind.value) && item.number.includes(search.value.trim()));
    list.replaceChildren(...rows.map(item => {
      const box = el('input', { type: 'checkbox', checked: item.paper_receipt, onchange: () => toggle(item, box) });
      return el('label', {}, [box, `${premisesKinds[item.kind]} № ${item.number}`]);
    }));
    if (!rows.length) list.textContent = 'Помещений не найдено';
  }

  async function toggle(item, box) {
    filters.disabled = download.disabled = true;
    error.textContent = '';
    try {
      const result = await paperReceiptsApi.set(item.id, box.checked);
      item.paper_receipt = result.enabled;
      if (only.checked) draw();
    } catch (err) {
      box.checked = item.paper_receipt;
      error.textContent = describeApiError(err).message;
    } finally {
      filters.disabled = false;
      update();
    }
  }

  async function print() {
    filters.disabled = month.disabled = download.disabled = true;
    download.setAttribute('aria-busy', 'true');
    download.textContent = 'Формируем PDF…';
    status.textContent = 'Собираем квитанции в один файл. Скачивание начнётся автоматически.';
    error.textContent = '';
    let started = false;
    try {
      saveFile(await paperReceiptsApi.pdf(building.id, month.value));
      started = true;
    } catch (err) {
      error.textContent = describeApiError(err).message;
    } finally {
      download.removeAttribute('aria-busy');
      download.textContent = downloadLabel;
      filters.disabled = false;
      update();
      if (started) status.textContent = 'PDF готов. Скачивание началось.';
    }
  }

  content.replaceChildren(el('p', {}, buildingLabel(building)), summary,
    el('div', { class: 'table-toolbar paper-download' }, [field('Месяц', month), download]),
    status, error, el('p', { class: 'field-help' }, 'Отметки сохраняются сразу и видны собственникам в личном кабинете.'), filters);
  update();
  draw();
}
