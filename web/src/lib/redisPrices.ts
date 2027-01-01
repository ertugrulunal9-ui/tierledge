import type { NumberField } from '../scripts/numberInputs';
import { planPrice } from './display';
import { estimateRedis } from './toolPricing';
import type { Dataset, RedisEstimate, RedisHost } from './types';

type Data = Pick<Dataset, 'redis_hosts'>;

/** The calculator's state: GB of data, million commands a month, KB of a command, and 1 with a standby. */
export type RedisState = Record<'data' | 'commands' | 'size' | 'standby', number>;
export const REDIS_FIELDS: NumberField<keyof RedisState>[] = (['data', 'commands', 'size', 'standby'] as const).map((key) => ({ key, id: `rd-${key}`, param: key }));
export const MAX_REDIS = { data: 100, commands: 50_000, size: 1_000 };
/**
 * The plans of Redis Cloud and Upstash also limit the commands each second. From 0.1 KB on,
 * a month at that speed moves more than the plan's traffic, so the limit on traffic always comes first.
 */
export const MIN_SIZE = 0.1;

const START: RedisState = { data: 1, commands: 50, size: 1, standby: 0 };
export const REDIS_EXAMPLES: { id: string; label: string; state: RedisState }[] = [
  { id: 'app', label: '1 GB for an app', state: START },
  { id: 'small', label: 'Small cache', state: { data: 0.1, commands: 2, size: 1, standby: 0 } },
  { id: 'queue', label: 'Job queue that polls', state: { data: 0.1, commands: 200, size: 0.2, standby: 1 } },
  { id: 'large', label: '10 GB with a standby', state: { data: 10, commands: 500, size: 1, standby: 1 } },
];

export interface RedisRow {
  host: RedisHost;
  est: RedisEstimate | null;
}

export const redisName = (h: RedisHost): string => `${h.name}, ${h.variant}`;

/** Every offer, cheapest first. Those without a fitting plan come last. */
export function redisRows(ds: Data, s: RedisState): RedisRow[] {
  const use = { data_gb: s.data, commands_m: s.commands, command_kb: s.size, standby: s.standby === 1 };
  return ds.redis_hosts
    .map((host) => ({ host, est: estimateRedis(host, use) }))
    .sort((a, b) => (a.est?.monthly_usd ?? Infinity) - (b.est?.monthly_usd ?? Infinity));
}

const gb = (n: number): string => `${Number(n.toFixed(2)).toLocaleString('en-US')} GB`;

/** What is paid for, or why nothing fits. */
export function redisPlanText({ host, est }: RedisRow, s: RedisState): string {
  if (!est) {
    const offered = host.usage ? host.usage.pair_usd_per_gb !== null : host.plans.some((p) => p.pair_usd !== null);
    if (s.standby === 1 && !offered) return 'No standby';
    const most = host.usage ? host.usage.max_gb! : Math.max(...host.plans.map((p) => (s.standby === 1 ? (p.pair_data_gb ?? 0) : p.data_gb)));
    return s.data > most ? `The largest size here holds ${gb(most)}` : 'No plan has room for this much traffic';
  }
  if (est.plan === null) return host.usage!.left_out ? `Billed by use, and the ${host.usage!.left_out} comes on top` : 'Billed by use';
  if (host.plans.find((p) => p.name === est.plan)!.per_gb) return `${est.size_gb} GiB, ${s.standby === 1 ? 'Standard' : 'Basic'} Tier`;
  return est.holds_gb === est.size_gb ? est.plan : `${est.plan}, holds ${gb(est.holds_gb!)} of data`;
}

/** One sentence with the cheapest and the dearest offer. */
export function redisHeadline(rows: RedisRow[], s: RedisState): string {
  const priced = rows.filter((r) => r.est);
  const what = `${gb(s.data)} of data with ${s.commands.toLocaleString('en-US')} million commands a month${s.standby === 1 ? ' and a standby' : ''}`;
  if (priced.length === 0) return `${what}: no offer here fits.`;
  const text = (r: RedisRow) => `${planPrice(r.est!.monthly_usd)} at ${redisName(r.host).replace(',', '')}`;
  return priced.length === 1 ? `${what} costs ${text(priced[0])}.` : `${what} costs from ${text(priced[0])} to ${text(priced[priced.length - 1])}.`;
}
