import { estimateStorage } from './pricing';
import type { Dataset, StorageEstimate, StoragePlan, StorageService, StorageUse } from './types';

/** Largest values the page prices: 1 PB, and a billion requests. */
export const STORAGE_LIMITS: StorageUse = { stored_gb: 1_000_000, egress_gb: 1_000_000, writes: 1_000_000_000, reads: 1_000_000_000 };
export const STORAGE_START: StorageUse = { stored_gb: 100, egress_gb: 500, writes: 100_000, reads: 1_000_000 };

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
      return { svc, plan, amounts: parts.join(', '), beyond: capped ? 'Needs a paid plan' : 'Billed by use' };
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
  if (!est) return 'Its policy expects you to download no more than you store';
  const advice = needsCdn(svc, usage) ? `. ${svc.vendor} asks for a CDN in front if many people download` : '';
  return `${est.plan}: ${est.formula}${advice}`;
}

/** Whether these files go to visitors although the vendor does not want to serve large audiences itself. */
export function needsCdn(svc: StorageService, usage: StorageUse): boolean {
  return svc.advises_cdn && usage.egress_gb > 0;
}
