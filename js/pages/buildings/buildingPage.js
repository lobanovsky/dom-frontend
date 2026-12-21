import { openPaperReceipts } from './paperReceipts.js';
import { openResidentWindow } from '../../ui/residentWindow.js';
import { el } from '../../lib/dom.js';
import { createCrudList } from '../../ui/crudList.js';
import { openEntityForm } from '../../ui/entityForm.js';
import { openImportDialog } from '../../ui/importDialog.js';
import { confirmDialog } from '../../ui/confirmDialog.js';
import { toast } from '../../ui/toast.js';
import { goTo } from '../../state/nav.js';
import { buildingsApi, organizationsApi, premisesApi } from '../../api/resources.js';
import { buildingFields, premisesFields } from '../fields.js';
import { buildingKinds, premisesKinds, premisesKindOptions, label, options } from '../../lib/labels.js';
import { formatArea } from '../../lib/format.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { canWrite } from '../../lib/permissions.js';
import { saveFile } from '../../ui/saveFile.js';
import { notFoundView, definitionList, deletedBanner } from '../common.js';
import { buildingLabel, premisesAreaRows } from '../../lib/buildings.js';

export async function buildingPage(container, { id }) {
  container.replaceChildren(el('div', { class: 'table-status' }, 'Загрузка…'));
  let building;
  let organizations;
  try {
    [building, { items: organizations }] = await Promise.all([buildingsApi.get(id), organizationsApi.list({ limit: 200 })]);
  } catch (err) {
    container.replaceChildren(notFoundView(describeApiError(err).message, '/buildings', 'К списку домов'));
    return;
  }

  const info = el('div', { class: 'card' });
  const title = el('h1', {});

  function renderInfo() {
    title.textContent = buildingLabel(building);
    const org = organizations.find((o) => o.id === building.organization_id);
    info.replaceChildren(definitionList([
      ['Адрес', building.address],
      ['Тип', label(buildingKinds, building.kind)],
      ['Организация', org ? org.name : ''],
      ['Кадастровый номер', building.cadastral_number],
      ['Год постройки', building.year_built],
      ['Этажей', building.floors],
      ['Подъездов', building.entrances],
      ['Общая площадь', formatArea(building.total_area)],
      ...premisesAreaRows(building.premises_areas),
    ]));
  }

  if (building.deleted_at) {
    renderInfo();
    container.replaceChildren(el('div', { class: 'page' }, [
      el('nav', { class: 'breadcrumbs' }, [el('a', { href: '/buildings' }, 'Дома'), ' / ']),
      el('div', { class: 'section-header' }, title),
      deletedBanner({
        deletedAt: building.deleted_at,
        onRestore: async () => {
          try {
            await buildingsApi.restore(building.id);
            toast.success('Восстановлено');
            buildingPage(container, { id });
          } catch (err) {
            if (err.status !== 0 && err.status < 500) toast.error(describeApiError(err).message);
          }
        },
      }),
      info,
    ]));
    return;
  }

  function edit() {
    openEntityForm({
      title: 'Дом: редактирование',
      fields: buildingFields(organizations),
      entity: building,
      save: (body) => buildingsApi.update(building.id, body),
      onSaved: (saved) => { building = { ...building, ...saved }; renderInfo(); },
    });
  }

  // Реестр собственников на сегодня; доступен и для просмотра.
  async function downloadRegistry() {
    try {
      saveFile(await buildingsApi.ownersRegistryPdf(building.id));
    } catch (err) {
      if (err.status !== 0 && err.status < 500) toast.error(describeApiError(err).message);
    }
  }

  function importData() {
    // Страница перерисовывается сразу после загрузки; окно с итогом остаётся поверх.
    openImportDialog({ buildingId: building.id, onImported: () => buildingPage(container, { id }) });
  }

  async function remove() {
    const ok = await confirmDialog({ title: 'Удаление', message: `Удалить дом «${buildingLabel(building)}»? Удалить можно только дом без помещений. Дом попадёт в «Удалённые», его можно будет восстановить.`, confirmLabel: 'Удалить', danger: true });
    if (!ok) return;
    try {
      await buildingsApi.remove(building.id);
      toast.success('Дом удалён. Восстановить можно в списке домов («Удалённые»)');
      goTo('/buildings');
    } catch (err) {
      if (err.status !== 0 && err.status < 500) toast.error(describeApiError(err, { action: 'delete' }).message);
    }
  }

  let areaRequest = 0;
  const premises = createCrudList({
    entityTitle: 'Помещение',
    addLabel: 'Добавить помещение',
    api: premisesApi,
    async onChanged() {
      const current = ++areaRequest;
      try {
        const updated = await buildingsApi.get(id);
        if (current !== areaRequest) return;
        building.premises_areas = updated.premises_areas;
        renderInfo();
      } catch (err) {
        if (current !== areaRequest) return;
        delete building.premises_areas;
        renderInfo();
        toast.error('Не удалось обновить площади помещений. ' + describeApiError(err).message);
      }
    },
    fields: premisesFields,
    fixedQuery: { building_id: building.id },
    fixed: { building_id: building.id },
    filters: [
      { name: 'kind', label: 'Вид помещения', type: 'radio', options: premisesKindOptions() },
      { name: 'q', label: 'Поиск', type: 'search', placeholder: 'Номер или ФИО собственника' },
    ],
    columns: [
      { key: 'number', label: 'Номер', primary: true, render: (r) => el('a', { href: `/premises/${r.id}` }, `${label(premisesKinds, r.kind)} № ${r.number}`) },
      { key: 'entrance', label: 'Подъезд' },
      { key: 'floor', label: 'Этаж' },
      { key: 'total_area', label: 'Площадь', render: (r) => formatArea(r.total_area) },
      { key: 'rooms', label: 'Комнат' },
      { key: 'owner_names', label: 'Собственник', render: (r) => (r.owner_names || []).join(', ') },
    ],
    emptyMessage: 'Помещений пока нет',
    deleteMessage: (r) => `Удалить помещение № ${r.number}? Удалить можно только помещение без собственников, жителей и счетов.`,
  });

  renderInfo();
  container.replaceChildren(el('div', { class: 'page' }, [
    el('nav', { class: 'breadcrumbs' }, [el('a', { href: '/buildings' }, 'Дома'), ' / ']),
    el('div', { class: 'section-header' }, [
      title,
      el('div', { class: 'header-actions building-actions' }, [
        el('button', { type: 'button', class: 'btn', onclick: downloadRegistry }, 'Реестр собственников (PDF)'),
        ...(canWrite() ? [
          el('button', { type: 'button', class: 'btn', onclick: () => openPaperReceipts(building) }, 'Создание квитанций для печати'),
          el('button', { type: 'button', class: 'btn', onclick: importData }, 'Импорт из Excel'),
          el('button', { type: 'button', class: 'btn', onclick: () => openResidentWindow(building) }, 'Приём показаний ЛК'),
          el('button', { type: 'button', class: 'btn', onclick: edit }, 'Изменить'),
          el('button', { type: 'button', class: 'btn btn-ghost btn-danger-text', onclick: remove }, 'Удалить'),
        ] : []),
      ]),
    ]),
    info,
    el('h2', { class: 'section-title' }, 'Помещения'),
    premises.element,
  ]));
}
