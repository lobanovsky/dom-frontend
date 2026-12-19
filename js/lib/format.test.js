import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatAmount, formatPhone, formatDateTime, formatDate, formatPeriod, formatShare, formatArea, personName, isActiveOn, todayIso, registryLabel } from './format.js';

test('formatDate', () => {
  assert.equal(formatDate('2020-03-05'), '05.03.2020');
  assert.equal(formatDate(''), '');
  assert.equal(formatDate(null), '');
});

test('todayIso uses local date with zero padding', () => {
  assert.equal(todayIso(new Date(2024, 0, 7)), '2024-01-07');
});

test('formatPeriod', () => {
  assert.equal(formatPeriod('2020-01-01', null), 'с 01.01.2020');
  assert.equal(formatPeriod('2020-01-01', '2021-12-31'), '01.01.2020 — 31.12.2021');
  assert.equal(formatPeriod(null, null), '');
});

test('formatShare', () => {
  assert.equal(formatShare(1, 2), '1/2');
  assert.equal(formatShare(1, 1), 'целиком');
  assert.equal(formatShare(0, 0), '');
});

test('formatArea', () => {
  assert.match(formatArea(54.3), /^54,3\s?м²$/);
  assert.equal(formatArea(null), '');
});

test('personName skips empty parts', () => {
  assert.equal(personName({ last_name: 'Иванов', first_name: 'Иван', middle_name: null }), 'Иванов Иван');
  assert.equal(personName(null), '');
});

test('isActiveOn', () => {
  assert.equal(isActiveOn('2020-01-01', null, '2024-05-01'), true);
  assert.equal(isActiveOn('2020-01-01', '2021-12-31', '2024-05-01'), false);
  assert.equal(isActiveOn('2025-01-01', null, '2024-05-01'), false);
  assert.equal(isActiveOn('2020-01-01', '2024-05-01', '2024-05-01'), true);
});

test('formatMoney and formatTime', async () => {
  const { formatMoney, formatTime } = await import('./format.js');
  assert.equal(formatMoney(8575.3).replace(/\s/g, ' '), '8 575,30 ₽');
  assert.equal(formatMoney(0).replace(/\s/g, ' '), '0,00 ₽');
  assert.equal(formatMoney(null), '');
  assert.equal(formatTime('09:32:33'), '09:32');
  assert.equal(formatTime(null), '');
});

test('monthLabel', async () => {
  const { monthLabel } = await import('./format.js');
  assert.equal(monthLabel('2026-10-05'), 'Октябрь 2026');
  assert.equal(monthLabel('2025-01-31'), 'Январь 2025');
  assert.equal(monthLabel('2025-12-01T10:00:00Z'), 'Декабрь 2025');
  assert.equal(monthLabel(null), '');
  assert.equal(monthLabel('2025-13-01'), '');
});

test('seasonOf', async () => {
  const { seasonOf } = await import('./format.js');
  const byMonth = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
  byMonth.forEach((season, i) => assert.equal(seasonOf(`2026-${String(i + 1).padStart(2, '0')}-15`), season));
  assert.equal(seasonOf(null), '');
  assert.equal(seasonOf('2026-13-01'), '');
});

test('registryLabel prefers the file name', () => {
  assert.equal(registryLabel({ registry_file_name: '081026_VTB_231068_001.txt', registry_number: '12' }), 'Реестр 081026_VTB_231068_001.txt');
  assert.equal(registryLabel({ registry_number: '12' }), 'Реестр 12');
  assert.equal(registryLabel({}), 'Реестр');
});

test('formatDateTime', () => {
  const local = new Date(2026, 9, 5, 9, 7).toISOString();
  assert.equal(formatDateTime(local), '05.10.2026 09:07');
  assert.equal(formatDateTime(null), '');
  assert.equal(formatDateTime('не дата'), '');
});

test('formatPhone: российские номера в одном виде, остальное как введено', () => {
  for (const raw of ['+79636110726', '89636110726', '9636110726', '7 963 611-07-26', '+7 (963) 611-07-26', '8 (963) 611 07 26']) {
    assert.equal(formatPhone(raw), '+7 (963) 611-07-26', raw);
  }
  assert.equal(formatPhone('79636110726'), '+7 (963) 611-07-26');
  assert.equal(formatPhone('14155552671'), '+14155552671');
  assert.equal(formatPhone('+1 415 555 2671'), '+1 415 555 2671');
  assert.equal(formatPhone('+442071838750'), '+442071838750');
  assert.equal(formatPhone('+7 (495) 123-45-67 доб. 12'), '+7 (495) 123-45-67 доб. 12');
  assert.equal(formatPhone('12345'), '12345');
  assert.equal(formatPhone(''), '');
  assert.equal(formatPhone(null), '');
});

test('сумма платежа без знака рубля', () => {
  assert.equal(formatAmount(23630.14).replace(/\s/g, ' '), '23 630,14');
  assert.equal(formatAmount(0), '0,00');
  assert.equal(formatAmount(null), '');
});
