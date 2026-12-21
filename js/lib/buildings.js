import { formatArea } from './format.js';

// Как показывать дом: короткое название, если задано, иначе адрес. Покрыто тестами.

// Дом из справочника: {name, address}.
export const buildingLabel = (building) => (building && (building.name || building.address)) || '';

// Дом внутри другой записи (счётчик, норматив, назначение): поля building_name и building_address.
export const buildingLabelOf = (item) => (item && (item.building_name || item.building_address)) || '';

export function premisesAreaRows(areas) {
  if (!areas) return [];
  return [
    ['Площадь квартир', 'apartment'],
    ['Площадь коммерческих помещений', 'commercial'],
    ['Площадь машиномест', 'parking_space'],
  ].map(([label, kind]) => {
    const { area = 0, missing = 0 } = areas[kind] || {};
    const value = missing && !area ? 'Нет данных' : formatArea(area);
    return [label, missing ? `${value} (без указанной площади: ${missing})` : value];
  });
}

export function paperPeriods(items, periods, available) {
  const kinds = new Set(items.filter(item => item.paper_receipt).map(item => item.kind));
  return periods.filter(period => [...kinds].every(kind => available[period].includes(kind)));
}
