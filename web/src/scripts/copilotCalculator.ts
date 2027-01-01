import copilot from 'virtual:data/copilot';
import models from 'virtual:data/models';
import olderModels from 'virtual:data/older_models';
import { apiNote, COPILOT_FIELDS, COPILOT_TASKS, copilotStart, describeMonth, modelRows, planRows } from '../lib/copilot';
import { esc } from '../lib/display';
import { applyScheduledPrices } from '../lib/pricing';
import type { CopilotPlan } from '../lib/types';
import { announce, bindNumberInputs } from './numberInputs';

const ds = applyScheduledPrices({ copilot, models, older_models: olderModels }, new Date().toISOString().slice(0, 10));
const rules = ds.copilot;
const state = copilotStart(rules);
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-task]')];
const task = (b: HTMLButtonElement) => COPILOT_TASKS.find((t) => t.id === b.dataset.task)!;

function drawPlans(body: string, soldTo: CopilotPlan['sold_to']): string {
  const rows = planRows(rules, soldTo, state);
  el(body).innerHTML = rows.map((r) => `<tr>
    <td><strong>${esc(r.plan.name)}</strong><div class="field-note">${esc([r.detail, r.plan.note].filter(Boolean).join(' '))}</div></td>
    <td class="num${r.cheapest ? ' cheapest' : ''}"><strong>${r.price}</strong></td>
  </tr>`).join('');
  return rows[0].cheapest ? `${rows[0].plan.name} at ${rows[0].price}` : 'none offers this model';
}

function render(): void {
  for (const b of buttons) {
    const t = task(b);
    const active = t.calls === state.calls && t.input_tokens === state.input_tokens && t.cached_pct === state.cached_pct && t.output_tokens === state.output_tokens;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  el('cp-month').textContent = describeMonth(rules, state);
  el('cp-api').textContent = apiNote(ds, state);
  const own = drawPlans('cp-person', 'person');
  const seat = drawPlans('cp-seat', 'seat');
  el('cp-models').innerHTML = modelRows(rules, state).map((r) => `<tr${r.own ? ' class="is-subject"' : ''}>
    <td><strong>${esc(r.model.name)}</strong><div class="field-note">${esc([r.model.vendor, r.model.note].filter(Boolean).join('. '))}</div></td>
    <td class="num">${r.credits}</td>${r.tasks.map((n) => `
    <td class="num">${n}</td>`).join('')}
  </tr>`).join('');
  announce('cp-status', `Cheapest plan of your own: ${own}. Cheapest company plan: ${seat}.`);
}

const refresh = bindNumberInputs(state, [{ key: 'model', id: 'cp-model', param: 'model' }, ...COPILOT_FIELDS], '/github-copilot-credits/', 'cp-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    const { calls, input_tokens, cached_pct, output_tokens } = task(b);
    Object.assign(state, { calls, input_tokens, cached_pct, output_tokens });
    refresh();
  });
}
