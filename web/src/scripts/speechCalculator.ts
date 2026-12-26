import rawBundle from '../data/bundle.json';
import { esc } from '../lib/display';
import { closingBadge, millionPrice, rankSpeech, SPEECH_EXAMPLES, SPEECH_FIELDS, speechCells, speechHeadline, speechUse, type SpeechState } from '../lib/speech';
import type { Dataset } from '../lib/types';
import { announce, bindNumberInputs } from './numberInputs';

const ds = rawBundle as unknown as Dataset;
const state: SpeechState = { ...SPEECH_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => SPEECH_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = SPEECH_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankSpeech(ds, speechUse(state));
  const headline = speechHeadline(rows, state);
  el('ts-headline').textContent = headline;
  el('ts-rows').innerHTML = rows.map((r) => {
    const c = speechCells(r);
    const badge = closingBadge(r.m);
    const fits = r.cost !== undefined;
    return `<tr>
    <td><strong>${esc(r.m.name)}</strong> · ${esc(r.m.provider)}${badge ? ` <span class="badge badge-cliff">${esc(badge)}</span>` : ''}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num">${esc(millionPrice(r.m, state.speed))}</td>
    <td class="num${fits ? '' : ' words'}">${fits ? `<strong>${esc(c.price)}</strong>` : esc(c.price)}</td>
  </tr>`;
  }).join('');
  announce('ts-status', headline);
}

const refresh = bindNumberInputs(state, SPEECH_FIELDS, '/text-to-speech-pricing/', 'ts-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
// The page was built before a model in it closed.
if (el('ts-rows').children.length !== rankSpeech(ds, speechUse(state)).length) render();
