import embeddings from 'virtual:data/embeddings';
import { esc } from '../lib/display';
import { EMBEDDING_EXAMPLES, EMBEDDING_FIELDS, embeddingBadge, embeddingCells, embeddingHeadline, embeddingPrice, rankEmbeddings, type EmbeddingState } from '../lib/embeddings';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { embeddings };
const state: EmbeddingState = { ...EMBEDDING_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => EMBEDDING_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = EMBEDDING_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankEmbeddings(ds, state);
  const headline = embeddingHeadline(rows, state);
  el('em-headline').textContent = headline;
  el('em-rows').innerHTML = rows.map((r) => {
    const c = embeddingCells(r, state);
    const badge = embeddingBadge(r.m);
    return `<tr>
    <td><strong>${esc(r.m.name)}</strong> · ${esc(r.m.provider)}${badge ? ` <span class="badge badge-cliff">${esc(badge)}</span>` : ''}${c.warning ? ` <span class="badge badge-cliff">${esc(c.warning)}</span>` : ''}${c.noBatch ? ' <span class="badge badge-neutral">No batch price</span>' : ''}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num" data-label="1M tokens">${esc(embeddingPrice(r.m))}</td>
    <td class="num" data-label="Load once"><strong>${esc(c.once)}</strong></td>
    <td class="num" data-label="Each month">${esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('em-status', headline);
}

const refresh = bindNumberInputs(state, EMBEDDING_FIELDS, '/embedding-pricing/', 'em-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
// The page was built before a model in it closed.
if (el('em-rows').children.length !== rankEmbeddings(ds, state).length) render();
