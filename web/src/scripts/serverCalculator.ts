import server_lists from 'virtual:data/server_lists';
import { esc } from '../lib/display';
import { rankServers, SERVER_EXAMPLES, SERVER_FIELDS, serverHeadline, serverPrice, type ServerState } from '../lib/serverPrices';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { server_lists };
const state: ServerState = { ...SERVER_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => SERVER_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = SERVER_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankServers(ds, state);
  const headline = serverHeadline(rows, state);
  el('vp-headline').textContent = headline;
  el('vp-rows').innerHTML = rows.map((r) => `<tr>
    <td><a href="${esc(r.href)}"><strong>${esc(r.vendor)}</strong></a>${r.est?.sold_out ? ' <span class="badge badge-warn">Not on sale</span>' : ''}<div class="field-note">${esc(r.detail)}</div>${r.formula ? `<div class="field-note mono">${esc(r.formula)}</div>` : ''}</td>
    <td class="num${r.est ? '' : ' words'}">${r.est && !r.est.sold_out ? `<strong>${serverPrice(r)}</strong>` : serverPrice(r)}</td>
  </tr>`).join('');
  announce('vp-status', headline);
}

const refresh = bindNumberInputs(state, SERVER_FIELDS, '/vps-pricing/', 'vp-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
