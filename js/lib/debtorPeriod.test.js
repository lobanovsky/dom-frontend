import test from 'node:test';
import assert from 'node:assert/strict';
import { debtorPeriod } from './debtorPeriod.js';

test('Месяц отчёта определяется по имени Excel-файла', () => {
  assert.equal(debtorPeriod('Должники 2026-12.xlsx'), '2026-12');
  assert.equal(debtorPeriod('Долги_2026-01_копия.xlsx'), '2026-01');
});

test('Для отсутствующего, некорректного или неоднозначного периода нужен ручной выбор', () => {
  for (const name of [undefined, 'Долги.xlsx', '2026-13.xlsx', '2026-111.xlsx', '2026-11_2026-12.xlsx']) {
    assert.equal(debtorPeriod(name), '');
  }
});
