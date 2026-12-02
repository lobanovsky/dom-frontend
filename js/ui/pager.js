import { el } from '../lib/dom.js';
import { PAGE_SIZES } from '../lib/pageSize.js';

export function createPager({ pageSize, onPrevious, onNext, onSizeChange }) {
  const previous = el('button', { type: 'button', class: 'btn btn-ghost', disabled: true, onclick: onPrevious }, '← Назад');
  const next = el('button', { type: 'button', class: 'btn btn-ghost', disabled: true, onclick: onNext }, 'Вперёд →');
  const info = el('span', { class: 'pager-info' });
  const size = el('select', { 'aria-label': 'Строк на странице' }, PAGE_SIZES.map((n) => el('option', { value: n }, String(n))));
  size.value = String(pageSize);
  size.addEventListener('change', () => onSizeChange(Number(size.value)));
  const element = el('div', { class: 'pager', hidden: true }, [previous, info, next, el('label', { class: 'pager-size' }, ['На странице: ', size])]);
  return {
    element,
    update({ offset, count, limit, hasMore }) {
      previous.disabled = offset === 0;
      next.disabled = !hasMore;
      element.hidden = offset === 0 && !hasMore && limit === PAGE_SIZES[0];
      info.textContent = count ? `${offset + 1}–${offset + count}` : '0';
    },
    setLoading() { previous.disabled = true; next.disabled = true; },
  };
}
