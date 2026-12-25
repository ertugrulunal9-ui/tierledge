import rawBundle from '../data/bundle.json';
import { esc, usd } from '../lib/display';
import { describeSales, formulaText, lemonSqueezy, PAYMENT_START, paymentCells, rankPayments, shareOf } from '../lib/payments';
import { estimatePayments } from '../lib/pricing';
import type { Dataset } from '../lib/types';
import { announce, bindNumberInputs } from './numberInputs';

const ds = rawBundle as Dataset;
const state = { ...PAYMENT_START };
const el = (id: string) => document.getElementById(id)!;

function render(): void {
  const own = estimatePayments(lemonSqueezy(ds), state);
  const rows = rankPayments(ds, state);
  el('pay-usage').textContent = describeSales(state);
  el('pay-own').textContent = `${formulaText(own)}.`;
  el('pay-total').textContent = usd(own.monthly_usd);
  el('pay-share').textContent = shareOf(own, state);
  el('pay-body').innerHTML = rows.map((r) => {
    const c = paymentCells(r, state, own.monthly_usd);
    return `<tr>
    <td><a href="#${esc(r.svc.id)}"><strong>${esc(r.svc.name)}</strong></a>${r.svc.merchant_of_record ? '' : ' <span class="badge badge-warn">You owe the tax</span>'}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num"><strong>${c.price}</strong><div class="field-note">${c.share}</div></td>
    <td class="num">${c.difference}</td>
  </tr>`;
  }).join('');
  announce('pay-status', `Cheapest merchant of record: ${rows[0].svc.name}, ${usd(rows[0].est.monthly_usd)}. Lemon Squeezy: ${usd(own.monthly_usd)}.`);
}

bindNumberInputs(state, [
  { key: 'sales', id: 'pay-sales', param: 'sales' },
  { key: 'price_usd', id: 'pay-price', param: 'price' },
  { key: 'international_pct', id: 'pay-abroad', param: 'abroad' },
  { key: 'subscription_pct', id: 'pay-subs', param: 'subs' },
  { key: 'moving', id: 'pay-moving', param: 'moving' },
], '/payment-fees/', 'pay-copy', render);
