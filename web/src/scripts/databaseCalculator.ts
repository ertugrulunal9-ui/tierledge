import services from 'virtual:data/services';
import { DATABASE_EXAMPLES, DATABASE_FIELDS, databaseCells, databaseHeadline, rankDatabases, type DatabaseState } from '../lib/databasePrices';
import { esc, shortName } from '../lib/display';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { services };
const state: DatabaseState = { ...DATABASE_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => DATABASE_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = DATABASE_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankDatabases(ds, state);
  const headline = databaseHeadline(rows, state);
  el('db-headline').textContent = headline;
  el('db-rows').innerHTML = rows.map((r) => {
    const c = databaseCells(r, state);
    return `<tr>
    <td><a href="/services/${esc(r.svc.id)}/"><strong>${esc(shortName(r.svc.name))}</strong></a>${c.plan ? ` · ${esc(c.plan)}` : ''}<div class="field-note">${esc(c.detail)}</div>${c.formula ? `<div class="field-note mono">${esc(c.formula)}</div>` : ''}</td>
    <td class="num${r.est.fits ? '' : ' words'}">${r.est.fits ? `<strong>${esc(c.month)}</strong>` : esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('db-status', headline);
}

const refresh = bindNumberInputs(state, DATABASE_FIELDS, '/postgres-pricing/', 'db-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
