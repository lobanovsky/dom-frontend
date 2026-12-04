import { client } from '../../api/client.js';
import { el } from '../../lib/dom.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { gateVehicleLabel } from '../../lib/gate.js';

export const catalogPath = '/api/v1/gate-vehicle-catalog';

export function catalogVehiclePicker(vehicle = {}) {
  const plate = el('input', { maxlength: 24, placeholder: 'Госномер', 'aria-label': 'Госномер', value: vehicle.plate_number || '' });
  const brand = el('input', { maxlength: 80, placeholder: 'Марка / модель', 'aria-label': 'Марка / модель', value: vehicle.brand || '', readonly: Boolean(vehicle.catalog_id) });
  const result = el('div', { class: 'gate-catalog-result', 'aria-live': 'polite' });
  let selected = vehicle.catalog_id || 0;
  let serial = 0;
  const search = el('button', { type: 'button', class: 'btn btn-sm', onclick: lookup }, 'Найти авто');
  const element = el('fieldset', { class: 'gate-catalog-picker' }, [el('legend', {}, 'Автомобиль'),
    el('div', { class: 'gate-catalog-picker-fields' }, [plate, search]), result, brand,
  ]);
  if (selected) result.textContent = vehicle.needs_review ? 'Марка требует проверки' : 'Выбран автомобиль из каталога';

  function reset() {
    serial++;
    selected = 0;
    brand.readOnly = false;
    brand.value = '';
    result.replaceChildren();
    plate.setCustomValidity(plate.value.trim() ? 'Найдите госномер в каталоге и подтвердите выбор.' : '');
  }

  plate.addEventListener('input', reset);
  async function lookup() {
    const q = plate.value.trim();
    if (!q) { plate.focus(); return; }
    const current = ++serial;
    result.textContent = 'Ищем…';
    try {
      const { items } = await client.get(catalogPath, { query: { q, exact: true } });
      if (current !== serial) return;
      const match = items[0];
      if (match) {
        result.replaceChildren(el('span', {}, gateVehicleLabel(match) + (match.needs_review ? ' · Марка требует проверки' : '')),
          el('button', { type: 'button', class: 'btn btn-sm', onclick: () => {
            selected = match.id;
            plate.value = match.plate_number;
            brand.value = match.brand;
            brand.readOnly = true;
            plate.setCustomValidity('');
            result.textContent = match.needs_review ? 'Марка требует проверки' : 'Выбран автомобиль из каталога';
          } }, 'Использовать'));
      } else {
        result.replaceChildren(el('span', {}, 'Госномер не найден'),
          el('button', { type: 'button', class: 'btn btn-sm', onclick: () => {
            selected = 0;
            brand.readOnly = false;
            plate.setCustomValidity('');
            result.textContent = 'Автомобиль будет добавлен при сохранении доступа';
            brand.focus();
          } }, 'Добавить автомобиль'));
      }
    } catch (error) {
      if (current === serial) result.textContent = describeApiError(error).message;
    }
  }

  return { element, plate, brand, reset,
    value: () => ({ plate_number: plate.value.trim(), brand: brand.value.trim(), ...(selected ? { catalog_id: selected } : {}) }),
  };
}
