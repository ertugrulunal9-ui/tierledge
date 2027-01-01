import type { NumberField } from '../scripts/numberInputs';
import { buildScenarioInputs } from './comparisons';
import { listNames, shortName, usd } from './display';
import { estimateLayer } from './pricing';
import { estimateApp } from './toolPricing';
import type { AppHost, AppUse, Dataset, StackInput } from './types';

type Data = Pick<Dataset, 'services' | 'app_hosts'>;

/** The calculator's state. Containers and servers are priced by `memory`, the other hosts by `requests`. */
export type HostingState = Record<'memory' | 'containers' | 'requests' | 'traffic' | 'people' | 'commercial' | 'soc2', number>;
export const HOSTING_FIELDS: NumberField<keyof HostingState>[] = (['memory', 'containers', 'requests', 'traffic', 'people', 'commercial', 'soc2'] as const).map((key) => ({ key, id: `ho-${key}`, param: key }));
export const MEMORY_SIZES = [0.5, 1, 2, 4, 8, 16];
export const MAX_HOSTING = { containers: 10, requests: 150_000_000, traffic: 20_000, people: 25 };

const START: HostingState = { memory: 1, containers: 1, requests: 1_000_000, traffic: 50, people: 1, commercial: 1, soc2: 0 };
export const HOSTING_EXAMPLES: { id: string; label: string; state: HostingState }[] = [
  { id: 'app', label: 'App with 1 GB of memory', state: START },
  { id: 'hobby', label: 'Hobby project', state: { ...START, memory: 0.5, requests: 100_000, traffic: 5, commercial: 0 } },
  { id: 'team', label: 'Team of 4', state: { ...START, memory: 2, containers: 2, requests: 5_000_000, traffic: 200, people: 4 } },
  { id: 'soc2', label: 'Team of 4 with SOC2', state: { ...START, memory: 2, containers: 2, requests: 5_000_000, traffic: 200, people: 4, soc2: 1 } },
  { id: 'busy', label: 'Busy app with 8 GB', state: { ...START, memory: 8, containers: 2, requests: 50_000_000, traffic: 2_000, people: 3 } },
];

/** Hosts that run your code only while a request waits. */
export const REQUEST_HOSTS = ['cloudflare', 'netlify', 'vercel'];

const REQUEST_NOTES: Record<string, { free: string; paid: string }> = {
  cloudflare: {
    free: '100,000 requests a day with 10 ms of processor time each. Static files and traffic are free. The terms ban collecting card numbers on sites that use free services.',
    paid: '10 million requests and 30 million CPU-ms a month are included. We take 7 ms for each request, as in Cloudflare\'s examples. Static files and traffic are free.',
  },
  netlify: {
    free: 'Traffic, requests and functions use up the same 300 credits a month. At 0 all your sites pause.',
    paid: 'Traffic, requests and functions use up the same credits. We take 50 GB-hours of functions for a million requests.',
  },
  vercel: {
    free: 'For non-commercial projects only: 1 million requests and 100 GB of traffic a month.',
    paid: 'Pro includes 1 million requests and 1 TB of traffic a month. Past either you need a bigger CDN tier or pay by use. We take 4 CPU-hours and 360 GB-hours of functions for a million requests.',
  },
};

/** Railway bills the processor by use. We take a tenth of one for each container. */
export const CPU_SHARE = 0.1;

export const HOST_KIND = { container: 'Container', server: 'Server you run', requests: 'By request' };

export interface HostRow {
  id: string;
  name: string;
  /** Our page about the service, or empty. */
  href: string;
  kind: keyof typeof HOST_KIND;
  /** Undefined when no plan fits. */
  usd: number | undefined;
  /** What the month is priced on. */
  plan: string;
  formula: string;
  detail: string;
}

export const memoryText = (gb: number): string => (gb < 1 ? `${gb * 1000 === 500 ? 512 : gb * 1000} MB` : `${gb.toLocaleString('en-US')} GB`);
const count = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

const toUse = (s: HostingState): AppUse => ({ memory_gb: s.memory, containers: s.containers, cpu: CPU_SHARE, egress_gb: s.traffic, people: s.people, soc2: s.soc2 === 1 });

/** The stack engine counts requests by user. A hundred for each is the smallest step it takes. */
const toInput = (s: HostingState): StackInput => ({
  ...buildScenarioInputs()[2].input,
  mau: Math.ceil(s.requests / 100), requests_per_user: 100, egress_gb: s.traffic, seats: s.people, commercial: s.commercial === 1, need_soc2: s.soc2 === 1,
});

function appRow(h: AppHost, s: HostingState): HostRow {
  const est = estimateApp(h, toUse(s));
  const row = { id: h.id, name: h.name, href: h.service_id ? `/services/${h.service_id}/` : '', kind: h.kind };
  if (!est) {
    const most = h.sizes.at(-1)?.memory_gb ?? Infinity;
    const why = s.soc2 === 1 && !h.plans.some((p) => p.soc2) ? 'None of its plans comes with a SOC2 report.'
      : most < s.memory + h.system_gb ? `Its largest size has ${memoryText(most)}.` : 'It names no price for so much traffic.';
    return { ...row, usd: undefined, plan: '', formula: '', detail: why };
  }
  const more = h.system_gb > 0 ? `The system needs about ${memoryText(h.system_gb)} of it.` : est.memory_gb > s.memory ? `The smallest size with enough memory has ${memoryText(est.memory_gb)}.` : '';
  const single = h.sizes.find((x) => x.name === est.size)?.single_copy ? (s.containers > 1 ? 'Each has to run a different program, such as web and worker.' : 'It cannot run a second copy.') : '';
  const cpu = est.cpu ? `${memoryText(est.memory_gb)} and ${est.cpu}${s.containers > 1 ? ' each' : ''}.` : `We take ${CPU_SHARE} of a processor for each container.`;
  return {
    ...row, usd: est.monthly_usd, formula: est.formula,
    plan: [h.plans.length > 1 ? `${est.plan} plan` : '', est.size].filter(Boolean).join(', '),
    detail: [cpu, more, single, h.note].filter(Boolean).join(' '),
  };
}

/** Every host for this app, cheapest first. A host without a plan for it comes last. */
export function rankHosts(ds: Data, s: HostingState): HostRow[] {
  const input = toInput(s);
  const byRequest = REQUEST_HOSTS.map((id): HostRow => {
    const svc = ds.services.find((x) => x.id === id)!;
    const est = estimateLayer(ds, svc, input);
    const row = { id, name: shortName(svc.name), href: `/services/${id}/`, kind: 'requests' as const };
    return est.fits
      ? { ...row, usd: est.monthly_usd, plan: est.selected_tier, formula: est.formula, detail: REQUEST_NOTES[id][est.selected_tier === svc.tiers[0].name ? 'free' : 'paid'] }
      : { ...row, usd: undefined, plan: '', formula: '', detail: est.cliffs[0].headline };
  });
  return [...ds.app_hosts.map((h) => appRow(h, s)), ...byRequest].sort((a, b) => (a.usd ?? Infinity) - (b.usd ?? Infinity) || a.name.localeCompare(b.name));
}

export const hostPrice = (r: Pick<HostRow, 'usd'>): string => (r.usd === undefined ? 'No plan fits' : usd(r.usd));

/** One sentence about the cheapest host of each kind. */
export function hostingHeadline(rows: HostRow[], s: HostingState): string {
  const say = (kind: HostRow['kind'], what: string) => {
    const [first] = rows.filter((r) => r.kind === kind && r.usd !== undefined);
    if (!first) return '';
    const names = listNames(rows.filter((r) => r.kind === kind && r.usd === first.usd).map((r) => r.name));
    return `${what} ${first.usd === 0 ? 'nothing' : `${usd(first.usd!)} a month`} on ${names}.`;
  };
  const one = s.containers === 1;
  return [
    say('container', one ? `A container with ${memoryText(s.memory)} costs` : `Together, ${s.containers} containers with ${memoryText(s.memory)} each cost`),
    say('server', `${one ? 'A server' : 'Servers'} for the same app cost${one ? 's' : ''}`),
    say('requests', `${count(s.requests, 'request')} ${s.requests === 1 ? 'costs' : 'cost'}`),
  ].filter(Boolean).join(' ');
}
