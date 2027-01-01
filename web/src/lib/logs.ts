import { usd } from './display';
import { estimateLogs, logGb } from './toolPricing';
import type { Dataset, LogEstimate, LogRule, LogUse } from './types';

export const LOG_START: LogUse = { requests: 10_000_000, kb_per_request: 4, events_per_request: 2, errors: 20_000 };
export const LOG_LIMITS: LogUse = { requests: 1_000_000_000, kb_per_request: 100, events_per_request: 20, errors: 100_000_000 };

export interface LogRow {
  rule: LogRule;
  est: LogEstimate;
}

/** A plan with a price for logs, events or errors. The others take them for nothing. */
export const billsLogs = (rule: LogRule): boolean =>
  rule.plans.some((p) => p.usd_per_1m_events > 0 || [...p.gb_steps, ...p.gb_month_steps, ...p.error_steps].some((s) => s.usd > 0));

export const logRules = (ds: Pick<Dataset, 'log_costs'>, serviceId: string): LogRule[] => ds.log_costs.filter((r) => r.service_id === serviceId);

/** Cheapest first. Every vendor has a plan without a limit, so all of them have a price. */
export const rankLogs = (ds: Pick<Dataset, 'log_costs'>, kind: LogRule['kind'], use: LogUse): LogRow[] =>
  ds.log_costs
    .filter((r) => r.kind === kind)
    .map((rule) => ({ rule, est: estimateLogs(rule, use)! }))
    .sort((a, b) => a.est.monthly_usd - b.est.monthly_usd || Number(billsLogs(a.rule)) - Number(billsLogs(b.rule)) || a.rule.name.localeCompare(b.rule.name));

/** GB a month before the first dollar, or undefined where the volume is not billed. */
export function freeGb(rule: LogRule): number | undefined {
  const free = rule.plans.filter((p) => p.base_usd === 0).flatMap((p) => [
    ...p.gb_steps.slice(0, 1).map((s) => s.up_to),
    ...p.gb_month_steps.slice(0, 1).map((s) => (s.up_to * 30) / p.kept_days),
  ]);
  return free.length > 0 ? Math.min(...free) : undefined;
}

/** Errors a month before the first dollar, or undefined where errors are not billed. */
export const freeErrors = (rule: LogRule): number | undefined => rule.plans.find((p) => p.base_usd === 0)?.error_steps[0]?.up_to;

export const count = (n: number): string => n.toLocaleString('en-US');
/** "1.5 billion", "10 million", "20,000". */
export function amount(n: number): string {
  const millions = Math.round(n / 10_000) / 100;
  if (millions >= 1000) return `${count(Math.round(n / 10_000_000) / 100)} billion`;
  return n >= 1_000_000 ? `${count(millions)} million` : count(Math.round(n));
}
const some = (n: number, noun: string): string => `${amount(n)} ${noun}${n === 1 ? '' : 's'}`;
export const gb = (n: number): string => n > 0 && n < 0.01 ? 'under 0.01 GB' : `${count(n < 10 ? Math.round(n * 100) / 100 : Math.round(n))} GB`;

export function describeLogs(use: LogUse): string {
  const [each, make] = use.requests === 1 ? ['', 'makes'] : [' each', 'make'];
  return `${some(use.requests, 'request')} with ${use.kb_per_request} KB of logs${each} ${make} ${gb(logGb(use))} a month. With ${some(use.events_per_request, 'event')}${each}, Vercel counts ${some(use.requests * use.events_per_request, 'event')}.`;
}

/** What the browser and the server print in each row. */
export function logCells(row: LogRow): { plan: string; detail: string; price: string; free: string } {
  const { rule, est } = row;
  const [volume, errors] = [freeGb(rule), freeErrors(rule)];
  const free = [volume === undefined ? '' : gb(volume), errors === undefined ? '' : `${count(errors)} errors`].filter(Boolean).join(', ');
  const formula = est.formula ? `${est.formula[0].toUpperCase()}${est.formula.slice(1)}.` : '';
  return {
    plan: est.plan,
    detail: [
      rule.not_yet ? `${rule.not_yet}.` : '',
      formula || (billsLogs(rule) ? (free ? 'Inside the free amount.' : 'Nothing to bill.') : rule.not_yet ? '' : 'Part of the plan.'),
      rule.kept ? `Kept: ${rule.kept[0].toLowerCase()}${rule.kept.slice(1)}.` : '',
    ].filter(Boolean).join(' '),
    price: usd(est.monthly_usd),
    free: free || (billsLogs(rule) ? 'Nothing' : 'Not billed'),
  };
}
