import rawBundle from '../data/bundle.json';
import { esc } from '../lib/display';
import { AUDIO_EXAMPLES, AUDIO_FIELDS, audioCells, audioHeadline, audioUse, closeBadge, hourPrice, rankAudio, type AudioState } from '../lib/transcription';
import type { Dataset } from '../lib/types';
import { announce, bindNumberInputs } from './numberInputs';

const ds = rawBundle as unknown as Dataset;
const state: AudioState = { ...AUDIO_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => AUDIO_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = AUDIO_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankAudio(ds, audioUse(state));
  const headline = audioHeadline(rows, state);
  el('st-headline').textContent = headline;
  el('st-rows').innerHTML = rows.map((r) => {
    const c = audioCells(r);
    const badge = closeBadge(r.m);
    const fits = r.cost !== undefined;
    return `<tr>
    <td><strong>${esc(r.m.name)}</strong> · ${esc(r.m.provider)}${badge ? ` <span class="badge badge-cliff">${esc(badge)}</span>` : ''}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num">${esc(hourPrice(r.m))}</td>
    <td class="num${fits ? '' : ' words'}">${fits ? `<strong>${esc(c.price)}</strong>` : esc(c.price)}</td>
  </tr>`;
  }).join('');
  announce('st-status', headline);
}

const refresh = bindNumberInputs(state, AUDIO_FIELDS, '/speech-to-text-pricing/', 'st-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
// The page was built before a model in it closed.
if (el('st-rows').children.length !== rankAudio(ds, audioUse(state)).length) render();
