import type { NumberField } from '../scripts/numberInputs';
import { listNames, usd } from './display';
import { estimateServer } from './toolPricing';
import { ram, specs, traffic } from './serverLists';
import type { Dataset, ServerArea, ServerEstimate, ServerList, ServerNeed } from './types';

type Lists = Pick<Dataset, 'server_lists'>;

/** Where a server can stand. The last one takes every place, also the ones outside the three areas. */
export const AREAS: { id: ServerArea | ''; name: string; label: string }[] = [
  { id: 'usa', name: 'usa', label: 'in the USA' },
  { id: 'europe', name: 'europe', label: 'in Europe' },
  { id: 'asia', name: 'asia-pacific', label: 'in Asia-Pacific' },
  { id: '', name: 'anywhere', label: 'anywhere' },
];

/** The calculator's state. `area` is a position in AREAS, `own` is 1 for processors of your own. */
export type ServerState = Record<'area' | 'memory' | 'vcpus' | 'disk' | 'out' | 'in' | 'own', number>;
export const SERVER_FIELDS: NumberField<keyof ServerState>[] = (['area', 'memory', 'vcpus', 'disk', 'out', 'in', 'own'] as const).map((key) => ({ key, id: `vp-${key}`, param: key }));
export const SERVER_SIZES = [0.5, 1, 2, 4, 8, 16, 32, 64, 128];
export const CORE_CHOICES = [1, 2, 4, 6, 8, 16, 32];
export const MAX_SERVER = { disk: 6000, out: 200_000, in: 200_000 };

const START: ServerState = { area: 0, memory: 4, vcpus: 1, disk: 0, out: 1000, in: 100, own: 0 };
export const SERVER_EXAMPLES: { id: string; label: string; state: ServerState }[] = [
  { id: 'app', label: '4 GB for an app', state: START },
  { id: 'small', label: 'Smallest server', state: { ...START, memory: 0.5, out: 100, in: 10 } },
  { id: 'big', label: '16 GB, 4 vCPUs', state: { ...START, memory: 16, vcpus: 4 } },
  { id: 'own', label: '8 GB, own processors', state: { ...START, memory: 8, own: 1 } },
  { id: 'traffic', label: '15 TB of traffic', state: { ...START, out: 15_000 } },
];

export const needOf = (s: ServerState): ServerNeed => ({ area: AREAS[s.area].id, memory_gb: s.memory, vcpus: s.vcpus, disk_gb: s.disk, dedicated: s.own === 1, out_gb: s.out, in_gb: s.in });

/** Our page with every size of the vendor. */
export const listPath = (l: Pick<ServerList, 'id' | 'service_id'>): string => (l.service_id ? `/services/${l.service_id}/#servers` : `/vps-pricing/${listSlug(l)}/`);
export const listSlug = (l: Pick<ServerList, 'id'>): string => l.id.replace(/-servers$/, '');

export interface ServerRow {
  id: string;
  vendor: string;
  href: string;
  /** Undefined when the vendor has no server like this there. */
  est: ServerEstimate | undefined;
  /** What would be cheaper, but was not on sale when we checked. Undefined when `est` itself was not on sale. */
  missed: ServerEstimate | undefined;
  detail: string;
  formula: string;
}

/** The same list as if the vendor had everything in stock. */
const inStock = (l: ServerList): ServerList => ({ ...l, servers: l.servers.map((s) => ({ ...s, available: true, prices: s.prices.map((p) => ({ ...p, sold_out: false })) })) });

function rowOf(l: ServerList, s: ServerState): ServerRow {
  const need = needOf(s);
  const est = estimateServer(l, need);
  const all = est && !est.sold_out ? estimateServer(inStock(l), need) : undefined;
  const missed = all && all.monthly_usd < est!.monthly_usd ? all : undefined;
  const row = { id: l.id, vendor: l.vendor, href: listPath(l), est, missed, formula: '' };
  if (!est) {
    // Without the traffic there may be one: then the limit is the reason.
    const size = estimateServer(l, { ...need, out_gb: 0 });
    return { ...row, detail: size ? 'The traffic it includes is less than that, and more is not for sale there.' : s.own === 1 && !l.servers.some((x) => x.dedicated) ? 'It sells no servers with processors of their own.' : `It has no such server ${AREAS[s.area].label}.` };
  }
  const server = l.servers.find((x) => x.name === est.server)!;
  const price = server.prices.find((p) => p.region === est.region)!;
  const region = l.regions.find((r) => r.id === est.region)!;
  const includes = price.included_traffic === null ? 'No limit on traffic.' : `Includes ${traffic(l, price.included_traffic)} of traffic${l.free_traffic > 0 ? `, and ${traffic(l, l.free_traffic)} for the account` : ''}.`;
  return {
    ...row,
    detail: `${est.server}: ${specs(server)}. ${region.id === 'most' ? `Same price in ${region.name}` : region.id === 'all' ? 'Same price in every location' : `In ${region.cities}`}. ${includes}${missed ? ` ${missed.server} ${missed.traffic_usd > 0 ? `would cost ${usd(missed.monthly_usd)} with this traffic, but` : `for ${usd(missed.monthly_usd)}`} was not on sale when we checked.` : ''}`,
    formula: est.traffic_usd > 0 ? `${usd(price.usd)} + ${usd(est.traffic_usd)} for traffic` : '',
  };
}

/** Every vendor for this server: on sale first, then sold out, then those without one. Cheapest first. */
export function rankServers(ds: Lists, s: ServerState): ServerRow[] {
  const group = (r: ServerRow) => (r.est === undefined ? 2 : r.est.sold_out ? 1 : 0);
  return ds.server_lists.map((l) => rowOf(l, s)).sort((a, b) => group(a) - group(b) || (a.est?.monthly_usd ?? 0) - (b.est?.monthly_usd ?? 0) || a.vendor.localeCompare(b.vendor));
}

export const serverPrice = (r: Pick<ServerRow, 'est'>): string => (r.est ? usd(r.est.monthly_usd) : 'None');

/** Lower prices than the cheapest server on sale, which nobody could buy when we checked: "$5.35 at OVHcloud". */
export function notOnSale(rows: ServerRow[]): string[] {
  const best = rows.find((r) => r.est && !r.est.sold_out)?.est!.monthly_usd ?? Infinity;
  return rows.flatMap((r) => (r.est?.sold_out ? [{ vendor: r.vendor, usd: r.est.monthly_usd }] : r.missed ? [{ vendor: r.vendor, usd: r.missed.monthly_usd }] : []))
    .filter((x) => x.usd < best).sort((a, b) => a.usd - b.usd).map((x) => `${usd(x.usd)} at ${x.vendor}`);
}

/** One sentence about the cheapest vendor, and one about lower prices that nobody can buy. */
export function serverHeadline(rows: ServerRow[], s: ServerState): string {
  const place = AREAS[s.area].label;
  const [first] = rows;
  const what = `${s.own === 1 ? 'With processors of its own, a' : 'A'} server with ${ram(s.memory)}`;
  if (!first.est || first.est.sold_out) return `We found no server like this on sale ${place}.`;
  const best = first.est.monthly_usd;
  const names = listNames(rows.filter((r) => r.est && !r.est.sold_out && r.est.monthly_usd === best).map((r) => r.vendor));
  const missed = notOnSale(rows);
  return `${what} costs least at ${names} ${place}: ${usd(best)} a month.${missed.length > 0 ? ` Not on sale when we checked: ${listNames(missed)}.` : ''}`;
}
