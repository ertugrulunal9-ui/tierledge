import rawBundle from '../data/bundle.json';
import { BY_SERVER, esc, usd } from '../lib/display';
import { describeApp, HEROKU_START, moveRows, priceMove } from '../lib/heroku';
import type { Dataset } from '../lib/types';
import { announce, bindNumberInputs } from './numberInputs';

const ds = rawBundle as Dataset;
const state = { ...HEROKU_START };
const el = (id: string) => document.getElementById(id)!;

function render(): void {
  const move = priceMove(ds, state);
  const rows = moveRows(move, BY_SERVER);
  const own = move.problem ? 'Does not fit' : usd(move.heroku.total);
  el('hk-usage').textContent = [describeApp(ds, state), move.problem, move.caution].filter(Boolean).join(' ');
  el('hk-own').textContent = move.problem ? 'These numbers do not fit the plans you chose.' : `App ${usd(move.heroku.app)}.${state.plan > 0 ? ` Database ${usd(move.heroku.database)}.` : ''}`;
  el('hk-total').textContent = own;
  el('hk-body').innerHTML = rows.map((r) => `<tr>
    <td><strong>${esc(r.name)}</strong><div class="field-note">${esc(r.detail)}</div></td>
    <td class="num"><strong>${r.price}</strong></td>
    <td class="num">${r.difference}</td>
  </tr>`).join('');
  announce('hk-status', `${move.problem || `${own} on Heroku.`} Cheapest elsewhere: ${rows[0].name}, ${rows[0].price}.`);
}

bindNumberInputs(state, [
  { key: 'dyno', id: 'hk-dyno', param: 'dyno' },
  { key: 'dynos', id: 'hk-dynos', param: 'dynos' },
  { key: 'plan', id: 'hk-plan', param: 'plan' },
  { key: 'db_gb', id: 'hk-db', param: 'db_gb' },
  { key: 'egress_gb', id: 'hk-traffic', param: 'egress_gb' },
  { key: 'seats', id: 'hk-seats', param: 'seats' },
], '/heroku-migration/', 'hk-copy', render);
