import redis_hosts from 'virtual:data/redis_hosts';
import { esc, planPrice } from '../lib/display';
import { REDIS_EXAMPLES, REDIS_FIELDS, redisHeadline, redisPlanText, redisRows, type RedisState } from '../lib/redisPrices';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { redis_hosts };
const state: RedisState = { ...REDIS_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => REDIS_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

const refresh = bindNumberInputs(state, REDIS_FIELDS, '/redis-pricing/', 'rd-copy', () => {
  for (const b of buttons) {
    const active = REDIS_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = redisRows(ds, state);
  const headline = redisHeadline(rows, state);
  el('rd-headline').textContent = headline;
  el('rd-rows').innerHTML = rows.map((r) => `<tr>
    <td><strong>${esc(r.host.name)}</strong>, <a href="#${esc(r.host.id)}">${esc(r.host.variant)}</a><div class="field-note">${esc(redisPlanText(r, state))}</div></td>
    <td class="num"><strong>${r.est ? esc(planPrice(r.est.monthly_usd)) : 'No plan'}</strong></td>
  </tr>`).join('');
  announce('rd-status', headline);
});
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
