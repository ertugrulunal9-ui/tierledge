import sandboxes from 'virtual:data/sandboxes';
import { esc } from '../lib/display';
import { rankSandboxes, SANDBOX_EXAMPLES, SANDBOX_FIELDS, sandboxCells, sandboxHeadline, type SandboxState } from '../lib/sandboxes';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { sandboxes };
const state: SandboxState = { ...SANDBOX_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => SANDBOX_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = SANDBOX_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankSandboxes(ds, state);
  const headline = sandboxHeadline(rows, state);
  el('sb-headline').textContent = headline;
  el('sb-rows').innerHTML = rows.map((r) => {
    const c = sandboxCells(r, state);
    return `<tr>
    <td><strong>${esc(r.box.name)}</strong>${c.plan ? ` · ${esc(c.plan)}` : ''}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num">${esc(c.hour)}</td>
    <td class="num${r.est ? '' : ' words'}">${r.est ? `<strong>${esc(c.month)}</strong>` : esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('sb-status', headline);
}

const refresh = bindNumberInputs(state, SANDBOX_FIELDS, '/sandbox-pricing/', 'sb-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
