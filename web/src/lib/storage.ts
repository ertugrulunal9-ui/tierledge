import { estimateStorage } from './toolPricing';
import type { Dataset, StorageEstimate, StoragePlan, StorageService, StorageUse } from './types';

/** Largest values the page prices: 1 PB, and a billion requests. */
export const STORAGE_LIMITS: StorageUse = { stored_gb: 1_000_000, egress_gb: 1_000_000, writes: 1_000_000_000, reads: 1_000_000_000 };
export const STORAGE_START: StorageUse = { stored_gb: 100, egress_gb: 500, writes: 100_000, reads: 1_000_000 };

export interface NamedUse { name: string; use: StorageUse; }
/** Four sizes the pages compare services at. */
export const STORAGE_USES: NamedUse[] = [
  { name: 'Small app', use: { stored_gb: 10, egress_gb: 50, writes: 20_000, reads: 200_000 } },
  { name: 'Photo app', use: { stored_gb: 200, egress_gb: 1000, writes: 200_000, reads: 5_000_000 } },
  { name: 'Media site', use: { stored_gb: 1000, egress_gb: 10_000, writes: 200_000, reads: 20_000_000 } },
  { name: 'Backups', use: { stored_gb: 5000, egress_gb: 0, writes: 50_000, reads: 0 } },
];

export interface StorageRow {
  svc: StorageService;
  est: StorageEstimate | undefined;
}

/** Cheapest first. Services whose policy does not allow this much traffic come last. */
export function rankStorage(ds: Pick<Dataset, 'storage'>, usage: StorageUse): StorageRow[] {
  return ds.storage
    .map((svc) => ({ svc, est: estimateStorage(svc, usage) }))
    .sort((a, b) => (a.est?.monthly_usd ?? Infinity) - (b.est?.monthly_usd ?? Infinity) || a.svc.name.localeCompare(b.svc.name));
}

/** 500 -> "500 GB", 1000 -> "1 TB", 2500 -> "2.5 TB". */
export function gbLabel(gb: number): string {
  return gb < 1000 ? `${gb} GB` : `${(gb / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 })} TB`;
}

/** 1000000 -> "1M", 50000 -> "50,000". */
export const amount = (n: number) => (n >= 1e6 ? `${n / 1e6}M` : n.toLocaleString('en-US'));

/** What a plan includes each month: "10 GB stored", "1M uploads". */
export function includedAmounts(p: StoragePlan): string[] {
  return [
    p.included_stored_gb > 0 && `${amount(p.included_stored_gb)} GB stored`,
    p.included_egress_gb > 0 && `${amount(p.included_egress_gb)} GB${p.included_cached_gb > 0 ? ` + ${amount(p.included_cached_gb)} GB cached` : ''} traffic`,
    p.included_writes > 0 && `${amount(p.included_writes)} uploads`,
    p.included_reads + p.included_cdn_requests > 0 && `${amount(p.included_reads + p.included_cdn_requests)} downloads`,
  ].filter((part) => part !== false);
}

/** The plan whose unit prices the table shows: the first one that charges for more use. */
export const paidPlan = (s: StorageService): StoragePlan => s.plans.find((p) => !p.stops_at_included)!;
export const perGb = (n: number) => `$${Number(n.toPrecision(3))}`;
export function trafficPrice(p: StoragePlan): string {
  if (p.egress_steps.length === 0) return p.max_egress_x_stored > 0 ? 'Free up to what you store' : 'Free';
  const first = perGb(p.egress_steps[0].usd_per_gb);
  if (p.included_egress_x_stored > 0) return `Free up to ${p.included_egress_x_stored}x what you store, then ${first}`;
  return p.cached_usd_per_gb === null ? first : `${perGb(p.cached_usd_per_gb)} cached, ${first} on a cache miss`;
}
export const perMillion = (n: number) => `$${n.toFixed(Number.isInteger(n) ? 0 : 2)}`;
export const uploadPrice = (p: StoragePlan) => (p.write_usd_per_1m === 0 ? 'No fee' : perMillion(p.write_usd_per_1m));
export function downloadPrice(p: StoragePlan): string {
  if (p.cdn_request_usd_per_1m > 0) return `${perMillion(p.cdn_request_usd_per_1m)}, plus ${perMillion(p.read_usd_per_1m)} on a cache miss`;
  if (p.read_usd_per_1m === 0) return 'No fee';
  return p.cached_pct > 0 ? `${perMillion(p.read_usd_per_1m)} on a cache miss` : perMillion(p.read_usd_per_1m);
}
export function firstAmounts(p: StoragePlan): string {
  const parts = includedAmounts(p).concat(p.usage_credit_usd > 0 ? `$${p.usage_credit_usd} of usage` : []).join(', ');
  if (parts === '') return `Nothing; you pay at least $${p.minimum_usd}`;
  return p.base_usd > 0 ? `${parts} for $${p.base_usd}/mo` : `${parts} free`;
}

/** One plan as a line of plain text, for the datasheet. Steps count the GB after the included ones. */
export function planLine(p: StoragePlan): string {
  const steps = (list: StoragePlan['stored_steps']) => list.map((x) => `$${x.usd_per_gb}/GB${x.up_to_gb > 0 ? ` up to ${x.up_to_gb.toLocaleString('en-US')} GB` : ''}`).join(', then ');
  const traffic = p.egress_steps.length === 0 ? 'no charge' : steps(p.egress_steps);
  const included = includedAmounts(p);
  if (p.included_egress_x_stored > 0) included.push(`traffic up to ${p.included_egress_x_stored}x what is stored`);
  if (p.usage_credit_usd > 0) included.push(`$${p.usage_credit_usd} of usage`);
  const facts = [
    included.length > 0 && `includes ${included.join(', ')}`,
    p.stops_at_included && 'stops at the included amounts',
    !p.stops_at_included && `storage ${steps(p.stored_steps)}`,
    !p.stops_at_included && `traffic ${p.cached_usd_per_gb === null ? traffic : `$${p.cached_usd_per_gb}/GB cached, ${traffic} on a cache miss`}`,
    !p.stops_at_included && `1M uploads ${uploadPrice(p).toLowerCase()}`,
    !p.stops_at_included && `1M downloads ${downloadPrice(p).toLowerCase()}`,
    p.max_egress_gb > 0 && `allows ${amount(p.max_egress_gb)} GB of traffic and ${amount(p.max_reads)} downloads`,
    p.max_egress_x_stored > 0 && 'its policy expects no more downloads than stored data',
    p.max_stored_gb > 0 && `contact sales above ${gbLabel(p.max_stored_gb)} stored`,
    p.minimum_usd > 0 && `at least $${p.minimum_usd} a month`,
  ].filter(Boolean);
  return `${p.name} $${p.base_usd}/mo (${facts.join('; ')})`;
}

export interface FreeStorage {
  svc: StorageService;
  plan: StoragePlan;
  amounts: string;
  /** What happens to use above the free amount. */
  beyond: string;
}

/** Plans without a fee that hold files for free, largest free storage first. */
export function freeStorage(ds: Pick<Dataset, 'storage'>): FreeStorage[] {
  return ds.storage
    .flatMap((svc) => svc.plans.filter((p) => p.base_usd === 0 && p.minimum_usd === 0 && p.included_stored_gb > 0).map((plan) => {
      const capped = plan.stops_at_included || plan.max_egress_gb > 0;
      const parts = includedAmounts(plan);
      if (plan.max_egress_gb > 0) parts.push(`${amount(plan.max_egress_gb)} GB traffic`, `${amount(plan.max_reads)} downloads`);
      if (plan.included_egress_x_stored > 0) parts.push(`traffic up to ${plan.included_egress_x_stored}x what you store`);
      if (!capped && plan.egress_steps.length === 0) parts.push('all traffic');
      return { svc, plan, amounts: parts.join(', '), beyond: plan.stops_at_included ? 'Needs a paid plan' : plan.max_egress_gb > 0 ? 'Storage billed by use; more traffic needs another plan' : 'Billed by use' };
    }))
    .sort((a, b) => b.plan.included_stored_gb - a.plan.included_stored_gb || a.svc.name.localeCompare(b.svc.name));
}

const count = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

/** "100 GB stored, 500 GB downloaded in 1,000,000 downloads, and 100,000 uploads a month". */
export function describeStorage(u: StorageUse): string {
  const downloaded = u.egress_gb === 0 && u.reads === 0 ? 'nothing downloaded' : `${gbLabel(u.egress_gb)} downloaded in ${count(u.reads, 'download')}`;
  return `${gbLabel(u.stored_gb)} stored, ${downloaded}, and ${count(u.writes, 'upload')} a month`;
}

/** What a row says under the name of the service. */
export function storageDetail({ svc, est }: StorageRow, usage: StorageUse): string {
  if (!est) {
    const { max_stored_gb } = paidPlan(svc);
    return max_stored_gb > 0 && usage.stored_gb > max_stored_gb
      ? `It asks you to contact sales above ${gbLabel(max_stored_gb)} stored`
      : 'Its policy expects you to download no more than you store';
  }
  const advice = needsCdn(svc, usage) ? `. ${svc.vendor} asks for a CDN in front if many people download` : '';
  const formula = est.formula.replace(/\d{4,}(?=\.\d\d)/g, (n) => Number(n).toLocaleString('en-US'));
  return `${est.plan}: ${formula}${advice}`;
}

/** Whether these files go to visitors although the vendor does not want to serve large audiences itself. */
export function needsCdn(svc: StorageService, usage: StorageUse): boolean {
  return svc.advises_cdn && usage.egress_gb > 0;
}
