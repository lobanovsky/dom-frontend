import { ApiError } from '../api/client.js';

// Бэкенд отвечает {"error": "..."} по-английски: либо «поле: причина» (валидация,
// 422), либо фиксированная фраза (дубликат, связанная запись, сумма долей).
// Здесь — перевод на русский и разбор на поле и текст для формы.

const GATE_ERRORS = {
  'gate: vehicle is linked to access or unavailable': 'Автомобиль связан с заявкой или доступом. Сначала уберите его из этой связи.',
  'gate: catalog vehicle is in use': 'Автомобиль используется в списке собственника или служебном доступе, поэтому удалить его нельзя.',
  'already exists: gate_vehicle_catalog_plate_uq': 'В каталоге уже есть автомобиль с таким госномером.',

  'premises_ids: select 1 to 50 properties': 'Выберите хотя бы один объект недвижимости (не более 50).',
  'vehicles: at most 10 cars are allowed': 'Можно указать не более 10 автомобилей.',
  'vehicles: car number or brand is required': 'Укажите номер или марку автомобиля.',
  'vehicles: invalid car number or brand': 'Проверьте номер и марку автомобиля.',
  'vehicles: duplicate car number': 'Один автомобиль указан несколько раз.',
  'vehicle: car must be empty without a personal vehicle': 'При отметке «Нет личного автомобиля» номер и марка должны быть пустыми.',
  "gate: property is not eligible": "Для этого объекта нет действующего права выдавать доступ в выбранную зону.",
  'gate: original ownership is no longer active': 'Этот доступ связан с записью о владении, которая больше не действует. Чтобы выдать доступ на основании текущего владения, откройте объект и нажмите «Добавить доступ».',
  "gate: expiry is in the past": "Дата окончания доступа уже прошла. Выберите сегодняшнюю или будущую дату.",
  "gate: duplicate request": "Для этого телефона и объекта уже есть заявка на проверке или одобренный доступ.",
  "gate: request status changed": "Статус заявки уже изменился. Обновите список.",
  "gate: only inactive rejected requests can be deleted": "Удалять можно только заявки со статусом «Отклонено».",
  "gate: property or expiry is no longer eligible": "Заявку нельзя одобрить: право собственности утрачено или срок доступа истёк.",
  "gate: invalid decision note": "Комментарий должен содержать не более 500 символов без служебных знаков.",
  "gate: invalid action": "Это действие недоступно для вашей роли.",
  "phone: gate phone must contain 11 to 15 digits": "Укажите телефон с кодом страны, например +7 999 123-45-67.",
  "gate: invalid filters": "Проверьте фильтры списка заявок.",
};

const RESIDENT_REQUEST_ERRORS = {
  'resident request must be rejected before deletion': 'Удалить можно только отклонённую заявку.',
};

const REASONS = [
  [/^must be active m3 tariffs of the same organization$/, 'Выберите действующие тарифы на воду и водоотведение в м³ одной организации'],
  [/^water and sewer tariffs are required$/, 'Выберите тарифы на воду и водоотведение'],
  [/^select 1 to 200 common water meters$/, 'Выберите от 1 до 200 вводных счётчиков воды'],
  [/^must be common cold water meters of the tariffs organization$/, 'Выберите общедомовые счётчики холодной воды той же организации, что и тарифы'],
  [/^meter already belongs to another water contract$/, 'Счётчик уже включён в другой договор Мосводоканала'],
  [/^must be unique positive IDs$/, 'Счётчики должны быть выбраны без повторений'],
  [/^must be a comma-separated list of positive IDs$/, 'Выберите категории из списка'],
  [/^must contain 1 to 120 characters without control characters$/, 'Введите от 1 до 120 символов без управляющих знаков'],
  [/^must contain 1 to 200 characters$/, 'Укажите от 1 до 200 символов'],
  [/^must not exceed 200 characters$/, 'Не больше 200 символов'],
  [/^must be active kwh tariffs of the meters organization$/, 'Выберите действующий тариф в кВт·ч той же организации, что и счётчики'],
  [/^is required for selected meters$/, 'Выберите тариф для этой зоны счётчика'],
  [/^tariff not found$/, 'Тариф не найден. Выберите его из справочника'],
  [/^resident email is already selected for another person$/, 'Этот email уже выбран для личного кабинета другого физлица. Выберите другой адрес; как обычный контакт его можно оставить.'],
  [/^is required$/, 'Обязательное поле'],
  [/^must be positive$/, 'Должно быть больше нуля'],
  [/^is too large$/, 'Слишком большое значение'],
  [/^not found$/, 'Не найдено'],
  [/^is required when attention is set$/, 'Укажите, что не так: при флаге «Обратить внимание» комментарий обязателен'],
  [/^must be #rrggbb$/, 'Цвет в формате #rrggbb'],
  [/^must be 1 to 16 characters$/, 'От 1 до 16 символов'],
  [/^must be one of/, 'Недопустимое значение'],
  [/^must be a code of 1 to 40 latin lowercase letters/, 'Латинские строчные буквы, цифры и «_», начинается с буквы, до 40 символов'],
  [/^cannot be changed$/, 'Код менять нельзя: на него ссылаются помещения'],
  [/^must not be before valid_from$/, 'Окончание раньше начала'],
  [/^must not be before opened_at$/, 'Дата закрытия раньше даты открытия'],
  [/^must not exceed total_area$/, 'Больше общей площади'],
  [/^must be between (\d+) and (\d+)$/, (m) => `Должно быть от ${m[1]} до ${m[2]}`],
  [/^exactly one of person_id and legal_entity_id must be set$/, 'Укажите физлицо или юрлицо'],
  [/^share_num and share_den must be positive$/, 'Доля должна быть больше нуля'],
  [/^share must not exceed 1$/, 'Доля не может быть больше 1'],
  [/^"(.*)": must contain at least 5 digits$/, (m) => `«${m[1]}»: в номере должно быть не меньше 5 цифр`],
  [/^"(.*)": is not a valid email$/, (m) => `«${m[1]}»: некорректный адрес`],
  [/^item is too long/, 'Слишком длинное значение'],
  [/^must contain at most (\d+) items$/, (m) => `Не больше ${m[1]} значений`],
  [/^must be 1-64 latin letters, digits, _ or -$/, 'Только латинские буквы, цифры, «_» и «-», до 64 символов'],
  [/^must contain exactly (\d+) digits$/, (m) => `Должно быть ровно ${m[1]} цифр`],
  [/^must contain 10 or 12 digits$/, 'Должно быть 10 или 12 цифр'],
  [/^must have at most 2 decimal places$/, 'Не больше двух знаков после запятой'],
  [/^must have at most 3 decimal places$/, 'Не больше трёх знаков после запятой'],
  [/^must not be negative$/, 'Не может быть отрицательным'],
  [/^exactly one of premises_id and building_id must be set$/, 'Укажите помещение или дом'],
  [/^must be 1 for water meters$/, 'У счётчика воды один тариф'],
  [/^must not be before installed_at$/, 'Раньше даты ввода в эксплуатацию'],
  [/^must not be before verified_at$/, 'Раньше даты последней поверки'],
  [/^must not be less than previous reading$/, 'Меньше предыдущего показания'],
  [/^must not be greater than next reading$/, 'Больше следующего показания'],
  [/^is required for this meter$/, 'Обязательно для этого счётчика'],
  [/^must be empty for this meter$/, 'У этого счётчика нет такого тарифа'],
  [/^must not be before the meter installation date$/, 'Раньше ввода счётчика в эксплуатацию'],
  [/^must not be after the meter removal date$/, 'Позже даты окончания работы счётчика'],
  [/^meter not found$/, 'Счётчик не найден'],
  [/^service not found$/, 'Услуга не найдена'],
  [/^is required for this calculation method$/, 'Обязательно для этого способа расчёта'],
  [/^must be m2 for a per-area service$/, 'При расчёте по площади единица — м²'],
  [/^must be gcal for an area-norm service$/, 'При расчёте «площадь × норматив» единица — Гкал'],
  [/^a service with norms must stay an area-norm service$/, 'Нельзя менять способ расчёта: у услуги есть нормативы домов. Сначала удалите их'],
  [/^must contain at least (\d+) items?$/, (m) => `Выберите хотя бы ${m[1]}`],
  [/^components must be plain services of the same organization, unit and account purpose$/, 'В состав входят только простые (не составные) услуги той же организации, с той же единицей измерения и типом лицевого счёта'],
  [/^cannot be changed while accounts have this service assigned incompatibly$/, 'Нельзя менять: у уже назначенных счетов тип счёта или вид помещения не подойдёт. Сначала уберите назначения'],
  [/^a sum-of-prices service cannot have tariffs$/, 'У услуги «сумма цен» нет своих тарифов: сначала удалите их'],
  [/^meters must be common meters of the service resource, with the service tariff, in a building of the service organization$/, 'Подходят общедомовые счётчики того же ресурса и тарифа, что у услуги, в доме организации услуги'],
  [/^month must be YYYY-MM$/, 'Месяц в формате ГГГГ-ММ'],
  [/^service already uses a catalog tariff$/, 'Услуга уже берёт цену из справочника тарифов'],
  [/^service has no tariffs of its own$/, 'У услуги нет собственных цен, выносить нечего'],
  [/^a sum-of-prices service has no tariff of its own$/, 'У услуги «сумма цен» тарифа нет: цена — сумма цен входящих услуг'],
  [/^a sum-of-prices service has no tariffs of its own$/, 'У услуги «сумма цен» нет своих тарифов: цена — сумма цен входящих услуг'],
  [/^must not be before valid_from$/, 'Раньше даты начала действия'],
  [/^apartment "(.*)" not found in this building$/, (m) => `квартира «${m[1]}» не найдена в этом доме`],
  [/^cannot be changed while the meter has readings$/, 'Нельзя менять, пока у счётчика есть показания'],
  [/^existing readings are outside the working period or below the initial readings$/, 'Уже введённые показания выходят за период работы счётчика или меньше начальных'],
  [/^must not be set together with personal_account_id$/, 'Нельзя указать и лицевой счёт, и категорию'],
  [/^time must be HH:MM:SS$/, 'Время в формате чч:мм'],
  [/^must not be in the future$/, 'Дата не может быть в будущем'],
  [/^must not be after date_to$/, 'Позже даты окончания'],
  [/^too long$/, 'Слишком длинный период (не больше 400 дней)'],
  [/^must not be empty$/, 'Не может быть пустым'],
  [/^must be (\d+)-(\d+) characters$/, (m) => `От ${m[1]} до ${m[2]} символов`],
  [/^must not contain spaces$/, 'Без пробелов'],
  [/^must be at least (\d+) characters$/, (m) => `Не короче ${m[1]} символов`],
  [/^must be at most (\d+) bytes$/, 'Слишком длинный пароль'],
  [/^is incorrect$/, 'Неверный пароль'],
];

// Понятные сообщения для уникальных ограничений БД (имя ограничения из миграции).
const CONFLICTS = {
  premises_building_id_kind_number_key: 'Помещение с таким видом и номером уже есть в этом доме',
  premises_cadastral_number_uq: 'Помещение с таким кадастровым номером уже есть',
  premises_kinds_code_uq: 'Вид помещения с таким кодом уже есть (в том числе среди удалённых)',
  premises_kinds_name_uq: 'Вид помещения с таким названием уже есть',
  kinships_code_uq: 'Родство с таким кодом уже есть (в том числе среди удалённых)',
  kinships_name_uq: 'Родство с таким названием уже есть',
  buildings_name_uq: 'Дом с таким названием уже есть',
  buildings_cadastral_number_uq: 'Дом с таким кадастровым номером уже есть',
  personal_accounts_number_key: 'Лицевой счёт с таким номером уже есть',
  legal_entities_inn_kpp_uq: 'Юрлицо с таким ИНН и КПП уже есть',
  bank_accounts_number_key: 'Банковский счёт с таким номером уже есть',
  bank_accounts_registry_codes_key: 'Такой код реестра уже указан у другого банковского счёта',
  payment_categories_name_key: 'Такая категория уже есть',
  incoming_payments_dedup_key_key: 'Такая операция из выписки уже есть на этом счёте',
  outgoing_payments_dedup_key_key: 'Такая операция из выписки уже есть на этом счёте',
  bank_statements_file_sha256_key: 'Эта выписка уже загружена',
  incoming_payments_external_id_key: 'Платёж с таким номером операции уже есть на этом счёте',
  payment_registries_file_sha256_key: 'Этот файл реестра уже загружен',
  meters_serial_number_key: 'Счётчик с таким номером и видом ресурса уже есть',
  meter_readings_meter_date_key: 'Показание на эту дату уже есть',
  meter_readings_meter_period_key: 'Показание за этот месяц у счётчика уже есть. Измените его или выберите другой месяц в поле «За какой месяц»',
  services_org_kind_name_key: 'Услуга с таким названием и видом уже есть у этой организации',
  account_services_no_overlap: 'У этого счёта услуга уже назначена на пересекающийся период. Измените период существующего назначения',
  tariffs_org_name_key: 'Тариф с таким названием уже есть у этой организации',
  tariff_prices_no_overlap: 'Период пересекается с другой ценой этого тарифа. Закройте предыдущую цену датой окончания',
  service_norms_no_overlap: 'Период пересекается с другим нормативом этого дома. Закройте предыдущий норматив датой окончания',
  service_tariffs_no_overlap: 'Период пересекается с другим тарифом этой услуги. Закройте предыдущий тариф датой окончания',
  users_username_key: 'Пользователь с таким логином уже есть',
};

// Что мешает удалить запись: ключ из ответа бэкенда («has active premises») -> по-русски.
const ACTIVE_CHILDREN = {
  buildings: 'дома',
  premises: 'помещения',
  ownerships: 'записи о собственности',
  residencies: 'записи о проживании',
  accounts: 'лицевые счета',
  'account holders': 'плательщики',
  'bank accounts': 'банковские счета',
  'bank statements': 'банковские выписки',
  'payment registries': 'реестры платежей',
  'incoming payments': 'входящие платежи',
  'outgoing payments': 'исходящие платежи',
  meters: 'счётчики',
  readings: 'показания',
  tariffs: 'тарифы',
  norms: 'нормативы',
  prices: 'цены',
  'service norms': 'нормативы услуг',
  'account services': 'назначения услуг',
  services: 'услуги',
  'composite services': 'составные услуги, в которые она входит',
};

// На какую удалённую запись ссылаются при сохранении или восстановлении.
const DELETED_PARENTS = {
  organization: 'организация',
  building: 'дом',
  premises: 'помещение',
  person: 'физлицо',
  'legal entity': 'юрлицо',
  account: 'лицевой счёт',
  'related owner': 'собственник (родство)',
  'bank account': 'банковский счёт',
  'payment registry': 'реестр платежей',
  'bank statement': 'банковская выписка',
  'payment category': 'категория платежа',
  meter: 'счётчик',
  service: 'услуга',
};

const RULE_REASONS = [
  [/^condition (\d+): (.+)$/, (m) => `Условие ${m[1]}: ${translateRuleReason(m[2])}`],
  [/^values: from 1 to (\d+) required$/, 'Укажите значение'],
  [/^values: must be non-empty and shorter than (\d+) characters$/, (m) => `Значения не пустые и короче ${m[1]} символов`],
  [/^regex "(.*)": (.*)$/, (m) => `выражение «${m[1]}» неверно: ${m[2]}`],
  [/^amount "(.*)" is not a number$/, (m) => `сумма «${m[1]}» — не число`],
  [/^op (\w+) needs (\d+) value\(s\)$/, (m) => `для операции нужно значений: ${m[2]}`],
  [/^op must be one of: .*$/, 'недопустимая операция'],
  [/^field must be one of: .*$/, 'недопустимое поле'],
  [/^must contain a capture group$/, 'в выражении нужна группа захвата в скобках, например (\\d+)'],
  [/^not found or deleted$/, 'не найдено или удалено'],
  [/^must be set_category for outgoing payments$/, 'для исходящих платежей правило может только ставить категорию'],
  [/^must match direction of the request$/, 'направление правила не совпадает с направлением проверки'],
];

function translateRuleReason(reason) {
  for (const [re, text] of RULE_REASONS) {
    const m = reason.match(re);
    if (m) return typeof text === 'function' ? text(m) : text;
  }
  return translateReason(reason);
}

function translateReason(reason) {
  for (const [re, text] of REASONS) {
    const m = reason.match(re);
    if (m) return typeof text === 'function' ? text(m) : text;
  }
  return reason;
}

// Возвращает {field, message}: field задан, если ошибку можно показать у поля.
export function describeApiError(err, { action = 'save' } = {}) {
  const raw = (err instanceof ApiError || err instanceof Error) ? err.message : String(err ?? '');

  if (raw === 'invalid transfer') return { field: null, message: 'Выберите другой лицевой счёт, укажите сумму с точностью до копеек и основание.' };
  if (raw === 'payment changed during assignment' || raw === 'selection changed: payment transfer') return { field: null, message: 'Платёж изменился. Обновите список и повторите операцию.' };
  if (raw === 'payment account purpose mismatch') return { field: null, message: 'Перенос между лицевыми счетами ЖКУ и капитального ремонта запрещён.' };
  if (raw === 'transfer unavailable') return { field: null, message: 'Проверьте сумму и действующий счёт получателя в той же организации. Если платёж изменился, обновите список.' };
  if (raw.startsWith('not a valid xls file')) return { field: null, message: 'Не удалось прочитать файл УМ-31RTU: нужен файл Excel .xls' };
  if (raw.startsWith('В заголовке отчёта не найдена дата')) return { field: null, message: raw };
  if (raw.startsWith('В файле не найдена строка заголовков')) return { field: null, message: raw };
  if (raw === 'file has no water meter readings') return { field: null, message: 'В файле нет распознанных показаний воды' };
  if (raw.startsWith('header row must contain column')) return { field: null, message: 'В файле УМ-31RTU не найдены обязательные столбцы. Проверьте, что загружена исходная выгрузка устройства.' };
  if (raw === 'all readings must be from one month') return { field: null, message: 'В одной выгрузке должны быть показания только за один месяц' };
  if (raw === 'meter has an unsupported number of tariffs') return { field: null, message: 'У счётчика указано неподдерживаемое количество тарифов' };
  if (raw === 'reading is below the previous actual value and there is not enough history to calculate an average') {
    return { field: null, message: 'Показание ниже последнего фактического, а истории недостаточно для расчёта среднего. Импорт не выполнен.' };
  }
  if (raw === 'import has already been undone') return { field: null, message: 'Этот импорт уже отменён.' };
  if (raw === 'import has no readings that can be undone') return { field: null, message: 'В этом импорте нет показаний для отмены.' };
  if (raw === 'import readings were changed after loading; automatic undo is unavailable') return { field: null, message: 'Некоторые показания изменились после загрузки. Автоматическая отмена невозможна.' };
  if (raw === 'newer readings already depend on this import; automatic undo is unavailable') return { field: null, message: 'После этого импорта уже внесены более поздние показания. Сначала нужно разобраться с ними; автоматическая отмена остановлена.' };
  if (raw === 'cannot restore a reading from an undone import') return { field: null, message: 'Показание относится к отменённому импорту и не может быть восстановлено отдельно.' };
  let um31 = raw.match(/^t(\d): must not be less than previous actual reading$/);
  if (um31) return { field: null, message: `Т${um31[1]} ниже предыдущего фактического показания` };
  um31 = raw.match(/^t(\d): must not be greater than next actual reading$/);
  if (um31) return { field: null, message: `Т${um31[1]} выше следующего фактического показания` };
  um31 = raw.match(/^meter ".*" is not in service$/);
  if (um31) return { field: null, message: 'Счётчик выведен из эксплуатации или ещё не введён' };
  if (/^meter ".*" belongs to another building$/.test(raw)) return { field: null, message: 'Счётчик относится к другому дому' };
  if (/^meter ".*" not found$/.test(raw)) return { field: null, message: 'Счётчик с таким серийным номером не найден' };
  um31 = raw.match(/^A\+(\d) reading is required for this meter$/);
  if (um31) return { field: null, message: `Для счётчика не найдено показание A+${um31[1]}` };

  if (raw.startsWith('already exists: ')) {
    const constraint = raw.slice('already exists: '.length);
    return { field: null, message: CONFLICTS[constraint] || 'Такая запись уже есть' };
  }
  if (raw.startsWith('referenced or dependent record conflict')) {
    return {
      field: null,
      message: action === 'delete'
        ? 'Нельзя удалить: на запись ссылаются другие данные'
        : 'Связанная запись не найдена',
    };
  }
  if (raw === 'cannot save: premises kind is unknown or deleted') {
    return { field: null, message: 'Вид помещения не найден или удалён. Выберите другой или восстановите его в «Справочники → Виды помещений»' };
  }
  const kindRule = {
    'cannot save: premises kind does not allow residents': 'В помещениях этого вида не бывает проживающих (правило вида помещения)',
    'cannot save: premises kind allows a single owner': 'У помещения этого вида один собственник: периоды владения не должны пересекаться',
    'cannot save: premises has residents and the kind does not allow them': 'Нельзя сменить вид: у помещения есть проживающие, а в помещениях нового вида их не бывает',
    'cannot save: premises has several owners and the kind allows a single owner': 'Нельзя сменить вид: у помещения несколько собственников одновременно, а в новом виде собственник один',
    'cannot save: kind has premises with residents': 'Нельзя включить «Проживающих не бывает»: у помещений этого вида есть проживающие',
    'cannot save: kind has premises with several owners': 'Нельзя включить «Только один собственник»: у некоторых помещений этого вида несколько собственников одновременно',
  }[raw];
  if (kindRule) return { field: null, message: kindRule };
  if (raw === 'cannot save: kinship is unknown or deleted') {
    return { field: 'relation', message: 'Родство не найдено или удалено. Выберите другое или восстановите его в «Справочники → Родство»' };
  }
  let m = raw.match(/^cannot delete: has active (.+)$/);
  if (m) {
    return { field: null, message: `Нельзя удалить: есть действующие ${ACTIVE_CHILDREN[m[1]] || m[1]}. Сначала удалите их.` };
  }
  m = raw.match(/^cannot save: (.+) is deleted$/);
  if (m) {
    return { field: null, message: `Связанная запись удалена: ${DELETED_PARENTS[m[1]] || m[1]}. Сначала восстановите её.` };
  }
  if (raw === 'sum of ownership shares for the premises exceeds 1') {
    return { field: 'share_num', message: 'Сумма долей собственников превысит 1' };
  }
  if (raw === 'forbidden') return { field: null, message: 'Недостаточно прав для этого действия' };
  if (raw === 'cannot remove the last admin') return { field: null, message: 'Нельзя отключить или понизить последнего администратора' };
  if (raw === 'bank account not found') return { field: null, message: 'Банковский счёт не найден' };
  m = raw.match(/^registry file already loaded: registry (\d+)$/);
  if (m) return { field: null, message: `Этот файл уже загружен: реестр № ${m[1]}`, registryId: Number(m[1]) };
  m = raw.match(/^all (\d+) payments of the file are already loaded$/);
  if (m) return { field: null, message: `Все платежи файла (${m[1]}) уже загружены раньше` };
  m = raw.match(/^file name refers to account (\d+), but account (\d+) is selected$/);
  if (m) return { field: null, message: `В имени файла счёт ${m[1]}, а выбран ${m[2]}` };
  if (raw.startsWith('summary line (=N;...) is missing')) return { field: null, message: 'В файле нет итоговой строки: файл неполный' };
  m = raw.match(/^summary line says "(.*)" payments, the file has (\d+)$/);
  if (m) return { field: null, message: `Итоговая строка: ${m[1]} платежей, а в файле ${m[2]}` };
  if (raw.startsWith('summary line total')) return { field: null, message: 'Итоговая сумма в файле не совпадает с суммой платежей' };
  if (raw === 'file has no payments') return { field: null, message: 'В файле нет платежей' };
  m = raw.match(/^statement file already loaded: statement (\d+)$/);
  if (m) return { field: null, message: `Эта выписка уже загружена: № ${m[1]}`, statementId: Number(m[1]) };
  m = raw.match(/^all (\d+) operations of the statement are already loaded$/);
  if (m) return { field: null, message: `Все операции выписки (${m[1]}) уже загружены раньше` };
  m = raw.match(/^bank account (\d+) is not in the system$/);
  if (m) return { field: null, message: `Банковский счёт ${m[1]} не найден в системе` };
  m = raw.match(/^file name refers to account (\d+), but the statement is for account (\d+)$/);
  if (m) return { field: null, message: `В имени файла счёт ${m[1]}, а выписка по счёту ${m[2]}` };
  if (raw.startsWith('not a 1C client-bank exchange file')) return { field: null, message: 'Это не файл обмена с 1С: в начале файла нет строки 1CClientBankExchange' };
  m = raw.match(/^unsupported 1C format version "(.*)"/);
  if (m) return { field: null, message: `Версия формата 1С «${m[1]}» не поддерживается (нужна 1.03)` };
  if (raw.startsWith('unsupported or undeclared encoding') || raw === 'file declares UTF-8 but is not valid UTF-8') return { field: null, message: 'Не удалось определить кодировку файла: нужна UTF-8 (или Windows/DOS, указанная в заголовке)' };
  if (raw === 'the file has no payment documents') return { field: null, message: 'В файле нет платёжных документов' };
  if (raw.startsWith('the file lists no settlement accounts')) return { field: null, message: 'В файле не указаны расчётные счета' };
  m = raw.match(/^day totals do not match the documents \((\d+) days\): (.*)$/);
  if (m) return { field: null, message: `Итоги по дням в файле не совпадают с суммой документов (дней: ${m[1]}). Например: ${m[2]}. Файл, скорее всего, повреждён: выгрузите период из банка заново.` };
  if (raw === 'not a valid xlsx file') return { field: null, message: 'Не удалось прочитать файл: нужен xlsx (Excel)' };
  if (raw === 'sber api is not configured') return { field: null, message: 'Интеграция со Sber API не настроена на сервере' };
  if (raw === 'sber tokens are not set') return { field: null, message: 'Токены Sber API не введены: вставьте refresh_token из личного кабинета' };
  if (raw === 'sber sync is already running') return { field: null, message: 'Получение выписок уже идёт, дождитесь окончания' };
  if (raw === 'mail is not configured') return { field: null, message: 'Почта не настроена на сервере' };
  if (raw === 'mail sync is already running') return { field: null, message: 'Проверка почты уже идёт, дождитесь окончания' };
  if (raw === 'payments belong to several bank accounts') return { field: null, message: 'В одном реестре могут быть платежи только одного банковского счёта: выберите счёт в фильтре' };
  if (raw === 'no payments to export') return { field: null, message: 'Нет платежей для выгрузки: нужны платежи из выписок с лицевым счётом, ещё не выгруженные' };
  if (raw === 'organization inn must be 10 or 12 digits') return { field: null, message: 'У организации счёта не указан ИНН (10 или 12 цифр): он нужен для имени файла реестра' };
  m = raw.match(/^too many payments: at most (\d+) for export$/);
  if (m) return { field: null, message: `В выгрузке не больше ${m[1]} платежей: сузьте фильтр, например по датам` };
  m = raw.match(/^too many payments: at most (\d+) per registry$/);
  if (m) return { field: null, message: `В одном реестре не больше ${m[1]} платежей: сузьте фильтр, например по датам` };
  m = raw.match(/^selection changed: expected (\d+) payments, found (\d+)$/);
  if (m) return { field: null, message: `Список платежей изменился (было ${m[1]}, стало ${m[2]}). Закройте окно и повторите выгрузку` };
  if (raw === 'assignment run not found') return { field: null, message: 'Запуск не найден' };
  if (raw === 'assignment run is already rolled back') return { field: null, message: 'Этот запуск уже откатан' };
  if (raw === 'rule not found') return { field: null, message: 'Правило не найдено' };
  if (raw === 'building not found') return { field: null, message: 'Дом не найден' };
  if (raw === 'file has no data rows') return { field: null, message: 'В файле нет строк с данными' };
  if (raw.startsWith('not a valid xlsx file')) return { field: null, message: 'Не удалось прочитать файл: нужен xlsx (Excel)' };
  if (raw.startsWith('file contains invalid rows')) return { field: null, message: 'В файле есть ошибки, ничего не загружено' };
  // Ошибка БД при импорте: бэкенд добавляет номер строки файла.
  m = raw.match(/^row (\d+): (.+)$/);
  if (m) return { field: null, message: `Строка ${m[1]}: ${describeApiError(new Error(m[2])).message}` };
  if (GATE_ERRORS[raw]) return { field: null, message: GATE_ERRORS[raw] };
  if (RESIDENT_REQUEST_ERRORS[raw]) return { field: null, message: RESIDENT_REQUEST_ERRORS[raw] };
  if (raw === 'not found') return { field: null, message: 'Запись не найдена' };
  if (raw === 'service purpose does not match account purpose') return { field: null, message: 'Тип лицевого счёта не подходит услуге (например, услуга капремонта для счёта ЖКУ)' };
  if (raw === 'service is not available for this premises kind') return { field: null, message: 'Услуга не применяется к этому виду помещений' };
  if (raw === 'tariff does not match service organization or unit') return { field: 'tariff_id', message: 'Тариф должен быть той же организации и с той же единицей измерения, что у услуги' };
  if (raw === 'service has own tariffs') return { field: 'tariff_id', message: 'У услуги есть собственные цены (архив): тариф можно выбрать только у услуги без них' };
  if (raw === 'service uses a catalog tariff') return { field: null, message: 'Услуга берёт цену из справочника тарифов: меняйте цены в самом тарифе' };
  if (raw === 'tariff is used by water contracts') return { field: null, message: 'Тариф используется в договорах Мосводоканала. Его нельзя удалить или изменить организацию и единицу измерения' };
  if (raw === 'meter is used by water contracts') return { field: null, message: 'Счётчик используется в договоре Мосводоканала. Сначала измените состав договора; для замены прибора укажите дату окончания работы' };
  if (raw.includes('water_contracts_name_key')) return { field: 'name', message: 'Договор с таким названием уже существует' };
  if (raw === 'tariff is used by electricity contracts') return { field: null, message: 'Тариф используется в договорах Мосэнергосбыта. Его нельзя удалить или изменить организацию и единицу измерения' };
  if (raw === 'tariff is used by services') return { field: null, message: 'Организацию и единицу нельзя менять: тариф используют услуги' };
  if (raw === 'service has no norms') return { field: null, message: 'Нормативы бывают только у услуги «площадь × норматив»' };
  if (raw === 'building belongs to another organization') return { field: 'building_id', message: 'Дом принадлежит другой организации, не той, что у услуги' };
  m = raw.match(/^valid_from: the new period overlaps other assignments of the same service on (\d+) accounts$/);
  if (m) return { field: null, message: `Новый период пересекается с другим назначением этой услуги у счетов: ${m[1]}. Ничего не изменено — нажмите «Показать» и посмотрите, у кого` };
  if (raw === 'service is not active') return { field: null, message: 'Услуга выключена: её нельзя назначать' };
  if (raw === 'quantity is required for this service') return { field: 'quantity', message: 'Для этой услуги укажите количество' };
  if (raw === 'quantity must be empty for this service') return { field: 'quantity', message: 'У этой услуги количество не указывается' };
  m = raw.match(/^meter "(.*)" not found$/);
  if (m) return { field: null, message: `счётчик «${m[1]}» не найден: включите создание новых счётчиков` };
  m = raw.match(/^meter "(.*)" belongs to another premises$/);
  if (m) return { field: null, message: `счётчик «${m[1]}» установлен в другом помещении` };
  m = raw.match(/^meter "(.*)" has (\d+) tariff\(s\), the row has (\d+) reading\(s\)$/);
  if (m) return { field: null, message: `у счётчика «${m[1]}» тарифов: ${m[2]}, а в строке показаний: ${m[3]}` };
  if (raw.startsWith('header row must contain the column')) return { field: null, message: 'В первой строке файла нужен заголовок с колонкой «Квартира»' };

  const fieldError = raw.match(/^([a-z0-9_.]+): (.+)$/);
  if (fieldError) {
    // action.pattern, action.premises_id -> поле формы «action»
    const field = fieldError[1].split('.')[0];
    return { field, message: translateRuleReason(fieldError[2]) };
  }
  return { field: null, message: raw || 'Не удалось выполнить запрос' };
}

// Показывает ошибку API в форме: у поля, если оно есть в форме, иначе в баннере.
export function applyFormApiError(form, err) {
  const { field, message } = describeApiError(err);
  if (field) form.setFieldErrors({ [field]: message });
  else form.setGeneralError(message);
}

const ROW_FIELDS = {
  number: 'номер помещения',
  last_name: 'фамилия',
  first_name: 'имя',
  utilities_account: 'лицевой счёт ЖКУ',
  capital_repair_account: 'лицевой счёт капремонта',
};

const STATEMENT_ROW = [
  [/^amount "(.*)" is not valid$/, (m) => `сумма «${m[1]}» неверна`],
  [/^(?:debit|credit) date is not valid$/, 'неверная дата документа'],
  [/^neither the payer account "(.*)" nor the receiver account "(.*)" is among the file's accounts$/, (m) => `ни счёт плательщика «${m[1]}», ни счёт получателя «${m[2]}» не среди счетов файла`],
];

const REGISTRY_ROW = [
  [/^expected (\d+) fields, got (\d+)$/, (m) => `ожидалось полей: ${m[1]}, найдено: ${m[2]}`],
  [/^date "(.*)": expected dd-mm-yyyy$/, (m) => `дата «${m[1]}»: нужен формат дд-мм-гггг`],
  [/^time "(.*)": expected hh-mm-ss$/, (m) => `время «${m[1]}»: нужен формат чч-мм-сс`],
  [/^operation number is empty$/, 'нет номера операции'],
  [/^account number is empty$/, 'нет номера лицевого счёта'],
  [/^payer name is empty$/, 'нет ФИО плательщика'],
  [/^amount must be positive$/, 'сумма должна быть больше нуля'],
  [/^amount "(.*)": expected a number with at most 2 decimals$/, (m) => `сумма «${m[1]}»: нужно число не больше чем с двумя знаками после запятой`],
];

const DUPLICATES = { number: 'номер помещения', 'cadastral number': 'кадастровый номер', account: 'лицевой счёт', 'meter number': 'номер счётчика' };

const READING_ROW = [
  [/^premises number is required$/, 'не заполнен номер квартиры'],
  [/^meter number is required$/, 'не заполнен номер счётчика'],
  [/^t(\d): reading is required$/, 'не заполнено показание Т1'],
  [/^t(\d): tariffs must be filled in order$/, (m) => `показание Т${m[1]} заполнено без предыдущего тарифа`],
  [/^t(\d): "(.*)" is not a number$/, (m) => `Т${m[1]}: «${m[2]}» — не число`],
  [/^t(\d): must not be negative$/, (m) => `Т${m[1]}: показание не может быть отрицательным`],
  [/^A\+(\d): "(.*)" is not a number$/, (m) => `A+${m[1]}: «${m[2]}» — не число`],
  [/^A\+0: "(.*)" is not a number$/, (m) => `A+0: «${m[1]}» — не число`],
  [/^A\+0 or A\+1 reading is required$/, 'Не заполнено суммарное показание A+0 или тарифное A+1'],
  [/^date\/time ".*" has an unsupported format$/, 'Дата и время имеют неизвестный формат'],
  [/^meter serial number is required$/, 'не указан серийный номер счётчика'],
  [/^duplicate meter serial number \(already in row (\d+)\)$/, (m) => `серийный номер счётчика повторяется (строка ${m[1]})`],
  [/^meter ".*" is not in service$/, 'счётчик выведен из эксплуатации или ещё не введён'],
  [/^meter ".*" belongs to another building$/, 'счётчик относится к другому дому'],
  [/^meter ".*" not found$/, 'счётчик с таким серийным номером не найден'],
];

// Перевод ошибки одной строки файла импорта (message из rows[].error бэкенда).
export function describeImportRowError(message) {
  let m = message.match(/^([a-z_]+) is required$/);
  if (m) return `не заполнено: ${ROW_FIELDS[m[1]] || m[1]}`;
  m = message.match(/^area: "(.*)" is not a positive number$/);
  if (m) return `площадь «${m[1]}» — нужно число больше нуля`;
  m = message.match(/^duplicate (.+) "(.*)" \(already in row (\d+)\)$/);
  if (m) return `повтор: ${DUPLICATES[m[1]] || m[1]} «${m[2]}» уже в строке ${m[3]}`;
  for (const [re, text] of [...READING_ROW, ...REGISTRY_ROW, ...STATEMENT_ROW]) {
    const rm = message.match(re);
    if (rm) return typeof text === 'function' ? text(rm) : text;
  }
  if (message === 'utilities and capital repair accounts must differ') return 'лицевые счета ЖКУ и капремонта совпадают';
  return message;
}

// Понятный текст ошибки самой загрузки (до отчёта по файлам).
export function uploadErrorText(err) {
  if (err.status === 0) return 'Загрузка прервалась: соединение оборвано. Скорее всего, файлы слишком большие для вашего канала связи и прокси не дождался окончания загрузки. Загрузите файлы по одному или меньшими частями.';
  if (err.status === 413) return 'Слишком большой запрос: загрузите меньше файлов или архив поменьше.';
  if (err.status === 408 || err.status === 504) return 'Сервер не дождался окончания загрузки. Загрузите файлы по одному.';
  if (err.status >= 500) return 'Ошибка сервера при загрузке. Подробности в журнале сервера (logs/dom-backend.log).';
  return describeApiError(err).message;
}
