import vectorStores from 'virtual:data/vector_stores';
import { esc } from '../lib/display';
import { rankVectors, VECTOR_EXAMPLES, VECTOR_FIELDS, vectorCells, vectorHeadline, type VectorState } from '../lib/vectors';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { vector_stores: vectorStores };
const state: VectorState = { ...VECTOR_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => VECTOR_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = VECTOR_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankVectors(ds, state);
  const headline = vectorHeadline(rows, state);
  el('ve-headline').textContent = headline;
  el('ve-rows').innerHTML = rows.map((r) => {
    const c = vectorCells(r, state);
    return `<tr>
    <td><strong>${esc(r.store.name)}</strong>${c.plan ? ` · ${esc(c.plan)}` : ''}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num${r.est ? '' : ' words'}">${r.est ? `<strong>${esc(c.month)}</strong>` : esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('ve-status', headline);
}

const refresh = bindNumberInputs(state, VECTOR_FIELDS, '/vector-database-pricing/', 've-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
