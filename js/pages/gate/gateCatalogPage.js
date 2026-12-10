import { isAdmin } from '../../lib/permissions.js';
import { client } from '../../api/client.js';
import { el } from '../../lib/dom.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { loadPageSize, savePageSize } from '../../lib/pageSize.js';
import { createPager } from '../../ui/pager.js';
import { openModal } from '../../ui/modal.js';
import { confirmDialog } from '../../ui/confirmDialog.js';
import { toast } from '../../ui/toast.js';
import { renderTable } from '../../ui/table.js';
import { catalogPath, vehicleKindLabels, vehicleKindSelect } from './catalogVehiclePicker.js';

export function gateCatalogPage(container) {
  const editable = isAdmin();
  let offset = 0;
  let pageSize = loadPageSize();
  let sequence = 0;
  const search = el('input', { type: 'search', placeholder: 'Госномер или марка', 'aria-label': 'Поиск по госномеру или марке' });
  const review = el('input', { type: 'checkbox', onchange: refresh });
  const host = el('div', {});
  const pager = createPager({
    pageSize,
    onPrevious: () => { offset = Math.max(0, offset - pageSize); load(); },
    onNext: () => { offset += pageSize; load(); },
    onSizeChange: (size) => { pageSize = size; savePageSize(size); refresh(); },
  });
  const filters = el('form', { class: 'table-toolbar', onsubmit: (event) => { event.preventDefault(); refresh(); } }, [
    el('div', { class: 'field field--search' }, search),
    el('button', { type: 'submit', class: 'btn' }, 'Найти'),
    editable ? el('label', {}, [review, ' Требуют проверки']) : null,
  ]);
  container.replaceChildren(el('div', { class: 'page' }, [el('h1', {}, 'Автомобили'), filters, host, pager.element]));
  load();

  function refresh() { offset = 0; load(); }

  async function load() {
    const current = ++sequence;
    pager.setLoading();
    host.replaceChildren(el('p', { role: 'status' }, 'Загрузка…'));
    try {
      const { items } = await client.get(catalogPath, { query: { q: search.value.trim(), review: review.checked, limit: pageSize + 1, offset } });
      if (current !== sequence) return;
      if (!items.length && offset > 0) { offset = Math.max(0, offset - pageSize); return load(); }
      const rows = items.slice(0, pageSize);
      host.replaceChildren(renderTable({ rows, emptyMessage: 'Автомобили не найдены', columns: [
        { key: 'plate_number', label: 'Госномер', primary: true, render: (row) => row.plate_number || 'Без номера' },
        { key: 'brand', label: 'Марка', render: (row) => row.brand || '—' },
        { key: 'kind', label: 'Тип', render: (row) => vehicleKindLabels[row.kind] || vehicleKindLabels.car },
        ...(editable ? [{ key: 'needs_review', label: 'Проверка', render: (row) => row.needs_review ? el('span', { class: 'badge badge-warning' }, 'Марка требует проверки') : '—' }] : []),
      ], rowActions: editable ? (row) => [
        el('button', { type: 'button', class: 'btn btn-sm', onclick: () => edit(row) }, 'Изменить'),
        el('button', { type: 'button', class: 'btn btn-sm btn-danger', onclick: () => remove(row) }, 'Удалить'),
      ] : null }));
      pager.update({ offset, count: rows.length, limit: pageSize, hasMore: items.length > pageSize });
    } catch (error) {
      if (current === sequence) host.replaceChildren(el('p', { role: 'alert' }, describeApiError(error).message));
    }
  }

  function edit(row) {
    const plate = el('input', { value: row.plate_number, required: true, maxlength: 24 });
    const brand = el('input', { value: row.brand, maxlength: 80, required: row.needs_review });
    const kind = vehicleKindSelect(row.kind || 'car');
    const error = el('p', { class: 'form-error', role: 'alert' });
    const save = el('button', { type: 'submit', class: 'btn btn-primary' }, 'Сохранить');
    const form = el('form', { class: 'form', onsubmit: async (event) => {
      event.preventDefault();
      save.disabled = true;
      try {
        await client.put(`${catalogPath}/${row.id}`, { plate_number: plate.value.trim(), brand: brand.value.trim(), kind: kind.value });
        modal.close();
        load();
      } catch (e) { error.textContent = describeApiError(e).message; }
      finally { save.disabled = false; }
    } }, [
      el('p', {}, 'Номер и марка обновятся во всех связанных доступах.'),
      el('label', { class: 'field' }, ['Госномер', plate]),
      el('label', { class: 'field' }, ['Марка', brand]),
      el('label', { class: 'field' }, ['Тип транспорта', kind]),
      row.needs_review ? el('div', { class: 'row-actions' }, row.brand_candidates.map((candidate) =>
        el('button', { type: 'button', class: 'btn btn-sm', onclick: () => { brand.value = candidate; } }, candidate))) : null,
      error, save,
    ]);
    const modal = openModal({ title: 'Автомобиль', content: form });
  }

  async function remove(row) {
    const name = [row.plate_number, row.brand].filter(Boolean).join(' · ') || 'автомобиль без номера';
    const confirmed = await confirmDialog({
      title: 'Удалить автомобиль из каталога',
      message: `Удалить «${name}»? Автомобиль можно удалить, только если он не используется в списках собственников и служебных доступах.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await client.delete(`${catalogPath}/${row.id}`);
      toast.success('Автомобиль удалён из каталога.');
      await load();
    } catch (error) {
      toast.error(describeApiError(error).message);
    }
  }
}
