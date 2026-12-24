import rawBundle from '../data/bundle.json';
import { usd } from '../lib/display';
import { describeStorage, rankStorage, STORAGE_START } from '../lib/storage';
import type { Dataset } from '../lib/types';
import { announce, bindNumberInputs, esc } from './numberInputs';

const ds = rawBundle as Dataset;
const state = { ...STORAGE_START };

function render(): void {
  const rows = rankStorage(ds, state);
  document.getElementById('storage-usage')!.textContent = `${describeStorage(state)}.`;
  document.getElementById('storage-body')!.innerHTML = rows.map(({ svc, est }) => `<tr>
    <td><strong>${esc(svc.name)}</strong><div class="field-note">${esc(est.plan)}: ${esc(est.formula)}</div></td>
    <td class="num"><strong>${usd(est.monthly_usd)}</strong></td>
  </tr>`).join('');
  const last = rows[rows.length - 1];
  announce('storage-status', `From ${usd(rows[0].est.monthly_usd)} on ${rows[0].svc.name} to ${usd(last.est.monthly_usd)} on ${last.svc.name} per month.`);
}

bindNumberInputs(state, [
  { key: 'stored_gb', id: 'storage-stored', param: 'stored' },
  { key: 'egress_gb', id: 'storage-traffic', param: 'traffic' },
  { key: 'writes', id: 'storage-uploads', param: 'uploads' },
  { key: 'reads', id: 'storage-downloads', param: 'downloads' },
], '/storage-pricing/', 'storage-copy', render);
