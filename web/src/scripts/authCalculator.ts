import services from 'virtual:data/services';
import { AUTH_EXAMPLES, AUTH_FIELDS, authCells, authHeadline, rankAuth, type AuthState } from '../lib/authPrices';
import { esc, shortName } from '../lib/display';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { services };
const state: AuthState = { ...AUTH_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => AUTH_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = AUTH_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankAuth(ds, state);
  const headline = authHeadline(rows, state);
  el('au-headline').textContent = headline;
  el('au-rows').innerHTML = rows.map((r) => {
    const c = authCells(r, state);
    return `<tr>
    <td><a href="/services/${esc(r.svc.id)}/"><strong>${esc(shortName(r.svc.name))}</strong></a>${c.plan ? ` · ${esc(c.plan)}` : ''}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num${r.est.fits ? '' : ' words'}">${r.est.fits ? `<strong>${esc(c.month)}</strong>` : esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('au-status', headline);
}

const refresh = bindNumberInputs(state, AUTH_FIELDS, '/auth-pricing/', 'au-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
