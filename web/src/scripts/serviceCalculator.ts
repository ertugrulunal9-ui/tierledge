import rawBundle from '../data/bundle.json';
import { shortName } from '../lib/display';
import { calcFields, calcStackUrl, calcStart, calculate } from '../lib/serviceCalculator';
import type { Dataset } from '../lib/types';
import { announce, bindNumberInputs, esc, numbersQuery } from './numberInputs';

const ds = rawBundle as Dataset;
const svc = ds.services.find((s) => s.id === document.getElementById('calculator')!.dataset.service)!;
const state = calcStart(ds, svc);
const fields = calcFields(svc);
const body = document.getElementById('calc-body')!;

function render(): void {
  const res = calculate(ds, svc, state);
  document.getElementById('calc-price')!.textContent = res.price;
  document.getElementById('calc-plan')!.textContent = res.plan;
  document.getElementById('calc-caveat')!.textContent = res.caveat;
  document.getElementById('calc-formula')!.textContent = res.est.fits ? res.est.formula : '';
  document.getElementById('calc-warnings')!.innerHTML = res.warnings.map((w) => `<li>${esc(w)}</li>`).join('');
  body.innerHTML = res.rows.map((r) => `<tr${r.own ? ' class="is-subject"' : ''}>
    <td>${r.own ? `<strong>${esc(r.name)}</strong>` : `<a href="/services/${esc(r.id)}/#calculator"><strong>${esc(r.name)}</strong></a>`}<div class="field-note">${esc(r.plan)}</div></td>
    <td class="num">${esc(r.price)}</td>
  </tr>`).join('');
  (document.getElementById('calc-stack') as HTMLAnchorElement).href = calcStackUrl(ds, svc, state);
  announce('calc-status', `${shortName(svc.name)}: ${res.price}, ${res.plan}.`);
}

// The links stay plain for search engines and take the numbers along when someone follows them.
for (const type of ['pointerdown', 'click', 'contextmenu']) {
  body.addEventListener(type, (e) => {
    const link = (e.target as Element).closest('a');
    if (link) link.search = numbersQuery(state, fields);
  });
}

bindNumberInputs(state, fields, `/services/${svc.id}/`, 'calc-copy', render);
