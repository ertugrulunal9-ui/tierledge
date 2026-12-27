import services from 'virtual:data/services';
import { esc, shortName } from '../lib/display';
import { EMAIL_EXAMPLES, EMAIL_FIELDS, emailCells, emailHeadline, rankEmail, type EmailState } from '../lib/emailPrices';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { services };
const state: EmailState = { ...EMAIL_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => EMAIL_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = EMAIL_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankEmail(ds, state);
  const headline = emailHeadline(rows, state);
  el('em-headline').textContent = headline;
  el('em-rows').innerHTML = rows.map((r) => {
    const c = emailCells(r, state);
    return `<tr>
    <td><a href="/services/${esc(r.svc.id)}/"><strong>${esc(shortName(r.svc.name))}</strong></a>${c.plan ? ` · ${esc(c.plan)}` : ''}<div class="field-note">${esc(c.detail)}</div>${r.est.fits ? `<div class="field-note mono">${esc(r.est.formula)}</div>` : ''}</td>
    <td class="num${r.est.fits ? '' : ' words'}">${r.est.fits ? `<strong>${esc(c.month)}</strong>` : esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('em-status', headline);
}

const refresh = bindNumberInputs(state, EMAIL_FIELDS, '/email-pricing/', 'em-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
