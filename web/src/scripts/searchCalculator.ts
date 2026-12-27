import search_apis from 'virtual:data/search_apis';
import { esc } from '../lib/display';
import { googleNote, rankSearches, SEARCH_EXAMPLES, SEARCH_FIELDS, searchCells, searchHeadline, type SearchState } from '../lib/searchApis';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { search_apis };
const today = new Date().toISOString().slice(0, 10);
const state: SearchState = { ...SEARCH_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => SEARCH_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = SEARCH_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankSearches(ds, state);
  const headline = searchHeadline(rows, state);
  el('sa-headline').textContent = headline;
  el('sa-google-note').textContent = googleNote(ds, state, today);
  el('sa-rows').innerHTML = rows.map((r) => {
    const c = searchCells(r, state);
    return `<tr>
    <td><strong>${esc(r.api.name)}</strong>${c.plan ? ` · ${esc(c.plan)}` : ''}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num">${esc(c.each)}</td>
    <td class="num${r.est ? '' : ' words'}">${r.est ? `<strong>${esc(c.month)}</strong>` : esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('sa-status', headline);
}

const refresh = bindNumberInputs(state, SEARCH_FIELDS, '/search-api-pricing/', 'sa-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
