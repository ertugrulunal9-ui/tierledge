import app_hosts from 'virtual:data/app_hosts';
import services from 'virtual:data/services';
import { esc } from '../lib/display';
import { HOST_KIND, HOSTING_EXAMPLES, HOSTING_FIELDS, hostingHeadline, hostPrice, rankHosts, type HostingState } from '../lib/hostingPrices';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { services, app_hosts };
const state: HostingState = { ...HOSTING_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => HOSTING_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = HOSTING_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankHosts(ds, state);
  const headline = hostingHeadline(rows, state);
  el('ho-headline').textContent = headline;
  el('ho-rows').innerHTML = rows.map((r) => {
    const name = `<strong>${esc(r.name)}</strong>`;
    return `<tr>
    <td>${r.href ? `<a href="${esc(r.href)}">${name}</a>` : name}${r.plan ? ` · ${esc(r.plan)}` : ''} <span class="badge badge-neutral">${HOST_KIND[r.kind]}</span><div class="field-note">${esc(r.detail)}</div>${r.formula ? `<div class="field-note mono">${esc(r.formula)}</div>` : ''}</td>
    <td class="num${r.usd === undefined ? ' words' : ''}">${r.usd === undefined ? hostPrice(r) : `<strong>${hostPrice(r)}</strong>`}</td>
  </tr>`;
  }).join('');
  announce('ho-status', headline);
}

const refresh = bindNumberInputs(state, HOSTING_FIELDS, '/hosting-pricing/', 'ho-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
