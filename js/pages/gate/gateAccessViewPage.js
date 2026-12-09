import { isAdmin } from '../../lib/permissions.js';
import { client } from '../../api/client.js';
import { openPassageHistory } from './passageHistory.js';
import { catalogVehiclePicker } from './catalogVehiclePicker.js';
import { buildingsApi, gateApi, personsApi, premisesApi } from '../../api/resources.js';
import { el } from '../../lib/dom.js';
import { copyPhoneCell } from '../../ui/copyPhone.js';
import { formatPhone, isActiveOn, personName, todayIso } from '../../lib/format.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { renderTable } from '../../ui/table.js';
import { saveFile } from '../../ui/saveFile.js';
import { bindGatePhoneInput, formatGatePhoneInput, gateVehicles, gateVehicleLabel, gateZoneLabel, groupGateRequests, GATE_RELATIONS, gatePremisesTone, gateOwnersFirst, copyGateAccessToParking } from '../../lib/gate.js';
import { openModal } from '../../ui/modal.js';
import { confirmDialog } from '../../ui/confirmDialog.js';
import { toast } from '../../ui/toast.js';
import { radioFilter } from '../../ui/radioFilter.js';
import { openPersonCard } from '../../ui/personCard.js';

const kinds = [['apartment','Квартира'],['commercial','Коммерческое помещение'],['parking_space','Машиноместо']];
const selectorKinds = [['','Все'], ...kinds];
const csvCell = (v) => `"${String(v ?? '').replaceAll('"','""')}"`;
const objectType = (kind) => kind === 'parking_space' ? 'Машиноместо' : kind === 'commercial' ? 'Коммерческое помещение' : 'Квартира';
const numberCompare = (a,b) => String(a.number).localeCompare(String(b.number), 'ru', {numeric:true,sensitivity:'base'});
const parkingLevel = (floor) => Number(floor)<0 ? Number(floor) : -Number(floor);

function personLookup(onSelect) {
  const input=el('input',{type:'search',autocomplete:'name',placeholder:'ФИО или телефон','aria-label':'Найти физлицо'});
  const results=el('div',{class:'picker-results','aria-live':'polite'});
  let timer=null;
  let requestSeq=0;
  input.addEventListener('keydown',(event)=>{if(event.key==='Enter')event.preventDefault();});
  input.addEventListener('input',()=>{
    clearTimeout(timer);
    const query=input.value.trim();
    const seq=++requestSeq;
    if(query.length<2){results.replaceChildren();return;}
    results.replaceChildren(el('div',{class:'picker-empty'},'Ищем физлиц…'));
    timer=setTimeout(async()=>{
      try{
        const {items=[]}=await personsApi.list({q:query,limit:10});
        if(seq!==requestSeq)return;
        results.replaceChildren(...(items.length?items.map((person)=>{
          const phone=person.phones?.[0]||'';
          return el('button',{type:'button',class:'picker-option',onclick:()=>{
            onSelect(person);
            results.replaceChildren(el('div',{class:'picker-empty'},`Выбрано: ${personName(person)}${phone?` · ${formatPhone(phone)}`:''}`));
          }},[el('span',{},personName(person)),el('span',{class:'picker-hint'},phone?formatPhone(phone):'Телефон не указан')]);
        }):[el('div',{class:'picker-empty'},'Физлица не найдены') ]));
      }catch{
        if(seq===requestSeq)results.replaceChildren(el('div',{class:'picker-empty'},'Не удалось выполнить поиск'));
      }
    },250);
  });
  return el('label',{class:'field'},['Найти физлицо (необязательно)',input,el('span',{class:'field-help'},'Выберите человека из базы, чтобы подставить ФИО.'),results]);
}

export async function gateAccessViewPage(container) {
  const editable = isAdmin();
  let buildings = [];
  let premises = [];
  let activeByPremises = new Map();
  const ownersByPremises = new Map();
  const today = todayIso();
  let selected = null;
  let showRejected = false;
  let premisesKind = '';
  const typeSelector = radioFilter({
    label: 'Вид помещения',
    options: selectorKinds.map(([value, label]) => ({ value, label })),
    value: premisesKind,
    onChange: (value) => {
      premisesKind = value;
      loadPremises();
    },
  });
  const building = el('select', { 'aria-label':'Дом' }, [el('option',{value:''},'Загрузка домов…')]);
  const grid = el('div',{class:'gate-access-grid',role:'list','aria-label':'Объекты по этажам'});
  const detail = el('section',{class:'gate-access-detail','aria-live':'polite'},el('p',{class:'muted'},'Выберите помещение на схеме'));
  const download = el('button',{class:'btn',type:'button',onclick:exportAll},'Скачать список доступов (CSV)');
  const lookupPhone = el('input',{type:'tel',inputmode:'numeric',autocomplete:'tel',maxlength:16,placeholder:'+7 900 000 00 00','aria-label':'Телефон для поиска'});
  bindGatePhoneInput(lookupPhone);
  const lookupRecipient = el('input',{type:'search',autocomplete:'name',placeholder:'ФИО получателя','aria-label':'ФИО для поиска',maxlength:120});
  const lookupVehicle = el('input', { type: 'search', required: true, maxlength: 24,
    placeholder: 'Госномер или его часть', 'aria-label': 'Госномер для поиска' });
  let lookupSequence = 0;
  const lookupResults = el('div',{class:'gate-phone-lookup-results','aria-live':'polite'});
  const lookupForm = el('div',{class:'gate-phone-lookup'},[
    el('div',{class:'gate-phone-lookup-fields'},[
      el('form',{class:'gate-phone-lookup-field',onsubmit:searchPhone},[
        lookupPhone,
        el('button',{type:'submit',class:'btn btn-primary'},'Найти по телефону'),
      ]),
      el('form',{class:'gate-phone-lookup-field',onsubmit:searchRecipient},[
        lookupRecipient,
        el('button',{type:'submit',class:'btn btn-primary'},'Найти по ФИО'),
      ]),
      el('form', { class: 'gate-phone-lookup-field', onsubmit: searchVehicle }, [
        lookupVehicle,
        el('button', { type: 'submit', class: 'btn btn-primary' }, 'Найти авто'),
      ]),
    ]),
    el('span',{class:'field-help'},'Поиск по активным доступам и заявкам в данных Dom; устройства ELDES напрямую не опрашиваются.'),
    lookupResults,
  ]);
  const note = el('p',{class:'field-help'},'Зелёная ячейка означает, что у объекта есть действующий доступ. Коммерческие помещения дают доступ во двор.');
  const syncProgress=el('div',{class:'service-access-progress',hidden:true,role:'status','aria-live':'polite'},el('div',{class:'service-access-progress-card'},[
    el('span',{class:'service-access-spinner','aria-hidden':'true'}),el('span',{},'Обновляем доступ на устройствах…'),
  ]));
  container.replaceChildren(el('div',{class:'page'},[
    el('h1',{},'Доступы'), note,
    lookupForm,
    el('div', { class: 'table-toolbar' }, [
      typeSelector.element,
      el('label', { class: 'field gate-building-filter' }, ['Дом', building]),
      editable ? download : null,
    ]),
    el('div',{class:'gate-access-layout'},[grid,detail]),
  ]),syncProgress);
  building.addEventListener('change',loadPremises);

  async function searchPhone(event) {
    event.preventDefault();
    await runLookup(() => gateApi.lookupPhone(lookupPhone.value), `По номеру ${formatPhone(lookupPhone.value)} доступы не найдены.`);
  }

  async function searchRecipient(event) {
    event.preventDefault();
    await runLookup(() => gateApi.lookupRecipient(lookupRecipient.value.trim()), `По ФИО «${lookupRecipient.value.trim()}» доступы не найдены.`);
  }

  async function searchVehicle(event) {
    event.preventDefault();
    const part = lookupVehicle.value.trim();
    if (!part) return;
    await runLookup(() => gateApi.lookupVehicle(part), `По госномеру «${part}» доступы не найдены.`, true);
  }

  async function runLookup(request, emptyMessage, showVehicle = false) {
    const current = ++lookupSequence;
    lookupResults.replaceChildren(el('p',{class:'muted'},'Ищем…'));
    try {
      const {items=[]}=await request();
      if (current !== lookupSequence) return;
      if(!items.length) {
        lookupResults.replaceChildren(el('p',{class:'muted'},emptyMessage));
        return;
      }
      const statusLabel=(item)=>({
        approved:'Активен',active:'Активен',
        revoke_requested:'Ожидает отзыва администратором',revoke_pending:'Удаление с устройства не подтверждено',
        pending:'Заявка на согласовании',
      }[item.status]||item.status);
      const deviceLabel=(item)=>item.status==='revoke_requested'||item.status==='revoke_pending'?'Возможно, ещё есть на устройстве':item.on_device?'Есть':'Ещё не выдан';
      lookupResults.replaceChildren(el('p',{class:'field-help'},`Найдено оснований: ${items.length}`),el('div',{class:'data-table-wrap'},el('table',{class:'data-table'},[
        el('thead',{},el('tr',{},[...(showVehicle ? ['Автомобиль'] : []), 'Зона','Основание','ФИО / имя','Статус в Dom','Устройство'].map((label)=>el('th',{},label)))),
        el('tbody',{},items.map((item)=>el('tr',{},[
          showVehicle ? el('td', {}, gateVehicleLabel(item)) : null,
          el('td',{},item.zone==='parking'?'Паркинг':'Двор'),
          el('td',{},item.source==='service'?'Служебный доступ':el('button',{type:'button',class:'gate-phone-lookup-link',onclick:()=>openLookupPremise(item)},item.location)),
          el('td',{},item.name||'—'),
          el('td',{},[statusLabel(item),item.sync_error?el('div',{class:'form-error'},item.sync_error):null].filter(Boolean)),
          el('td',{},deviceLabel(item)),
        ]))),
      ])));
    } catch(error) {
      if (current === lookupSequence) lookupResults.replaceChildren(el('p',{class:'form-error'},describeApiError(error).message));
    }
  }

  async function openLookupPremise(item) {
    if(!item.premises_id||!item.building_id) return;
    if(!buildings.some((b)=>b.id===item.building_id)) {
      toast.error('Дом для этого помещения не найден в списке');
      return;
    }
    premisesKind = item.premises_kind;
    typeSelector.setValue(premisesKind);
    building.value=String(item.building_id);
    await loadPremises();
    const premise=premises.find((p)=>p.id===item.premises_id);
    if(!premise) {
      toast.error('Помещение больше не отображается в схеме доступов');
      return;
    }
    selectPremises(premise);
    grid.querySelector(`[data-premises-id="${item.premises_id}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});
  }
  try {
    if (!editable) {
      const result = await client.get('/api/v1/gate-access/scheme/buildings');
      buildings = result.items;
    } else {
      for (let offset = 0; ; offset += 200) {
        const { items } = await buildingsApi.list({ limit: 200, offset });
        buildings.push(...items);
        if (items.length < 200) break;
      }
    }
    building.replaceChildren(...buildings.map((b)=>el('option',{value:b.id},b.address || `Дом ${b.id}`)));
    if (buildings.length) await loadPremises();
    else grid.replaceChildren(el('p',{class:'muted'},'Дома не найдены'));
  } catch(e) { grid.replaceChildren(el('p',{class:'form-error'},describeApiError(e).message)); }

  async function loadPremises() {
    selected=null;
    detail.replaceChildren(el('p',{class:'muted'},'Выберите помещение на схеме'));
    grid.replaceChildren(el('p',{role:'status'},'Загрузка объектов…'));
    try {
      const query = { kind: premisesKind, building_id: building.value };
      const items = [];
      if (editable) {
        const limit = 200;
        for (let offset = 0; ; offset += limit) {
          const { items: page } = await premisesApi.list({ ...query, limit, offset });
          items.push(...page);
          if (page.length < limit) break;
        }
      } else {
        const result = await client.get('/api/v1/gate-access/scheme/premises', { query });
        items.push(...result.items);
      }
      premises=items.filter((p)=>!p.deleted_at && kinds.some(([kind])=>kind===p.kind)).sort(numberCompare);
      if (!premises.length) { grid.replaceChildren(el('p',{class:'muted'},'В этом доме нет объектов выбранного типа')); return; }
      await loadActiveAccesses();
      renderGrid();
    } catch(e) { grid.replaceChildren(el('p',{class:'form-error'},describeApiError(e).message)); }
  }

  async function loadActiveAccesses() {
    activeByPremises=new Map();
    let offset=0;
    while(true) {
      const {items=[]}=await gateApi.list({status:'approved',limit:200,offset});
      for(const row of items) if(row.active) {
        if(!activeByPremises.has(row.premises_id)) activeByPremises.set(row.premises_id,[]);
        activeByPremises.get(row.premises_id).push(row);
      }
      if(groupGateRequests(items).length<200) break;
      offset+=200;
    }
  }

  async function loadRejectedAccesses(premise) {
    const rows=[];
    let offset=0;
    while(true) {
      const {items=[]}=await gateApi.list({premises_id:premise.id,display_status:'rejected',limit:200,offset});
      const activeAccesses=new Set((activeByPremises.get(premise.id)||[]).map((row)=>`${row.phone}:${row.person_id}`));
      rows.push(...items.filter((row)=>row.premises_id===premise.id&&!activeAccesses.has(`${row.phone}:${row.person_id}`)));
      if(groupGateRequests(items).length<200) break;
      offset+=200;
    }
    return rows.sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id-a.id);
  }

  function renderGrid() {
    const floors=new Map();
    for(const p of premises) {
      const key=p.floor == null ? 'unknown' : String(p.kind==='parking_space' ? parkingLevel(p.floor) : p.floor);
      if(!floors.has(key)) floors.set(key,[]);
      floors.get(key).push(p);
    }
    const floorOrder=(a,b)=>a==='unknown'?1:b==='unknown'?-1:Number(b)-Number(a);
    const groups=[...floors].sort(([a],[b])=>floorOrder(a,b));
    grid.replaceChildren(...groups.map(([floor,items])=>el('section',{class:'gate-floor'},[
          el('h2',{},floor==='unknown'?'—':floor),
      el('div',{class:'gate-floor-cells'},items.map((p)=>{
        const accesses=activeByPremises.get(p.id)||[];
        const count=accesses.length;
        const tone=gatePremisesTone(accesses);
        return el('button',{type:'button',class:`gate-property-tile${tone==='tenant'?' has-tenant-access':tone==='access'?' has-access':''}${selected?.id===p.id?' is-selected':''}`,'data-premises-id':String(p.id),'aria-pressed':String(selected?.id===p.id),'aria-label':`${objectType(p.kind)} ${p.number}${count?`, действующих доступов: ${count}${tone==='tenant'?', есть арендатор':''}`:', доступов нет'}`,onclick:()=>selectPremises(p)},[
          el('strong',{},p.number),count?el('span',{class:'gate-property-count'},String(count)):null,
        ].filter(Boolean));
      })),
    ])));
  }

  function selectPremises(p) {
    selected=p;
    renderGrid();
    const entries=gateOwnersFirst(activeByPremises.get(p.id)||[]);
    const ownerLine=el('p',{class:'muted'},'Собственник: загружается…');
    const rejectedToggle=el('input',{type:'checkbox',checked:showRejected});
    const rejectedHost=el('div',{class:'gate-rejected-accesses',hidden:!showRejected});
    rejectedToggle.addEventListener('change',async()=>{
      showRejected=rejectedToggle.checked;
      rejectedHost.hidden=!showRejected;
      rejectedHost.replaceChildren();
      if(showRejected) await renderRejectedAccesses(p,rejectedHost);
    });
    detail.replaceChildren(
      el('h2',{},`${objectType(p.kind)} ${p.number}`),
      el('p',{class:'muted'},`Этаж ${p.floor ?? 'не указан'} · ${entries.length} ${entries.length===1?'доступ':entries.length>1&&entries.length<5?'доступа':'доступов'}`),
      ownerLine,
      ...(editable ? [
        el('button',{type:'button',class:'btn btn-primary',onclick:()=>createAccess(p)},'Добавить доступ')] : []),
      renderTable({columns:[
        {key:'recipient_name',label:'Кому',primary:true},
        {key:'relation',label:'Тип',render:(r)=>GATE_RELATIONS[r.relation]||'—'},
        {key:'phone',label:'Телефон',render:(r)=>copyPhoneCell(r.phone, formatPhone, () => openPassageHistory(r.phone, `${objectType(p.kind)} № ${p.number}`))},
        {key:'vehicle',label:'Автомобиль',render:(r)=>{
          const vehicles=gateVehicles(r);
          return vehicles.length?el('div',{class:'gate-access-vehicles'},vehicles.map((car)=>el('div',{},gateVehicleLabel(car)))):'—';
        }},
        {key:'zone',label:'Зона',render:gateZoneLabel},
        {key:'valid_until',label:'Действует до',render:(r)=>r.valid_until||'Без срока'},
      ],rows:entries,rowActions:editable ? (r)=>[
        p.kind!=='parking_space'?el('button',{type:'button',class:'btn btn-sm',onclick:()=>createAccess(p,r)},'Выдать на машиноместо'):null,
        el('button',{type:'button',class:'btn btn-sm',onclick:()=>editAccess(r,p)},'Изменить'),
        el('button',{type:'button',class:'btn btn-sm btn-danger',onclick:()=>closeAccess(r,p)},'Закрыть'),
      ].filter(Boolean) : null,emptyMessage:'У этого объекта нет действующих доступов'}),
      el('label',{class:'gate-rejected-toggle'},[rejectedToggle,' Показать отклонённые доступы']),
      rejectedHost,
    );
    loadOwners(p,ownerLine);
    if(showRejected) renderRejectedAccesses(p,rejectedHost);
  }

  async function renderRejectedAccesses(premise,host) {
    host.hidden=false;
    host.replaceChildren(el('p',{role:'status',class:'muted'},'Загрузка отклонённых доступов…'));
    try {
      const rows=await loadRejectedAccesses(premise);
      if(selected?.id!==premise.id||!showRejected||!host.isConnected)return;
      const statusLabel={rejected:'Отклонена',cancelled:'Отозвана заявителем',revoked:'Отозвана',expired:'Срок истёк',ineligible:'Право на объект утрачено'};
      host.replaceChildren(
        el('h3',{},'Отклонённые доступы'),
        rows.length?renderTable({columns:[
          {key:'recipient_name',label:'Кому',primary:true},
          {key:'relation',label:'Тип',render:(r)=>GATE_RELATIONS[r.relation]||'—'},
          {key:'phone',label:'Телефон',render:(r)=>copyPhoneCell(r.phone, formatPhone, () => openPassageHistory(r.phone, `${objectType(premise.kind)} № ${premise.number}`))},
          {key:'vehicle',label:'Автомобиль',render:(r)=>gateVehicles(r).map(gateVehicleLabel).join(', ')||'—'},
          {key:'status',label:'Статус',render:(r)=>statusLabel[r.effective_status]||'Отклонена'},
          {key:'review_note',label:'Причина',render:(r)=>r.review_note||'—'},
        ],rows,rowActions:editable ? (r)=>[
          ['rejected','cancelled','revoked'].includes(r.status)?el('button',{type:'button',class:'btn btn-sm btn-primary',onclick:()=>restoreRejected(r,premise)},'Предоставить заново'):null,
          el('button',{type:'button',class:'btn btn-sm btn-danger',onclick:()=>deleteRejected(r,premise)},'Удалить'),
        ].filter(Boolean) : null,emptyMessage:'Отклонённых доступов нет'}):el('p',{class:'muted'},'Отклонённых доступов нет.'),
      );
    } catch(error) {
      if(selected?.id===premise.id&&showRejected&&host.isConnected) host.replaceChildren(el('p',{class:'form-error'},describeApiError(error).message));
    }
  }

  async function restoreRejected(row,premise) {
    const confirmed=await confirmDialog({
      title:'Предоставить доступ заново',
      message:`Сразу открыть доступ для ${row.recipient_name}, ${formatPhone(row.phone)}, объект: ${objectType(premise.kind)} ${premise.number}? Данные и автомобили будут взяты из этой записи.`,
      confirmLabel:'Предоставить доступ',
    });
    if(!confirmed)return;
    syncProgress.hidden=false;
    try {
      await gateApi.restore(row.id);
      toast.success('Доступ предоставлен заново.');
      await loadActiveAccesses();
      selectPremises(premise);
    } catch(error) {
      toast.error(describeApiError(error).message);
    } finally {
      syncProgress.hidden=true;
    }
  }

  async function deleteRejected(row,premise) {
    const confirmed=await confirmDialog({title:'Удалить отклонённый доступ',message:`Удалить заявку № ${row.id} целиком, включая все помещения группы и её историю? Это действие нельзя отменить.`,confirmLabel:'Удалить',danger:true});
    if(!confirmed)return;
    try {
      await gateApi.remove(row.id);
      toast.success('Заявка удалена.');
      await loadActiveAccesses();
      selectPremises(premise);
    } catch(error) { toast.error(describeApiError(error).message); }
  }

  async function loadOwners(p,line) {
    try {
      if(!ownersByPremises.has(p.id)) {
        ownersByPremises.set(p.id, editable ? premisesApi.ownerships(p.id).then(({items=[]})=>items
          .filter((owner)=>isActiveOn(owner.valid_from,owner.valid_to,today))
          .map((owner)=>({name:owner.owner_name,personId:owner.person_id})).filter((owner)=>owner.name))
          : client.get(`/api/v1/gate-access/scheme/premises/${p.id}/owners`).then(({ items }) => items.map((name)=>({name,personId:null}))));
      }
      const owners=await ownersByPremises.get(p.id);
      if(selected?.id!==p.id||!line.isConnected)return;
      line.replaceChildren('Собственник: ', ...(owners.length ? owners.flatMap((owner,index)=>[
        index ? ', ' : '',
        editable && owner.personId
          ? el('button',{type:'button',class:'link-button',onclick:()=>openPersonCard(owner.personId,{showPropertiesInline:true})},owner.name)
          : owner.name,
      ]) : ['не указан']));
    } catch {
      ownersByPremises.delete(p.id);
      if(selected?.id===p.id&&line.isConnected)line.textContent='Собственник: не удалось загрузить';
    }
  }

  function createAccess(premise, sourceAccess=null) {
    const copying=Boolean(sourceAccess);
    const name=el('input',{required:true,maxlength:120,value:sourceAccess?.recipient_name||''});
    const phone=el('input',{required:true,type:'tel',inputmode:'numeric',autocomplete:'tel',maxlength:16,pattern:'\\+7 [0-9]{3} [0-9]{3} [0-9]{2} [0-9]{2}',placeholder:'+7 900 000 00 00',value:sourceAccess?.phone||''});
    bindGatePhoneInput(phone);
    const personSearch=personLookup((person)=>{
      name.value=personName(person);
      if(person.phones?.[0])phone.value=formatGatePhoneInput(person.phones[0]);
    });
    const relationValue=sourceAccess?.relation==='service'?'guest':sourceAccess?.relation;
    const relation=el('select',{},Object.entries(GATE_RELATIONS).filter(([value])=>value!=='service').map(([value,label])=>el('option',{value,selected:copying?value===relationValue:value==='guest'},label)));
    const validUntil=el('input',{type:'date',value:sourceAccess?.valid_until||''});
    const noCar=el('input',{type:'checkbox',checked:!!sourceAccess?.no_personal_vehicle});
    const cars=el('div',{class:'gate-edit-cars'});
    const rows=[];
    const sync=()=>rows.forEach((car)=>{car.element.disabled=noCar.checked;car.remove.disabled=noCar.checked;});
    const addCar=(vehicle={})=>{
      const picker = catalogVehiclePicker(vehicle);
      let line;
      const remove=el('button',{type:'button',class:'btn btn-sm',onclick:()=>{rows.splice(rows.indexOf(car),1);line.remove();sync();}},'Удалить');
      const car={...picker,remove};line=el('div',{class:'gate-edit-car'},[picker.element,remove]);rows.push(car);cars.append(line);sync();
    };
    if(copying) {
      for(const car of gateVehicles(sourceAccess))addCar(car);
      if(!noCar.checked&&!rows.length)addCar();
    } else addCar();
    noCar.addEventListener('change',sync);
    const targetBuilding=copying?el('select',{},buildings.map((b)=>el('option',{value:String(b.id),selected:String(b.id)===String(premise.building_id)},b.name?`${b.name} · ${b.address||''}`:b.address||`Дом ${b.id}`))):null;
    const targetParking=copying?el('select',{required:true},el('option',{value:''},'Загрузка машиномест…')):null;
    let parkingPremises=[];
    const message=el('p',{role:'alert',class:'form-error'});
    const save=el('button',{type:'submit',class:'btn btn-primary'},copying?'Выдать доступ':'Добавить доступ');
    async function loadParkingSpaces() {
      save.disabled=true;
      targetParking.disabled=true;
      targetParking.replaceChildren(el('option',{value:''},'Загрузка машиномест…'));
      try {
        parkingPremises=[];
        let offset=0;
        while(true) {
          const {items=[]}=await premisesApi.list({kind:'parking_space',building_id:targetBuilding.value,limit:200,offset});
          parkingPremises.push(...items.filter((item)=>!item.deleted_at));
          if(items.length<200)break;
          offset+=200;
        }
        parkingPremises.sort(numberCompare);
        targetParking.replaceChildren(el('option',{value:''},parkingPremises.length?'Выберите машиноместо':'Машиноместа не найдены'),...parkingPremises.map((item)=>el('option',{value:String(item.id)},`${item.number}${item.floor==null?'':`, этаж ${item.floor}`}`)));
        targetParking.disabled=!parkingPremises.length;
        save.disabled=!parkingPremises.length;
      } catch(error) {
        targetParking.replaceChildren(el('option',{value:''},'Не удалось загрузить машиноместа'));
        message.textContent=describeApiError(error).message;
        save.disabled=true;
      }
    }
    if(copying)targetBuilding.addEventListener('change',loadParkingSpaces);
    let modal;
    const form=el('form',{class:'form',onsubmit:async(event)=>{
      event.preventDefault();if(!form.reportValidity())return;save.disabled=true;syncProgress.hidden=false;
      try{
        const vehicles=noCar.checked?[]:rows.map((car) => car.value()).filter((car)=>car.plate_number||car.brand);
        const target=copying?parkingPremises.find((item)=>String(item.id)===targetParking.value):premise;
        if(!target)throw new Error('Выберите машиноместо');
        const body=copying?{
          ...copyGateAccessToParking(sourceAccess,target.id),
          phone:phone.value.trim(),recipient_name:name.value.trim(),relation:relation.value,
          valid_until:validUntil.value||null,no_personal_vehicle:noCar.checked,
          vehicles,comment:sourceAccess.comment||'',
        }:{premises_id:premise.id,zone:premise.kind==='parking_space'?'parking':'courtyard',phone:phone.value.trim(),recipient_name:name.value.trim(),relation:relation.value,valid_until:validUntil.value||null,no_personal_vehicle:noCar.checked,vehicles};
        await gateApi.create(body);
        modal.close();toast.success(copying?'Доступ на машиноместо выдан.':'Доступ выдан.');await loadActiveAccesses();selectPremises(premise);
      }catch(error){message.textContent=describeApiError(error).message;}finally{save.disabled=false;syncProgress.hidden=true;}
    }},[
      el('p',{class:'muted'},copying?`Данные скопированы из доступа для ${sourceAccess.recipient_name}. Выберите машиноместо; доступ будет выдан сразу.`:`${objectType(premise.kind)} ${premise.number}. Доступ будет активен сразу.`),
      personSearch,
      copying?el('label',{class:'field'},['Дом',targetBuilding]):null,
      copying?el('label',{class:'field'},['Машиноместо',targetParking]):null,
      el('label',{class:'field'},['Имя',name]),el('label',{class:'field'},['Телефон',phone]),
      el('label',{class:'field'},['Кто будет пользоваться',relation]),el('label',{class:'field'},['Действует до (необязательно)',validUntil]),
      el('fieldset',{class:'field'},[el('legend',{},'Автомобили'),cars,el('button',{type:'button',class:'btn btn-sm',onclick:()=>addCar()},'Добавить автомобиль'),el('label',{},[noCar,' Нет личного автомобиля'])]),message,save,
    ].filter(Boolean));
    modal=openModal({title:copying?'Выдать доступ на машиноместо':'Добавить доступ без заявки',content:form,wide:true});
    if(copying)loadParkingSpaces();
  }

  function closeAccess(row,premise) {
    const reason=el('textarea',{maxlength:500,rows:3,'aria-label':'Причина закрытия доступа'});
    const message=el('p',{role:'alert',class:'form-error'});
    const submit=el('button',{type:'submit',class:'btn btn-danger'},'Закрыть доступ');
    let modal;
    const form=el('form',{class:'form',onsubmit:async(event)=>{
      event.preventDefault();submit.disabled=true;syncProgress.hidden=false;
      try{
        await gateApi.decision(row.id,{action:'revoke',note:reason.value.trim()});
        modal.close();await loadActiveAccesses();selectPremises(premise);
      }catch(error){message.textContent=describeApiError(error).message;}finally{submit.disabled=false;syncProgress.hidden=true;}
    }},[
      el('p',{},`Закрыть доступ для ${row.recipient_name} (${formatPhone(row.phone)})?`),
      el('label',{class:'field'},['Причина',reason]),message,submit,
    ]);
    modal=openModal({title:'Закрыть доступ',content:form});
  }

  function editAccess(row, premise) {
    const name=el('input',{required:true,maxlength:120,value:row.recipient_name});
    const personSearch=personLookup((person)=>{name.value=personName(person);});
    const relation=el('select',{},Object.entries(GATE_RELATIONS).filter(([value])=>value!=='service').map(([value,label])=>el('option',{value,selected:row.relation===value||(row.relation==='service'&&value==='guest')},label)));
    const noCar=el('input',{type:'checkbox',checked:!!row.no_personal_vehicle});
    const cars=el('div',{class:'gate-edit-cars'});
    const rows=[];
    const sync=()=>rows.forEach((car)=>{car.element.disabled=noCar.checked;car.remove.disabled=noCar.checked;});
    const addCar=(vehicle={})=>{
      const picker = catalogVehiclePicker(vehicle);
      let line;
      const remove=el('button',{type:'button',class:'btn btn-sm',onclick:()=>{rows.splice(rows.indexOf(car),1);line.remove();sync();}},'Удалить');
      const car={...picker,remove};
      line=el('div',{class:'gate-edit-car'},[picker.element,remove]);
      rows.push(car);cars.append(line);sync();
    };
    for(const car of gateVehicles(row))addCar(car);
    if(!rows.length)addCar();
    noCar.addEventListener('change',sync);
    const message=el('p',{role:'alert',class:'form-error'});
    const save=el('button',{type:'submit',class:'btn btn-primary'},'Сохранить');
    let modal;
    const form=el('form',{class:'form',onsubmit:async(event)=>{
      event.preventDefault();if(!form.reportValidity())return;save.disabled=true;
      try{
        await gateApi.update(row.id,{recipient_name:name.value.trim(),relation:relation.value,no_personal_vehicle:noCar.checked,vehicles:noCar.checked?[]:rows.map((car) => car.value()).filter((car)=>car.plate_number||car.brand)});
        modal.close();await loadActiveAccesses();selectPremises(premise);
      }catch(error){message.textContent=describeApiError(error).message;}finally{save.disabled=false;}
    }},[
      personSearch,
      el('label',{class:'field'},['Имя',name]),
      el('label',{class:'field'},['Кто будет пользоваться',relation]),
      el('fieldset',{class:'field'},[el('legend',{},'Автомобили'),cars,el('button',{type:'button',class:'btn btn-sm',onclick:()=>addCar()},'Добавить автомобиль'),el('label',{},[noCar,' Нет личного автомобиля'])]),
      message,save,
    ]);
    modal=openModal({title:`Доступ · ${objectType(premise.kind)} ${premise.number}`,content:form,wide:true});
  }

  async function exportAll() {
    download.disabled=true;
    try {
      const all=[];
      for(const [kind] of kinds) {
        let offset=0;
        while(true) {
          const {items=[]}=await premisesApi.list({kind,limit:200,offset});
          all.push(...items.filter((x)=>!x.deleted_at));
          if(items.length<200) break;
          offset+=200;
        }
      }
      const grouped=[];
      const premiseByID=new Map(all.map((p)=>[p.id,p]));
      for(const p of all) {
        let offset=0;
        while(true) {
          const {items=[]}=await gateApi.list({premises_id:p.id,status:'approved',limit:200,offset});
          grouped.push(...items.filter((r)=>r.active&&r.premises_id===p.id));
          if(groupGateRequests(items).length<200) break;
          offset+=200;
        }
      }
      const rows=[['Тип объекта','Номер помещения','Дом','Этаж','Зона','Кому','Тип пользователя','Телефон','Автомобиль','Действует до']];
      for(const r of grouped) {
        const cars=gateVehicles(r);
        for(const car of cars.length?cars:[null]) rows.push([objectType(r.premises_kind),r.premises_number,r.address,premiseByID.get(r.premises_id)?.floor??'',gateZoneLabel(r),r.recipient_name,GATE_RELATIONS[r.relation]||'',formatPhone(r.phone),car?gateVehicleLabel(car):'',r.valid_until||'Без срока']);
      }
      const csv='\ufeff'+rows.map((r)=>r.map(csvCell).join(';')).join('\r\n');
      saveFile({blob:new Blob([csv],{type:'text/csv;charset=utf-8'}),fileName:'доступы-по-объектам.csv'});
    } catch(e) { detail.replaceChildren(el('p',{class:'form-error'},describeApiError(e).message)); }
    finally { download.disabled=false; }
  }
}
