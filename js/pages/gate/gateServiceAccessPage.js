import { isAdmin } from '../../lib/permissions.js';
import { catalogVehiclePicker } from './catalogVehiclePicker.js';
import { gateServiceAccessApi } from '../../api/resources.js';
import { el } from '../../lib/dom.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { formatPhone, formatDate } from '../../lib/format.js';
import { toast } from '../../ui/toast.js';
import { openModal } from '../../ui/modal.js';
import { confirmDialog } from '../../ui/confirmDialog.js';
import { copyPhoneCell } from '../../ui/copyPhone.js';
import { openPassageHistory } from './passageHistory.js';
import { bindGatePhoneInput } from '../../lib/gate.js';

const zoneNames = {courtyard:'Двор',parking:'Паркинг'};
const zoneIcons = {courtyard:'🏠',parking:'🅿️'};
const categoryNames = {staff:'Сотрудник ТСН',contractor:'Подрядчик',special_vehicle:'Спецтехника'};
const statusNames = {active:'Активен',revoke_pending:'Ожидает удаления из ELDES',revoked:'Отозван',expired:'Срок истёк'};

export async function gateServiceAccessPage(container) {
  const editable = isAdmin();
  const form = el('form',{class:'card service-access-form'});
  const category=el('select',{},Object.entries(categoryNames).map(([value,label])=>el('option',{value},label)));
  const name=el('input',{required:true,maxlength:120,placeholder:'Например, электрик или трактор'});
  const phone=el('input',{required:true,type:'tel',inputmode:'numeric',autocomplete:'tel',maxlength:16,placeholder:'+7 900 000 00 00'});
  bindGatePhoneInput(phone);
  const vehiclePicker = catalogVehiclePicker();
  const validUntil=el('input',{type:'date'});
  const comment=el('input',{maxlength:1000,placeholder:'Комментарий (необязательно)'});
  const courtyard=el('input',{type:'checkbox',checked:true});
  const parking=el('input',{type:'checkbox'});
  const save=el('button',{type:'submit',class:'btn btn-primary'},'Добавить доступ');
  const progress=el('div',{class:'service-access-progress',hidden:true,role:'status','aria-live':'polite'},el('div',{class:'service-access-progress-card'},[
    el('span',{class:'service-access-spinner','aria-hidden':'true'}),el('span',{},'Обновляем доступ на устройствах…'),
  ]));
  const leftColumn=el('div',{class:'service-access-form-column'},[
    el('label',{},['Категория',category]),el('label',{},['Телефон',phone]),
    el('label',{},['Кому / описание',name]),el('label',{},['Комментарий',comment]),
  ]);
  const rightColumn=el('div',{class:'service-access-form-column'},[
    vehiclePicker.element,
    el('label',{},['Действует до (необязательно)',validUntil]),
  ]);
  form.replaceChildren(
    el('h2',{},'Новый служебный доступ'),leftColumn,rightColumn,
    el('fieldset',{},[el('legend',{},'Зоны доступа'),el('label',{},[courtyard,' Двор']),el('label',{},[parking,' Паркинг'])]),save,
  );
  const list=el('div',{class:'crud-table'},el('p',{class:'muted'},'Загрузка…'));
  const revokedToggle=el('input',{type:'checkbox'});
  const revokedList=el('div',{class:'gate-rejected-accesses',hidden:true});
  revokedToggle.addEventListener('change',()=>{revokedList.hidden=!revokedToggle.checked});
  container.replaceChildren(el('div',{class:'page'},[
    el('h1',{},'Служебные доступы'),
    el('p',{class:'muted'},'Доступы сотрудников ТСН, подрядчиков и спецтехники без привязки к квартире или машиноместу. При выборе обеих зон они закрываются независимо.'),
    editable ? form : null,
    el('h2',{},'Выданные доступы'),list,
    el('label',{class:'gate-rejected-toggle'},[revokedToggle,' Показать отклонённые доступы']),
    revokedList,
  ]),progress);
  form.addEventListener('submit',async(e)=>{
    e.preventDefault();save.disabled=true;progress.hidden=false;
    try {
      const vehicle = vehiclePicker.value();
      const digits=phone.value.replace(/\D/g,'');
      await gateServiceAccessApi.create({category:category.value,name:name.value,phone:digits,vehicle_plate:vehicle.plate_number,vehicle_brand:vehicle.brand,catalog_id:vehicle.catalog_id,vehicle_kind:vehicle.kind,valid_until:validUntil.value||null,comment:comment.value,zones:[...(courtyard.checked?['courtyard']:[]),...(parking.checked?['parking']:[])]});
      toast.success('Служебный доступ сохранён; действующие зоны не дублируются');form.reset();vehiclePicker.reset();courtyard.checked=true;await load();
    } catch(err){toast.error(describeApiError(err).message)} finally{save.disabled=false;progress.hidden=true}
  });
  await load();
  async function load(){
    try{
      const {items=[]}=await gateServiceAccessApi.list();
      const rows=items.flatMap(item=>item.zones.map(zone=>({item,zone})));
      list.replaceChildren(renderAccesses(rows.filter(({zone})=>zone.status!=='revoked'),'Нет доступов в списке'));
      revokedList.replaceChildren(renderAccesses(rows.filter(({zone})=>zone.status==='revoked'),'Отозванных доступов нет'));
    }catch(err){
      list.replaceChildren(el('p',{class:'form-error'},describeApiError(err).message));
    }
  }

  function editName(item){
    const input=el('input',{value:item.name,required:true,maxlength:120});
    const error=el('p',{class:'form-error',role:'alert'});
    const submit=el('button',{type:'submit',class:'btn btn-primary'},'Сохранить');
    const editForm=el('form',{class:'form',onsubmit:async(event)=>{
      event.preventDefault();
      submit.disabled=true;
      error.textContent='';
      try{
        await gateServiceAccessApi.rename(item.id,input.value.trim());
        modal.close();
        toast.success('Описание обновлено');
        await load();
      }catch(err){
        error.textContent=describeApiError(err).message;
      }finally{
        submit.disabled=false;
      }
    }},[el('label',{class:'field'},['Кому / описание',input]),error,submit]);
    const modal=openModal({title:'Изменить описание доступа',content:editForm});
  }

  function renderAccesses(rows,emptyMessage){
    if(!rows.length)return el('p',{class:'muted'},emptyMessage);
    return el('div',{class:'data-table-wrap'},el('table',{class:'data-table service-access-table'},[
      el('thead',{},el('tr',{},['Категория / описание','Телефон','Автомобиль','Зона','Статус','Действует до','Действие'].map(x=>el('th',{},x)))),
      el('tbody',{},rows.map(({item,zone})=>el('tr',{},[
        el('td',{},[el('strong',{},item.name),el('div',{class:'service-access-category'},categoryNames[item.category]||item.category),item.comment?el('small',{class:'muted'},item.comment):null].filter(Boolean)),
        el('td',{},copyPhoneCell(item.phone, formatPhone, () => openPassageHistory(item.phone, item.name))),
        el('td',{},[item.vehicle_plate,item.vehicle_brand].filter(Boolean).join(' · ')||'—'),
        el('td',{},el('span',{class:'service-access-zone-badge'},[el('span',{'aria-hidden':'true'},zoneIcons[zone.zone]||''),zoneNames[zone.zone]||zone.zone])),
        el('td',{},[statusNames[zone.status]||zone.status,zone.sync_error?el('div',{class:'form-error'},zone.sync_error):null].filter(Boolean)),
        el('td',{},item.valid_until?formatDate(item.valid_until):'Без срока'),
        el('td',{},editable ? el('div',{class:'row-actions'},[
          el('button',{class:'btn btn-small',type:'button',onclick:()=>editName(item)},'Изменить'),
          zone.status==='active'?el('button',{class:'btn btn-small',type:'button',onclick:async()=>{
            if(!await confirmDialog({title:'Отозвать служебный доступ',message:`Закрыть доступ во зону «${zoneNames[zone.zone]}» для ${item.name}?`,confirmLabel:'Отозвать',danger:true}))return;
            progress.hidden=false;
            try{await gateServiceAccessApi.revoke(item.id,zone.zone);toast.success('Доступ закрыт');await load()}
            catch(err){toast.error(describeApiError(err).message);await load()}
            finally{progress.hidden=true}
          }},'Отозвать'):null,
        ]) : '—'),
      ]))),
    ]));
  }
}
