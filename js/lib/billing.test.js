import test from 'node:test';
import assert from 'node:assert/strict';
import { billingMonth, billingTotals, filterBilling } from './billing.js';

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
