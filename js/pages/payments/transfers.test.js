import test from 'node:test';
import assert from 'node:assert/strict';
import { compactBankLabel } from './incomingPaymentsPage.js';
import { exportWarning, transferFilters, transferSummary } from './transfers.js';

test('предупреждение при переносе и отмене учитывает готовую выгрузку', () => {
  assert.equal(exportWarning({}), '');
  assert.match(exportWarning({ export_id: 1 }), /вручную/);
  assert.match(exportWarning({ export_file_name: '01.txt' }), /01.txt/);
});

test('выбор получателя ограничен открытыми ЛС того же назначения без исходного счёта', () => {
  for (const purpose of ['utilities', 'capital_repair']) {
    assert.deepEqual(transferFilters({ personal_account_purpose: purpose, personal_account_id: 7 }),
      { purpose, status: 'active', contains: true, exclude_id: 7 });
  }
});

test('у банковского счёта видны назначение и три последние цифры', () => {
  assert.equal(compactBankLabel({ number: '407058100478', is_special: true }), 'Капремонт · 478');
  assert.equal(compactBankLabel({ number: '407038100007', is_special: false }), 'ЖКУ · 007');
});

test('подсказка переноса содержит сумму, получателя и остаток при частичном переносе', () => {
  const row = { amount: 100, transfer_amount: 80.01, transfer_target: '0001' };
  assert.match(transferSummary(row), /80,01.*0001.*19,99/);
  assert.doesNotMatch(transferSummary({ ...row, amount: 80.01 }), /осталось/);
});
