import type { NumberField } from '../scripts/numberInputs';
import { listNames, planPrice } from './display';
import { estimateSupport } from './pricing';
import type { Dataset, SupportEstimate, SupportPlan, SupportVendor } from './types';

type Data = Pick<Dataset, 'support_plans'>;

/** The calculator's state: the month's bill, the AWS accounts that share it, and the slowest answer that is good enough. */
export type SupportState = Record<'bill' | 'accounts' | 'minutes', number>;
export const SUPPORT_FIELDS: NumberField<keyof SupportState>[] = (['bill', 'accounts', 'minutes'] as const).map((key) => ({ key, id: `cs-${key}`, param: key }));
export const MAX_BILL = 10_000_000;
export const MAX_ACCOUNTS = 1_000;

/** 0 takes every plan. With a time, the answer has to come at night and on weekends too. */
export const SPEEDS: { minutes: number; label: string }[] = [
  { minutes: 60, label: '1 hour, 24/7' },
  { minutes: 30, label: '30 minutes, 24/7' },
  { minutes: 15, label: '15 minutes, 24/7' },
  { minutes: 0, label: 'No limit' },
];

export const SUPPORT_EXAMPLES: { id: string; label: string; state: SupportState }[] = [
  { id: 'start', label: '$5,000 a month', state: { bill: 5_000, accounts: 1, minutes: 60 } },
  { id: 'small', label: '$300, any answer', state: { bill: 300, accounts: 1, minutes: 0 } },
  { id: 'big', label: '$50,000 a month', state: { bill: 50_000, accounts: 1, minutes: 60 } },
  { id: 'accounts', label: '$5,000 in 20 AWS accounts', state: { bill: 5_000, accounts: 20, minutes: 60 } },
];

export interface SupportRow {
  vendor: SupportVendor;
  plan: SupportPlan;
  est: SupportEstimate;
}

export const planName = (v: SupportVendor, p: SupportPlan): string => `${v.name} ${p.name}`;

/** The plans on sale that answer fast enough, cheapest first. A database has a bill of its own, so it stays out. */
export const rankSupport = (ds: Data, s: SupportState): SupportRow[] =>
  ds.support_plans
    .filter((v) => v.bill === 'cloud')
    .flatMap((vendor) => vendor.plans.map((plan) => ({ vendor, plan })))
    .filter(({ plan }) => !plan.ended && (s.minutes === 0 || (plan.hours === 'always' && plan.urgent_minutes <= s.minutes)))
    .map((r) => ({ ...r, est: estimateSupport(r.plan, { bill_usd: s.bill, accounts: s.accounts }) }))
    .sort((a, b) => a.est.monthly_usd - b.est.monthly_usd || a.plan.urgent_minutes - b.plan.urgent_minutes || planName(a.vendor, a.plan).localeCompare(planName(b.vendor, b.plan)));

/** "30 minutes", "1 hour", "4 working hours". */
export function duration(minutes: number, working = false): string {
  const [n, unit] = minutes < 60 ? [minutes, 'minute'] : [minutes / 60, 'hour'];
  return `${n} ${working ? 'working ' : ''}${unit}${n === 1 ? '' : 's'}`;
}

/** The time of the first answer to the most urgent question, as the table shows it. */
export const supportSpeed = (p: SupportPlan): string => duration(p.urgent_minutes, p.hours === 'working');

export const supportMonth = ({ plan, est }: SupportRow): string => `${plan.at_least ? 'from ' : ''}${planPrice(est.monthly_usd)}`;

/** How the month comes about: "9% of $10,000 + 7% of $10,000." */
export const supportDetail = (r: SupportRow, s: SupportState): string => `${howItAddsUp(r, s)}${r.plan.extra ? ` ${r.plan.extra}.` : ''}`;

function howItAddsUp({ plan, est }: SupportRow, s: SupportState): string {
  if (plan.rates.length === 0) return plan.min_usd === 0 ? 'Included for every customer.' : plan.at_least ? 'The price starts here.' : 'The same price for every bill.';
  const accounts = plan.per_account ? s.accounts : 1;
  const each = accounts > 1 ? ` for each of ${accounts.toLocaleString('en-US')} accounts` : '';
  if (est.minimum) return `The minimum of ${planPrice(plan.min_usd)}${each}.`;
  const bill = s.bill / accounts;
  const parts: string[] = [];
  let from = 0;
  for (const step of plan.rates) {
    const part = Math.min(step.up_to_usd ?? Infinity, bill) - from;
    if (part > 0) parts.push(`${step.pct}% of ${planPrice(Math.round(part * 100) / 100)}`);
    from = step.up_to_usd ?? Infinity;
  }
  return `${parts.join(' + ')}${each}.`;
}

/** One sentence with the cheapest plan of each vendor that is fast enough. */
export function supportHeadline(rows: SupportRow[], s: SupportState): string {
  const groups: { month: string; names: string[] }[] = [];
  for (const r of rows.filter((x, i) => rows.findIndex((y) => y.vendor === x.vendor) === i)) {
    const month = r.est.monthly_usd === 0 ? 'nothing' : supportMonth(r);
    const same = groups.find((g) => g.month === month);
    if (same) same.names.push(r.vendor.name);
    else groups.push({ month, names: [r.vendor.name] });
  }
  const what = s.minutes === 0 ? 'answers to technical questions cost' : `an answer within ${duration(s.minutes)} at any time costs`;
  const parts = groups.map((g) => `${g.month} at ${listNames(g.names)}`);
  // A list inside a list needs another separator.
  return `With a bill of ${planPrice(s.bill)} a month, ${what} ${groups.some((g) => g.names.length > 2) ? parts.join('; ') : listNames(parts)}.`;
}

/** The price of a plan in words: "$100 a month, or 10% of the bill if that is more". */
export function planRule(p: SupportPlan): string {
  const price = p.min_usd === 0 ? 'Included' : `${p.at_least ? 'From ' : ''}${planPrice(p.min_usd)} a month${p.per_account ? ' for each account' : ''}`;
  if (p.rates.length === 0) return price;
  if (p.rates.length === 1) return `${price}, or ${p.rates[0].pct}% of the bill if that is more`;
  const short = (n: number) => (n >= 1e6 ? `$${n / 1e6}M` : `$${n / 1e3}K`);
  const steps = p.rates.map((r, i) => `${r.pct}% ${r.up_to_usd === null ? 'above that' : `${i === 0 ? 'of the first' : 'up to'} ${short(r.up_to_usd)}`}`);
  return `${price}, or this share of the bill if it is more: ${listNames(steps)}`;
}
