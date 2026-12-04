import { client } from '../../api/client.js';
import { el } from '../../lib/dom.js';
import { formatPhone } from '../../lib/format.js';
import { openModal } from '../../ui/modal.js';

const format = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC',
});

function passageText(passage) {
  // ELDES хранит местное московское время без часового пояса.
  const day = new Date(passage.dateTime + 'Z');
  const label = Number.isNaN(day.getTime()) ? passage.dateTime : format.format(day);
  return `${label} (${passage.device})`;
}

export function openPassageHistory(phone, premises) {
  const controller = new AbortController();
  const result = el('div', {});
  openModal({
    title: 'История проездов',
    content: el('div', {}, [el('p', {}, `${premises} · ${formatPhone(phone)}`), result]),
    onClose: () => controller.abort(),
  });
  load();

  async function load() {
    result.replaceChildren(el('p', { role: 'status' }, 'Загрузка…'));
    try {
      const { recent, first, total } = await client.get('/api/v1/gate-access/passage-overview', {
        query: { phone }, signal: controller.signal, quiet: true,
      });
      if (!recent.length) {
        result.replaceChildren(el('p', {}, 'В журнале ELDES нет открытий по этому номеру.'));
        return;
      }
      result.replaceChildren(
        el('ul', {}, recent.map((passage) => el('li', {}, passageText(passage)))),
        el('p', {}, ['Первое записанное открытие: ', first ? passageText(first) : '—']),
        el('p', {}, ['Всего открытий: ', el('strong', {}, total.toLocaleString('ru-RU'))]),
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      result.replaceChildren(
        el('p', { role: 'alert' }, 'Не удалось загрузить журнал ELDES.'),
        el('button', { type: 'button', class: 'btn', onclick: load }, 'Повторить'),
      );
    }
  }
}
