import { buildingsApi, servicesApi } from '../../api/resources.js';
import { client } from '../../api/client.js';
import { el } from '../../lib/dom.js';
import { formatMoney } from '../../lib/format.js';
import { describeApiError } from '../../lib/apiErrors.js';
import { renderTable } from '../../ui/table.js';

export async function accrualReportPage(container) {
  const page = el('div', { class: 'page' }, el('h1', {}, 'Начисления по услугам'));
  const output = el('div', { role: 'status' }, 'Загрузка…');
  page.append(output);
  container.replaceChildren(page);
  try {
    const [{ items: buildings }, { items: services }] = await Promise.all([
      buildingsApi.list({ limit: 200 }), servicesApi.list({ limit: 200 }),
    ]);
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    const building = el('select', { required: true }, buildings.map((item) => el('option', { value: item.id }, item.address)));
    const from = el('input', { type: 'date', required: true, value: today.slice(0, 4) + '-01-01' });
    const to = el('input', { type: 'date', required: true, value: today });
    const choices = el('div', { class: 'checkbox-group' });
    const submit = el('button', { type: 'submit', class: 'btn btn-primary' }, 'Рассчитать');
    let sequence = 0;
    function clearResult() {
      sequence++;
      submit.disabled = false;
      output.replaceChildren();
    }
    function showServices() {
      const org = buildings.find((item) => String(item.id) === building.value)?.organization_id;
      choices.replaceChildren(...services.filter((service) => service.active && service.organization_id === org).map((service) =>
        el('label', { class: 'field-checkbox-label' }, [el('input', { type: 'checkbox', value: service.id }), service.name])));
      if (!choices.children.length) choices.append(el('p', { class: 'muted' }, 'Для этого дома нет доступных услуг.'));
    }
    const form = el('form', { class: 'form', onchange: clearResult, onsubmit: async (event) => {
      event.preventDefault();
      const ids = [...choices.querySelectorAll('input:checked')].map((input) => input.value);
      if (!ids.length) {
        output.replaceChildren(el('p', { class: 'form-error' }, 'Выберите хотя бы одну услугу.'));
        return;
      }
      const current = ++sequence;
      submit.disabled = true;
      output.textContent = 'Рассчитываем начисления…';
      try {
        const report = await client.get(`/api/v1/buildings/${building.value}/accrual-report`, {
          query: { date_from: from.value, date_to: to.value, service_ids: ids.join(',') },
        });
        if (sequence !== current) return;
        output.replaceChildren(el('div', {}, [
          report.preliminary ? el('p', { class: 'text-warning' }, 'Предварительный итог. В отчёт вошли черновики или расчёты по текущим данным.') : null,
          renderTable({ rows: report.lines, columns: [
            { key: 'name', label: 'Услуга', primary: true },
            { key: 'cents', label: 'Сумма', render: (row) => row.incomplete ? `${formatMoney(row.cents / 100)} · неполный расчёт` : formatMoney(row.cents / 100) },
          ] }),
          el('p', {}, el('strong', {}, `Итого по дому: ${formatMoney(report.cents / 100)}`)),
          report.incomplete ? el('p', { class: 'form-error' }, `Неполный итог. Строк без суммы: ${report.incomplete}.`) : null,
        ]));
      } catch (error) {
        if (sequence === current) output.textContent = describeApiError(error).message;
      } finally {
        if (sequence === current) submit.disabled = false;
      }
    } }, [
      el('div', { class: 'table-toolbar' }, [
        el('label', { class: 'field' }, ['Дом', building]),
        el('label', { class: 'field' }, ['С даты', from]),
        el('label', { class: 'field' }, ['По дату', to]),
      ]),
      el('p', { class: 'muted' }, 'Расчёт включает целиком каждый месяц, которого касается выбранный период.'),
      el('fieldset', {}, [el('legend', {}, 'Услуги'), choices]),
      submit,
    ]);
    building.addEventListener('change', showServices);
    showServices();
    output.replaceChildren();
    page.insertBefore(form, output);
  } catch (error) {
    output.textContent = describeApiError(error).message;
  }
}
