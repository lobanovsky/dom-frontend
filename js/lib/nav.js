// Пункты бокового меню и разбор активного пункта/группы. Без DOM, покрыто тестами.

// Пункт: {href, label, icon, adminOnly?}; группа: {group, icon, items: [пункт]}. Группы сворачиваются.
export const NAV = [
  { href: '/', label: 'Обзор', icon: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>' },
  { href: '/buildings', label: 'Дома', icon: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M10 21v-4h4v4"/>' },
  { href: '/persons', label: 'Физлица', icon: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>' },
  { href: '/legal-entities', label: 'Юрлица', icon: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>' },
  { group: 'Двор и паркинг', gateOnly: true, icon: '<path d="M3 21V5h18v16M7 21V9h10v12M12 9v12"/>', items: [
    { href:'/gate-access', label:'Заявки', icon:'<path d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5"/>' },
    { href:'/gate-access/view', adminOnly:true, label:'Доступы', icon:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M10 7v6M7 10h6"/>' },
    { href:'/gate-access/service', adminOnly:true, label:'Служебные доступы', icon:'<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="9"/>' },
    { href: '/gate-access/vehicles', adminOnly: true, label: 'Автомобили', icon: '<path d="M5 17v2m14-2v2M3 17v-5l2-5h14l2 5v5H3zm0-5h18M7 15h1m8 0h1"/>' },
    { href: '/gate-access/passage-log', adminOnly: true, label: 'Журнал въездов и выездов', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
  ] },
  { href: '/meters', label: 'Счётчики', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 12l4-4M7 12h1M12 7v1M17 12h-1"/>' },
  { href: '/resident-mailings', adminOnly: true, label: 'Рассылки', icon: '<path d="M2 5h20v14H2zM2 5l10 8L22 5"/>' },
  { href: '/resident-announcements', adminOnly: true, label: 'Объявления жителей', icon: '<path d="M3 4h18v16H3zM7 9h10M7 14h6"/>' },
  { href: '/resident-requests', adminOnly: true, label: 'Заявки от жителей', icon: '<path d="M4 4h16v13H9l-5 4zM8 8h8M8 12h8"/>' },
  {
    group: 'Финансы',
    icon: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.2c-.4-.8-1.300-1.200-2.500-1.200-1.500 0-2.500.8-2.500 1.900 0 2.600 5.200 1.300 5.200 4 0 1.100-1.100 1.900-2.700 1.900-1.300 0-2.300-.5-2.700-1.400M12 6v1.500M12 16.500V18"/>',
    items: [
      { href: '/payments/incoming', label: 'Входящие', icon: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>' },
      { href: '/payments/outgoing', label: 'Исходящие', icon: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>' },
      { href: '/payment-registries', label: 'Реестры', icon: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6"/>' },
      { href: '/payment-exports', label: 'Выгрузки', icon: '<path d="M12 15V3M7 8l5-5 5 5M4 21h16"/>' },
      { href: '/billing', label: 'Начисления', icon: '<path d="M4 3h16v18H4zM8 7h8M8 12h2m4 0h2M8 16h2m4 0h2"/>' },
      { href: '/accrual-report', label: 'Начисления по услугам', icon: '<path d="M4 20h16M6 17v-5m6 5V8m6 9V4"/>' },
      { href: '/debtors', label: 'Должники', icon: '<path d="M4 19V5m0 14h16M8 15l3-4 3 2 5-7"/><circle cx="19" cy="6" r="1"/>' },
      { href: '/adjustment-registries', label: 'Корректировки', icon: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9 14h6"/>' },
      { href: '/bank-statements', label: 'Выписки', icon: '<path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8M9 9h3"/>' },
      { href: '/sber-api', label: 'Банк (Сбер)', icon: '<path d="M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 21h18"/>' },
      { href: '/mail', label: 'Почта', icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>' },
      { href: '/counterparties', label: 'Контрагенты', icon: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1M16 14h1a4 4 0 0 1 4 4v1"/>' },
      { href: '/payment-transfers', adminOnly: true, label: 'Переносы платежей', icon: '<path d="M3 7h18l-5-5M21 17H3l5 5"/>' },
      { href: '/payment-rules', adminOnly: true, label: 'Правила', icon: '<path d="M4 6h16M7 12h10M10 18h4"/>' },
    ],
  },
  {
    group: 'РСО',
    icon: '<path d="M4 20h16M6 20V8l6-4 6 4v12M9 11h6M9 15h6"/>',
    items: [
      { href: '/water', label: 'Вода и водоотведение', icon: '<path d="M12 3S5 10 5 15a7 7 0 0 0 14 0c0-5-7-12-7-12z"/>' },
      { href: '/electricity', label: 'Электроэнергия', icon: '<path d="M13 2L4 13h7l-1 9 10-12h-7z"/>' },
    ],
  },
  {
    group: 'Справочники',
    icon: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19a2 2 0 0 1 2-2h13M9 7h6"/>',
    items: [
      { href: '/organizations', label: 'Организации', icon: '<path d="M3 21h18M6 21V10M10 21V10M14 21V10M18 21V10M12 3l9 5H3z"/>' },
      { href: '/bank-accounts', label: 'Банковские счета', icon: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>' },
      { href: '/services', label: 'Услуги', icon: '<path d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>' },
      { href: '/tariffs', label: 'Тарифы', icon: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>' },
      { href: '/premises-kinds', label: 'Виды помещений', icon: '<path d="M3 21V9l9-6 9 6v12M9 21v-6h6v6"/>' },
      { href: '/kinships', label: 'Родство', icon: '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/>' },
      { href: '/payment-categories', label: 'Категории платежей', icon: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01"/>' },
      { href: '/users', adminOnly: true, label: 'Пользователи', icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>' },
    ],
  },
];

// Пути, доступные только администратору (страница в меню скрыта, а прямой заход закрывает app.js).
export const ADMIN_ONLY_PATHS = NAV.flatMap((n) => (n.group ? n.items : [n])).filter((n) => n.adminOnly).map((n) => n.href);

// Меню для роли: пункты «только админу» скрыты, пустые группы убираются.
export const GUARD_PATHS = new Set(['/gate-access', '/gate-access/view', '/gate-access/service', '/gate-access/vehicles', '/gate-access/passage-log', '/resident-requests']);

export function navFor(role) {
  const visible = (item) => role === 'guard' ? GUARD_PATHS.has(item.href) : !item.adminOnly || role === 'admin';
  return NAV.map((n) => {
    if (role === 'admin' && n.href === '/persons') return { ...n, label: 'Физлица и ЛК' };
    return n.group ? { ...n, items: n.items.filter(visible) } : n;
  }).filter((n) => (n.group ? n.items.length > 0 && (!n.gateOnly || role === 'admin' || role === 'guard') : visible(n)));
}

// Пункт активен для адреса path. Карточка помещения — часть раздела «Дома».
export function isActive(href, path) {
  const section = path.startsWith('/premises/') ? '/buildings' : path;
  if (href === '/gate-access') return section === href;
  return href === '/' ? section === '/' : section === href || section.startsWith(`${href}/`);
}

export const groupIsActive = (group, path) => group.items.some((item) => isActive(item.href, path));

const STORAGE_KEY = 'dom.nav.open-groups';

// Раскрытые пользователем группы запоминаются; хранилище может быть недоступно (приватный режим) — тогда всё сворачивается.
export function loadOpenGroups(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export function saveOpenGroups(open, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify([...open]));
  } catch {
    // не страшно: состояние просто не запомнится
  }
}
