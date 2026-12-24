import { estimateStorage } from './pricing';
import type { Dataset, StorageEstimate, StorageService, StorageUse } from './types';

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
