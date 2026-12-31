import { el } from '../lib/dom.js';

// Верхний слой браузера позволяет открыть меню за границей прокручиваемой таблицы.
export function paymentPopover(label, symbol, content, className = '') {
  const panel = el('div', { popover: 'auto', class: 'payment-popover', role: 'group', 'aria-label': label }, content);
  const button = el('button', {
    type: 'button', class: `payment-trigger ${className}`, title: label, 'aria-label': label,
  }, symbol);
  button.popoverTargetElement = panel;

  function position() {
    const rect = button.getBoundingClientRect();
    const left = Math.min(rect.right - panel.offsetWidth, document.documentElement.clientWidth - panel.offsetWidth - 8);
    const top = rect.bottom + panel.offsetHeight + 12 <= window.innerHeight
      ? rect.bottom + 4 : rect.top - panel.offsetHeight - 4;
    panel.style.left = `${Math.max(8, left)}px`;
    panel.style.top = `${Math.max(8, top)}px`;
  }
  button.addEventListener('click', event => {
    event.preventDefault();
    if (panel.matches(':popover-open')) {
      panel.hidePopover();
      return;
    }
    panel.showPopover({ source: button });
    position();
  });
  panel.addEventListener('toggle', () => {
    if (!panel.matches(':popover-open')) return;
    const controller = new AbortController();
    const options = { signal: controller.signal, capture: true };
    window.addEventListener('scroll', position, options);
    window.addEventListener('resize', position, options);
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    panel.addEventListener('beforetoggle', () => {
      observer.disconnect();
      controller.abort();
    }, { once: true });
  });
  panel.addEventListener('click', event => {
    if (event.target.closest('button, a')) panel.hidePopover();
  }, true);
  return el('span', { class: 'payment-control' }, [button, panel]);
}
