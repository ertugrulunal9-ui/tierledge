import { usd } from './display';
import { priceGap } from './llm';
import { estimatePayments } from './toolPricing';
import type { Dataset, PaymentEstimate, PaymentService, PaymentUse } from './types';

export const PAYMENT_START: PaymentUse = { sales: 100, price_usd: 29, international_pct: 40, subscription_pct: 100, moving: 1 };
export const PAYMENT_LIMITS = { sales: 100_000, price_usd: 5000 };

type Payments = Pick<Dataset, 'payments'>;
export const lemonSqueezy = (ds: Payments): PaymentService => ds.payments.find((s) => s.id === 'lemon-squeezy')!;

export interface PaymentRow {
  svc: PaymentService;
  est: PaymentEstimate;
}

/** Every service but Lemon Squeezy, cheapest first. Services that leave the sales tax to you come last, because they do less. */
export const rankPayments = (ds: Payments, use: PaymentUse): PaymentRow[] =>
  ds.payments
    .filter((s) => s.id !== 'lemon-squeezy')
    .map((svc) => ({ svc, est: estimatePayments(svc, use) }))
    .sort((a, b) => Number(b.svc.merchant_of_record) - Number(a.svc.merchant_of_record) || a.est.monthly_usd - b.est.monthly_usd || a.svc.name.localeCompare(b.svc.name));

const volume = (use: PaymentUse) => use.sales * use.price_usd;
/** "7.8%" of what customers paid. */
export const shareOf = (est: PaymentEstimate, use: PaymentUse): string => `${((est.monthly_usd / volume(use)) * 100).toFixed(1)}%`;

/** "100 sales of $29.00 ($2,900.00 a month), 40% with foreign cards, 100% subscriptions." */
export const describeSales = (use: PaymentUse): string =>
  `${use.sales.toLocaleString('en-US')} ${use.sales === 1 ? 'sale' : 'sales'} of ${usd(use.price_usd)} (${usd(volume(use))} a month), ${use.international_pct}% with foreign cards, ${use.subscription_pct}% subscriptions.`;

/** The formula with thousands separators. */
export const formulaText = (est: PaymentEstimate): string => est.formula.replace(/\$(\d+\.\d\d)/g, (_, n: string) => usd(Number(n)));

/** Whether subscribers of a store that moves can keep paying with the card they saved. */
export const takesCards = (s: PaymentService): boolean => s.features?.saved_cards !== 'Not yet';

/** What the browser and the server print in each row. */
export function paymentCells(row: PaymentRow, use: PaymentUse, reference: number): { detail: string; price: string; share: string; difference: string } {
  const plan = row.svc.plans.length > 1 ? `${row.est.plan} plan: ` : '';
  const offer = use.moving > 0 ? row.svc.moving_offer : null;
  const notes = [
    use.moving > 0 && use.subscription_pct > 0 && !takesCards(row.svc) && 'Saved cards do not move yet, so subscribers have to enter their card again.',
    offer?.detail,
    offer && (offer.pct_off > 0 ? `After that ${usd(estimatePayments(row.svc, { ...use, moving: 0 }).monthly_usd)}.` : 'The total does not count that.'),
    !row.svc.merchant_of_record && 'Filing the sales tax is not included.',
  ].filter(Boolean);
  return {
    detail: [`${plan}${formulaText(row.est)}.`, ...notes].join(' '),
    price: usd(row.est.monthly_usd),
    share: shareOf(row.est, use),
    difference: priceGap(reference, row.est.monthly_usd) || 'same',
  };
}

/** "5% + $0.50", or the span of a vendor with several plans. */
export function rateLabel(s: PaymentService): string {
  const label = (p: PaymentService['plans'][number]) => `${p.pct}% + ${usd(p.fixed_usd)}`;
  const last = s.plans[s.plans.length - 1];
  return s.plans.length === 1 ? label(last) : `${label(s.plans[0])}, down to ${label(last)} for $${last.monthly_usd}/mo`;
}
