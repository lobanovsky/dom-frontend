import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAV, navFor, ADMIN_ONLY_PATHS, isActive, groupIsActive, loadOpenGroups, saveOpenGroups } from './nav.js';

const finance = NAV.find((n) => n.group === 'Финансы');
const rso = NAV.find((n) => n.group === 'РСО');

test('finance group holds the requested items', () => {
  assert.deepEqual(
    finance.items.map((i) => i.label),
    ['Входящие', 'Исходящие', 'Реестры', 'Выгрузки', 'Начисления', 'Начисления по услугам', 'Должники', 'Корректировки', 'Выписки', 'Банк (Сбер)', 'Почта', 'Контрагенты', 'Переносы платежей', 'Правила'],
  );
});

test('resource supplier reports are grouped under РСО', () => {
  assert.deepEqual(rso.items.map((item) => item.label), ['Вода и водоотведение', 'Электроэнергия']);
});

test('every route appears in the menu exactly once', () => {
  const hrefs = NAV.flatMap((n) => (n.group ? n.items : [n])).map((n) => n.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  for (const href of ['/payments/incoming', '/payments/outgoing', '/payment-registries', '/bank-statements', '/sber-api', '/mail', '/counterparties', '/payment-rules', '/bank-accounts', '/payment-categories', '/organizations', '/buildings', '/persons', '/legal-entities', '/meters', '/services', '/electricity', '/water', '/debtors']) {
    assert.ok(hrefs.includes(href), href);
  }
});

test('active item and group by path', () => {
  assert.equal(isActive('/', '/'), true);
  assert.equal(isActive('/', '/persons'), false);
  assert.equal(isActive('/payment-registries', '/payment-registries/7'), true);
  assert.equal(isActive('/payment-registries', '/payment-rules'), false);
  assert.equal(isActive('/gate-access', '/gate-access/view'), false);
  assert.equal(isActive('/gate-access/view', '/gate-access/view'), true);
  assert.equal(isActive('/buildings', '/premises/5'), true);
  assert.equal(groupIsActive(finance, '/bank-statements/3'), true);
  assert.equal(groupIsActive(finance, '/bank-accounts'), false);
});

test('open groups are persisted and survive broken storage', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.deepEqual([...loadOpenGroups(storage)], []);
  saveOpenGroups(new Set(['Финансы']), storage);
  assert.deepEqual([...loadOpenGroups(storage)], ['Финансы']);
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.deepEqual([...loadOpenGroups(broken)], []);
  assert.doesNotThrow(() => saveOpenGroups(new Set(['x']), broken));
  assert.deepEqual([...loadOpenGroups({ getItem: () => 'not json' })], []);
});

test('viewer menu hides admin-only pages, admin sees all', () => {
  const labels = (role) => navFor(role).flatMap((n) => (n.group ? n.items : [n])).map((n) => n.label);
  assert.ok(labels('admin').includes('Правила') && labels('admin').includes('Пользователи'));
  assert.ok(!labels('viewer').includes('Правила') && !labels('viewer').includes('Пользователи'));
  assert.ok(labels('viewer').includes('Входящие') && labels('viewer').includes('Организации'));
  for (const label of ['Должники', 'Вода и водоотведение', 'Электроэнергия']) {
    assert.ok(labels('viewer').includes(label), label);
  }
  assert.deepEqual(ADMIN_ONLY_PATHS.sort(), ['/gate-access/passage-log', '/gate-access/service', '/gate-access/vehicles', '/gate-access/view', '/payment-rules', '/payment-transfers', '/resident-announcements', '/resident-mailings', '/resident-requests', '/users']);
});


test('охрана видит только въезд, просмотр не видит персональные заявки', () => {
 const labels = (role) => navFor(role).flatMap((n) => (n.group ? n.items : [n]));
 assert.deepEqual(labels('guard').map((n) => n.href), ['/gate-access', '/gate-access/view', '/gate-access/service', '/gate-access/vehicles', '/gate-access/passage-log', '/resident-requests']);
 assert.ok(!labels('viewer').some((n) => n.href === '/gate-access'));
 assert.ok(labels('admin').some((n) => n.href === '/gate-access'));
 assert.ok(labels('admin').some((n) => n.href === '/gate-access/view'));
});

test('только у администратора в названии раздела физлиц указан ЛК', () => {
  const title = (role) => navFor(role).find((item) => item.href === '/persons')?.label;
  assert.equal(title('admin'), 'Физлица и ЛК');
  assert.equal(title('viewer'), 'Физлица');
  assert.equal(title('guard'), undefined);
});

test('журнал переносов доступен только администратору', () => {
  for (const role of ['admin', 'viewer', 'guard']) {
    const links = navFor(role).flatMap(item => item.items || [item]);
    assert.equal(links.some(link => link.href === '/payment-transfers'), role === 'admin');
  }
});

test('Модерация объявлений доступна только администратору', () => {
  assert.ok(ADMIN_ONLY_PATHS.includes('/resident-announcements'));
});
