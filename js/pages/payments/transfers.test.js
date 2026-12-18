import test from 'node:test';
import assert from 'node:assert/strict';
import { exportWarning, transferFilters } from './transfers.js';

test('предупреждение при переносе и отмене учитывает готовую выгрузку', () => {
  assert.equal(exportWarning({}), '');
  assert.match(exportWarning({ export_id: 1 }), /вручную/);
  assert.match(exportWarning({ export_file_name: '01.txt' }), /01.txt/);
});

test('выбор получателя ограничен открытыми ЛС того же назначения без исходного счёта', () => {
  for (const purpose of ['utilities', 'capital_repair']) {
    assert.deepEqual(transferFilters({ personal_account_purpose: purpose, personal_account_id: 7 }),
      { purpose, status: 'active', exclude_id: 7 });
  }
});
