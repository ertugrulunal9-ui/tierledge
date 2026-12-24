import rawBundle from '../data/bundle.json';
import { shortName, usd } from '../lib/display';
import { describeSso, rankSso, SSO_START } from '../lib/sso';
import type { Dataset } from '../lib/types';
import { announce, bindNumberInputs, esc } from './numberInputs';

const ds = rawBundle as Dataset;
const state = { ...SSO_START };

function render(): void {
  const rows = rankSso(ds, state.customers, state.users);
  document.getElementById('sso-usage')!.textContent = `${describeSso(state.customers, state.users)}.`;
  document.getElementById('sso-body')!.innerHTML = rows.map(({ svc, est }) => `<tr>
    <td><a href="/services/${esc(svc.id)}/"><strong>${esc(shortName(svc.name))}</strong></a><div class="field-note">${est ? esc(est.formula) : 'No published price at this size'}</div></td>
    <td class="num">${est ? `<strong>${usd(est.monthly_usd)}</strong>` : 'Ask sales'}</td>
    <td class="num">${est ? usd(est.monthly_usd / state.customers) : ''}</td>
  </tr>`).join('');
  const priced = rows.filter((r) => r.est);
  const last = priced[priced.length - 1];
  announce('sso-status', `From ${usd(priced[0].est!.monthly_usd)} on ${shortName(priced[0].svc.name)} to ${usd(last.est!.monthly_usd)} on ${shortName(last.svc.name)} per month.`);
}

bindNumberInputs(state, [
  { key: 'customers', id: 'sso-customers', param: 'customers' },
  { key: 'users', id: 'sso-users', param: 'users' },
], '/sso-pricing/', 'sso-copy', render);
