import coding_plans from 'virtual:data/coding_plans';
import { CODING_EXAMPLES, CODING_FIELDS, codingCells, codingHeadline, rankCoding, toolName, type CodingState } from '../lib/codingPlans';
import { esc } from '../lib/display';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { coding_plans };
const state: CodingState = { ...CODING_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => CODING_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = CODING_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankCoding(ds, state);
  const headline = codingHeadline(rows, state);
  el('cg-headline').textContent = headline;
  el('cg-rows').innerHTML = rows.map((r) => {
    const c = codingCells(r, state);
    return `<tr>
    <td><a href="#${esc(r.tool.id)}">${esc(toolName(r.tool))}</a></td>
    <td data-label="Plan">${esc(c.plan)}</td>
    <td class="num" data-label="Your month"><strong>${esc(c.month)}</strong>${c.each ? `<div class="field-note">${esc(c.each)}</div>` : ''}</td>
    <td class="full" data-label="Includes">${esc(c.usage)}</td>
  </tr>`;
  }).join('');
  announce('cg-status', headline);
}

const refresh = bindNumberInputs(state, CODING_FIELDS, '/ai-coding-pricing/', 'cg-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
