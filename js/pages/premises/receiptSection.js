import { premisesApi } from '../../api/resources.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { el } from '../../lib/dom.js';
import { monthLabel } from '../../lib/format.js';
import { saveFile } from '../../ui/saveFile.js';

export function receiptSection(premisesId) {
  const month = el('select', { 'aria-label': 'Месяц квитанции', disabled: true });
  const button = el('button', { type: 'submit', class: 'btn', disabled: true }, 'Скачать квитанцию');
  const message = el('p', { class: 'field-help', role: 'status' }, 'Загружаем доступные месяцы…');
  const form = el('form', { class: 'table-toolbar', onsubmit: async (event) => {
    event.preventDefault();
    if (!month.value) return;
    button.disabled = true;
    month.disabled = true;
    message.textContent = 'Готовим PDF…';
    try {
      saveFile(await premisesApi.receipt(premisesId, month.value));
      message.textContent = '';
    } catch (error) {
      message.textContent = describeApiError(error).message;
    } finally {
      button.disabled = false;
      month.disabled = false;
    }
  } }, [el('label', { class: 'field' }, [el('span', {}, 'Месяц'), month]), button]);

  loadMonths();
  return el('section', { class: 'page-section' }, [
    el('div', { class: 'section-header section-header--sub' }, el('h2', {}, 'Печать квитанции')),
    form,
    message,
  ]);

  async function loadMonths() {
    try {
      const { items } = await premisesApi.receiptPeriods(premisesId);
      month.replaceChildren(...items.map((period) => el('option', { value: period }, monthLabel(period))));
      month.disabled = button.disabled = !items.length;
      message.textContent = items.length ? '' : 'Квитанции ещё не загружены.';
    } catch (error) {
      message.textContent = describeApiError(error).message;
    }
  }
}
