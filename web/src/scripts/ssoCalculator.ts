import rawBundle from '../data/bundle.json';
import { shortName, usd } from '../lib/display';
import { describeSso, rankSso, SSO_START } from '../lib/sso';
import type { Dataset } from '../lib/types';

const ds = rawBundle as Dataset;
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const state = { ...SSO_START };
const FIELDS: { key: keyof typeof state; id: string }[] = [
  { key: 'customers', id: 'sso-customers' },
  { key: 'users', id: 'sso-users' },
];
const COPY_LABEL = 'Copy link to this estimate';
let announceTimer: number | undefined;

/** The value held to the input's own min and max, or undefined when it is not a number. */
function parse(input: HTMLInputElement, raw: string): number | undefined {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n)) return undefined;
  return Math.min(Number(input.max), Math.max(Number(input.min), Math.round(n)));
}

const shareUrl = (): string => `${window.location.origin}/sso-pricing/?${new URLSearchParams({ customers: String(state.customers), users: String(state.users) })}`;

function render(): void {
  const rows = rankSso(ds, state.customers, state.users);
  el('sso-usage').textContent = `${describeSso(state.customers, state.users)}.`;
  el('sso-body').innerHTML = rows.map(({ svc, est }) => `<tr>
    <td><a href="/services/${esc(svc.id)}/"><strong>${esc(shortName(svc.name))}</strong></a><div class="field-note">${est ? esc(est.formula) : 'No published price at this size'}</div></td>
    <td class="num">${est ? `<strong>${usd(est.monthly_usd)}</strong>` : 'Ask sales'}</td>
    <td class="num">${est ? usd(est.monthly_usd / state.customers) : ''}</td>
  </tr>`).join('');
  // Screen readers get one short line once the user pauses, not a full table on every keystroke.
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => {
    const priced = rows.filter((r) => r.est);
    const last = priced[priced.length - 1];
    el('sso-status').textContent = `From ${usd(priced[0].est!.monthly_usd)} on ${shortName(priced[0].svc.name)} to ${usd(last.est!.monthly_usd)} on ${shortName(last.svc.name)} per month.`;
  }, 700);
}

const params = new URLSearchParams(window.location.search);
for (const f of FIELDS) {
  const input = el<HTMLInputElement>(f.id);
  state[f.key] = parse(input, params.get(f.key) ?? '') ?? state[f.key];
  input.value = String(state[f.key]);
  const apply = (n: number) => {
    if (n === state[f.key]) return;
    state[f.key] = n;
    window.history.replaceState({}, '', shareUrl());
    render();
  };
  // The box itself is tidied on blur, not while typing.
  input.addEventListener('input', () => {
    const n = parse(input, input.value);
    // Half-typed numbers can be too small, so they wait. One above the maximum is priced at the maximum.
    if (n !== undefined && (n === Number(input.value) || n === Number(input.max))) apply(n);
  });
  input.addEventListener('change', () => {
    apply(parse(input, input.value) ?? state[f.key]);
    input.value = String(state[f.key]);
  });
}

el('sso-copy').addEventListener('click', async () => {
  const btn = el('sso-copy');
  try {
    await navigator.clipboard.writeText(shareUrl());
    btn.textContent = 'Link copied';
  } catch {
    window.history.replaceState({}, '', shareUrl());
    btn.textContent = 'Copy the link from the address bar';
  }
  setTimeout(() => { btn.textContent = COPY_LABEL; }, 2000);
});

if (params.has('customers') || params.has('users')) render();
