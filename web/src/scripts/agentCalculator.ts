import modelPrices from 'virtual:data/models';
import { AGENT_EXAMPLES, AGENT_FIELDS, agentCells, agentHeadline, agentNote, rankAgents, type AgentState } from '../lib/agents';
import { esc, modelSlug } from '../lib/display';
import { applyScheduledPrices } from '../lib/pricing';
import { announce, bindNumberInputs } from './numberInputs';

const { models } = applyScheduledPrices({ models: modelPrices }, new Date().toISOString().slice(0, 10));
const state: AgentState = { ...AGENT_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => AGENT_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = AGENT_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankAgents(models, state);
  const headline = agentHeadline(rows, state);
  el('ag-headline').textContent = headline;
  el('ag-note').textContent = agentNote(rows, state);
  el('ag-rows').innerHTML = rows.map((r) => {
    const c = agentCells(r, state);
    return `<tr>
    <td><a href="/llm/${esc(modelSlug(r.model))}/"><strong>${esc(r.model.name)}</strong></a><div class="field-note">${esc(c.detail)}</div></td>
    <td class="num">${esc(c.task)}</td>
    <td class="num${r.fits ? '' : ' words'}">${r.fits ? `<strong>${esc(c.month)}</strong>` : esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('ag-status', headline);
}

render();
const refresh = bindNumberInputs(state, AGENT_FIELDS, '/ai-agent-cost/', 'ag-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
