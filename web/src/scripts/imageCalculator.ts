import imageGeneration from 'virtual:data/image_generation';
import { esc } from '../lib/display';
import { IMAGE_EXAMPLES, IMAGE_FIELDS, imageBadge, imageCells, imageHeadline, imageLabel, imageUse, rankImages, type ImageState } from '../lib/images';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { image_generation: imageGeneration };
const state: ImageState = { ...IMAGE_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => IMAGE_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = IMAGE_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankImages(ds, imageUse(state));
  const headline = imageHeadline(rows, state);
  el('im-headline').textContent = headline;
  el('im-rows').innerHTML = rows.map((r) => {
    const c = imageCells(r, state);
    const badge = imageBadge(r.m);
    const fits = r.cost !== undefined;
    return `<tr>
    <td><strong>${esc(imageLabel(r.m))}</strong> · ${esc(r.m.provider)}${badge ? ` <span class="badge badge-cliff">${esc(badge)}</span>` : ''}${c.noBatch ? ' <span class="badge badge-neutral">No batch price</span>' : ''}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num">${esc(c.each)}</td>
    <td class="num${fits ? '' : ' words'}">${fits ? `<strong>${esc(c.month)}</strong>` : esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('im-status', headline);
}

const refresh = bindNumberInputs(state, IMAGE_FIELDS, '/image-generation-pricing/', 'im-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
// The page was built before a model in it closed.
if (el('im-rows').children.length !== rankImages(ds, imageUse(state)).length) render();
