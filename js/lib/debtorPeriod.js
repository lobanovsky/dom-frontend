// Если в имени несколько разных месяцев, период выбирает администратор.
export function debtorPeriod(filename = '') {
  const months = new Set(filename.match(/(?<!\d)20\d{2}-(?:0[1-9]|1[0-2])(?!\d)/g));
  return months.size === 1 ? [...months][0] : '';
}
