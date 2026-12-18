import test from 'node:test';
import assert from 'node:assert/strict';
import { exportWarning } from './transfers.js';

test('предупреждение при переносе и отмене учитывает готовую выгрузку', () => {
  assert.equal(exportWarning({}), '');
  assert.match(exportWarning({ export_id: 1 }), /вручную/);
  assert.match(exportWarning({ export_file_name: '01.txt' }), /01.txt/);
});
