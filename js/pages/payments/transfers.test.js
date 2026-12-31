import test from 'node:test';
import assert from 'node:assert/strict';
import { compactBankLabel } from './incomingPaymentsPage.js';
import { exportWarning, paymentSource, transferFilters, transferSummary } from './transfers.js';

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
  const row = { amount: 100, transfer_amount: 80.01, transfer_source: '0002', transfer_target: '0001' };
  assert.match(transferSummary(row), /80,01.*ЛС 0002 → ЛС 0001.*19,99/);
  assert.doesNotMatch(transferSummary({ ...row, amount: 80.01 }), /осталось/);
});

test('Источник ведёт к платежу по его ID, в том числе после отмены переноса', () => {
  const transfer = { id: 1, payment_id: 73, cancelled_at: '2026-12-31' };
  assert.deepEqual(paymentSource({ ...transfer, registry_id: 5, registry_number: '421841' }), {
    href: '/payment-registries/5?payment_id=73', label: 'Реестр № 421841',
  });
  assert.equal(paymentSource({ ...transfer, statement_id: 9 }).href, '/bank-statements/9?payment_id=73');
  assert.equal(paymentSource(transfer).href, '/payments/incoming?payment_id=73');
});
