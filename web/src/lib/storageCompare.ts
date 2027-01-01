import { latestOf } from './display';
import { estimateStorage } from './toolPricing';
import type { Dataset, StorageEstimate, StorageService, StorageUse } from './types';

/** Services a buyer would weigh against each other. Within a pair the names are in alphabetical order. */
const PAIRS: [string, string][] = [
  ['amazon-s3', 'cloudflare-r2'],
  ['amazon-s3', 'backblaze-b2'],
  ['backblaze-b2', 'cloudflare-r2'],
  ['amazon-s3', 'wasabi'],
  ['backblaze-b2', 'wasabi'],
  ['amazon-s3', 'google-cloud-storage'],
  ['amazon-s3', 'digitalocean-spaces'],
  ['amazon-s3', 'supabase-storage'],
  ['cloudflare-r2', 'vercel-blob'],
];
/** S3 can serve files itself or through Amazon's own CDN. Where files are downloaded, a comparison takes the cheaper way. */
const ALSO: Record<string, string> = { 'amazon-s3': 'amazon-s3-cloudfront' };

export interface StorageSide {
  name: string;
  options: StorageService[];
}

export interface StoragePair {
  slug: string;
  path: string;
  /** "Amazon S3 vs Cloudflare R2" */
  title: string;
  left: StorageSide;
  right: StorageSide;
  last_verified: string;
}

export function storagePairs(ds: Pick<Dataset, 'storage'>): StoragePair[] {
  const get = (id: string): StorageService => {
    const svc = ds.storage.find((s) => s.id === id);
    if (!svc) throw new Error(`A storage comparison names ${id}, which is not in the dataset`);
    return svc;
  };
  const side = (id: string): StorageSide => ({ name: get(id).name, options: [get(id), ...(ALSO[id] ? [get(ALSO[id])] : [])] });
  return PAIRS.map(([a, b]) => {
    const [left, right] = [side(a), side(b)];
    const slug = `${a}-vs-${b}`;
    return {
      slug,
      path: `/storage-pricing/${slug}/`,
      title: `${left.name} vs ${right.name}`,
      left,
      right,
      last_verified: latestOf(...[...left.options, ...right.options].map((s) => s.last_verified)),
    };
  });
}

export interface Priced { svc: StorageService; est: StorageEstimate; }

/** The cheapest way to buy this from one side, or undefined when its policy does not allow the traffic. */
export function bestOption(side: StorageSide, use: StorageUse): Priced | undefined {
  return side.options
    .filter((_, i) => i === 0 || use.egress_gb > 0)
    .flatMap((svc) => { const est = estimateStorage(svc, use); return est ? [{ svc, est }] : []; })
    .reduce<Priced | undefined>((best, o) => (best && best.est.monthly_usd <= o.est.monthly_usd ? best : o), undefined);
}

/** `unfit`: one side's policy does not expect this use, so there is no price to compare. */
export type Winner = 'left' | 'right' | 'same' | 'unfit';

export function cheaperStorage(pair: StoragePair, use: StorageUse): { who: Winner; left?: Priced; right?: Priced } {
  const [left, right] = [bestOption(pair.left, use), bestOption(pair.right, use)];
  if (!left || !right) return { who: 'unfit', left, right };
  const diff = left.est.monthly_usd - right.est.monthly_usd;
  return { who: diff === 0 ? 'same' : diff < 0 ? 'left' : 'right', left, right };
}

/** Files of 1 MB, a tenth of them uploaded in the month: what the size table and the turning points assume. */
export const megabyteFiles = (stored_gb: number, egress_gb: number): StorageUse => ({ stored_gb, egress_gb, writes: stored_gb * 100, reads: egress_gb * 1000 });

export interface TrafficRange {
  who: Winner;
  upTo: number | null;
  /** The cheaper side needs its CDN somewhere in this range. */
  throughCdn: boolean;
}
export const TRAFFIC_SCAN_GB = 100_000;

/** Who is cheaper as monthly downloads grow from nothing to 100 TB, with the turning points in GB. */
export function rangesByTraffic(pair: StoragePair, stored_gb: number): TrafficRange[] {
  const ranges: TrafficRange[] = [];
  for (let gb = 0; gb <= TRAFFIC_SCAN_GB; gb += gb < 10_000 ? 10 : 100) {
    const result = cheaperStorage(pair, megabyteFiles(stored_gb, gb));
    const { who } = result;
    const throughCdn = (who === 'left' || who === 'right') && result[who]!.svc.id !== pair[who].options[0].id;
    const last = ranges[ranges.length - 1];
    if (last?.who === who) {
      last.throughCdn ||= throughCdn;
      continue;
    }
    if (last) last.upTo = gb;
    ranges.push({ who, upTo: null, throughCdn });
  }
  return ranges;
}
