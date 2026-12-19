import test from 'node:test';
import assert from 'node:assert/strict';
import { billingActionDisabled, billingMonth, billingTotals, filterBilling } from './billing.js';

test('Месяц начислений переключается по Москве', () => {
  assert.equal(billingMonth(new Date('2026-12-31T21:00:00Z')), '2027-01');
});

test('В итог входят только готовые начисления, поиск учитывает статус и собственника', () => {
  const rows = ['ready', 'stale', 'error', 'new', 'empty'].map(status => ({
    status, cents: 12345, info: { number: '00090', owners: 'Иванов', kind: 'apartment' },
  }));
  assert.deepEqual(billingTotals(rows), { ready: 1, errors: 4, cents: 12345, partial: 12345 });
  assert.deepEqual(filterBilling(rows, '90', '', 'issues'), rows.slice(1));
  assert.deepEqual(filterBilling(rows, 'иван', 'apartment', 'ready'), [rows[0]]);
});

test('Доступность пересчёта и закрытия зависит от всех счетов периода', () => {
  const ready = { status: 'ready', cents: 100 };
  for (const status of ['error', 'stale', 'new', 'empty']) {
    const totals = billingTotals([ready, { status, cents: 0 }]);
    assert.equal(billingActionDisabled('errors', totals), false);
    assert.equal(billingActionDisabled('close', totals), true);
    assert.equal(billingActionDisabled('all', totals), false);
  }
  assert.equal(billingActionDisabled('errors', billingTotals([ready])), true);
  assert.equal(billingActionDisabled('close', billingTotals([ready])), false);
  assert.equal(billingActionDisabled('close', billingTotals([])), true);
  assert.equal(billingActionDisabled('errors', billingTotals([])), true);
});
