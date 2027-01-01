import old_versions from 'virtual:data/old_versions';
import { esc, longDate, planPrice } from '../lib/display';
import { addMonths, OLD_VERSION_FIELDS, oldVersionDates, oldVersionExamples, oldVersionHeadline, oldVersionRows, type OldVersionState } from '../lib/oldVersions';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { old_versions };
const examples = oldVersionExamples(ds);
const state: OldVersionState = { ...examples[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => examples.find((e) => e.id === b.dataset.example)!.state;
const today = new Date().toISOString().slice(0, 10);

function draw(): string {
  for (const b of buttons) {
    const active = OLD_VERSION_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = oldVersionRows(ds, state, today);
  const headline = oldVersionHeadline(rows, ds, state);
  el('ov-headline').textContent = headline;
  el('ov-until').textContent = longDate(addMonths(today, state.months));
  el('ov-rows').innerHTML = rows.map((r) => `<tr>
    <td><strong>${esc(r.offer.service)}</strong><div class="field-note">${esc(oldVersionDates(r))}</div></td>
    <td class="num"><strong>${esc(planPrice(r.month))}</strong></td>
    <td class="num">${esc(planPrice(r.est.total_usd))}</td>
  </tr>`).join('');
  return headline;
}

const refresh = bindNumberInputs(state, OLD_VERSION_FIELDS, '/database-extended-support/', 'ov-copy', () => announce('ov-status', draw()));
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
// The page was built on another day, and the sums count from today.
if (el('calculator').dataset.built !== today) draw();
