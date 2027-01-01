import support_plans from 'virtual:data/support_plans';
import { esc } from '../lib/display';
import { planName, rankSupport, SUPPORT_EXAMPLES, SUPPORT_FIELDS, supportDetail, supportHeadline, supportMonth, supportSpeed, type SupportState } from '../lib/supportPlans';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { support_plans };
const state: SupportState = { ...SUPPORT_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => SUPPORT_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = SUPPORT_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankSupport(ds, state);
  const headline = supportHeadline(rows, state);
  el('cs-headline').textContent = headline;
  el('cs-rows').innerHTML = rows.map((r) => `<tr>
    <td><strong>${esc(planName(r.vendor, r.plan))}</strong><div class="field-note">${esc(supportDetail(r, state))}</div></td>
    <td class="num">${esc(supportSpeed(r.plan))}</td>
    <td class="num"><strong>${esc(supportMonth(r))}</strong></td>
  </tr>`).join('');
  announce('cs-status', headline);
}

const refresh = bindNumberInputs(state, SUPPORT_FIELDS, '/cloud-support-pricing/', 'cs-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
