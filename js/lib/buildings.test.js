import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingLabel, buildingLabelOf, premisesAreaRows } from './buildings.js';

test('buildingLabel: название, иначе адрес', () => {
  assert.equal(buildingLabel({ name: 'Паркинг', address: 'г. Москва, ул. Длинная, д. 1' }), 'Паркинг');
  assert.equal(buildingLabel({ name: null, address: 'г. Москва, ул. Длинная, д. 1' }), 'г. Москва, ул. Длинная, д. 1');
  assert.equal(buildingLabel({ name: '', address: 'адрес' }), 'адрес');
  assert.equal(buildingLabel(undefined), '');
});

test('buildingLabelOf: building_name, иначе building_address', () => {
  assert.equal(buildingLabelOf({ building_name: 'Паркинг', building_address: 'адрес' }), 'Паркинг');
  assert.equal(buildingLabelOf({ building_name: null, building_address: 'адрес' }), 'адрес');
  assert.equal(buildingLabelOf(null), '');
});

test('Площади помещений различают отсутствие помещений и пропуски в данных', () => {
  const rows = premisesAreaRows({ apartment: { area: 93.25, missing: 1 }, commercial: { area: 0, missing: 2 } });
  assert.deepEqual(rows.map(row => row[1]), ['93,25 м² (без указанной площади: 1)', 'Нет данных (без указанной площади: 2)', '0 м²']);
  assert.deepEqual(premisesAreaRows(undefined), []);
});
