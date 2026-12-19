export const billingActions = {
  all: 'Расчёт периода', errors: 'Пересчёт проблемных счетов', single: 'Пересчёт ЛС',
  close: 'Закрытие месяца', reopen: 'Повторное открытие',
};

export const billingStatuses = {
  ready: 'Рассчитан', error: 'Ошибка', empty: 'Нет услуг', stale: 'Устарел', new: 'Нет расчёта',
};

export function billingMonth(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit' }).format(now);
}

export function billingTotals(rows) {
  return rows.reduce((sum, row) => {
    if (row.status === 'ready') {
      sum.cents += row.cents;
      sum.ready++;
    } else {
      sum.errors++;
      if (row.status === 'error') sum.partial += row.cents;
    }
    return sum;
  }, { ready: 0, errors: 0, cents: 0, partial: 0 });
}

export function filterBilling(rows, text, kind, status) {
  const q = text.toLowerCase().trim();
  return rows.filter(r => (!kind || r.info.kind === kind)
    && (!status || (status === 'issues' ? r.status !== 'ready' : r.status === status))
    && [r.info.number, r.info.premises, r.info.owners, r.info.holders].join(' ').toLowerCase().includes(q));
}

export function billingActionDisabled(action, totals) {
  if (action === 'errors') return totals.errors === 0;
  if (action === 'close') return totals.errors > 0 || totals.ready === 0;
  return false;
}
