import { buildScenarioInputs } from './comparisons';
import { listNames, planPrice, shortName, usd } from './display';
import { estimateLayer, priceLabel, soldByMemory } from './pricing';
import { rankCategory, scaledTeamInput } from './ranking';
import type { Dataset, LayerEstimate, Service, StackInput } from './types';
import { buildStackUrl, DB_MEMORY_GB, LIMITS } from './urlState';

export type CalcKey =
  | 'mau' | 'requests_per_user' | 'seats' | 'db_gb' | 'db_memory_gb' | 'egress_gb' | 'emails_per_month'
  | 'commercial' | 'need_soc2';

export interface CalcField {
  key: CalcKey;
  id: string;
  /** Name in the page address, the same as in the simulator. */
  param: string;
  label: string;
  kind: 'number' | 'memory' | 'check';
  min: number;
  max: number;
  step: number;
}

const number = (key: Exclude<CalcKey, 'db_memory_gb' | 'commercial' | 'need_soc2'>, param: string, label: string, step = 1): CalcField =>
  ({ key, id: `calc-${param}`, param, label, kind: 'number', step, min: LIMITS[key].min, max: LIMITS[key].max });
const other = (key: CalcKey, param: string, label: string, kind: 'memory' | 'check'): CalcField =>
  ({ key, id: `calc-${param}`, param, label, kind, min: 0, max: kind === 'check' ? 1 : DB_MEMORY_GB[DB_MEMORY_GB.length - 1], step: 1 });

const USERS = number('mau', 'mau', 'Monthly active users');
const REQUESTS = number('requests_per_user', 'rpu', 'Requests per user a month');
const TRAFFIC = number('egress_gb', 'egress_gb', 'Traffic a month (GB)');
const DATA = number('db_gb', 'db_gb', 'Database size (GB)', 0.1);
const MEMORY = other('db_memory_gb', 'db_mem', 'Database server memory', 'memory');
const EMAILS = number('emails_per_month', 'emails', 'Emails a month');
const CHECKS = [other('commercial', 'commercial', 'Commercial app', 'check'), other('need_soc2', 'soc2', 'Need SOC2', 'check')];

const seats = (label: string) => number('seats', 'seats', label);

/**
 * What a visitor can fill in. It is the same for every service of a kind, also where one of them ignores
 * a number, because the numbers price the others too and go along to their pages.
 */
export function calcFields(svc: Pick<Service, 'category'>): CalcField[] {
  switch (svc.category) {
    case 'hosting': return [USERS, TRAFFIC, seats('People who deploy'), REQUESTS, ...CHECKS];
    case 'database': return [USERS, DATA, TRAFFIC, seats('People with an account'), MEMORY, ...CHECKS];
    case 'email': return [EMAILS, seats('People with an account'), ...CHECKS];
    default: return [USERS, seats('People with dashboard access'), ...CHECKS];
  }
}

/** Says which of the numbers above this service does not charge for. */
export function ignoredNote(ds: Pick<Dataset, 'services'>, svc: Service): string {
  const name = shortName(svc.name);
  if (svc.category === 'hosting' && !svc.bills_requests) {
    return `Requests do not change the price of ${name}. They change the prices of ${listNames(ds.services.filter((s) => s.bills_requests).map((s) => shortName(s.name)))}.`;
  }
  if (svc.category === 'database' && !soldByMemory(svc)) return `${name} bills rows read and written, not server size. The memory setting changes the other prices.`;
  return '';
}

export type CalcState = Record<CalcKey, number>;

/** Users to start from. Sign-in is free almost everywhere at 25,000, so it starts where prices differ. */
const START_USERS: Record<string, number[]> = { auth: [100_000, 50_000] };

/**
 * The commercial team at the first size that has a price. A service that forbids commercial use is
 * priced for a project without one.
 */
export function calcStart(ds: Pick<Dataset, 'services'>, svc: Service): CalcState {
  const sizes = (START_USERS[svc.category] ?? [25_000, 10_000]).map((mau): StackInput => ({ ...scaledTeamInput(mau), commercial: allowsCommercial(svc) }));
  const inp = sizes.find((s) => estimateLayer(ds, svc, s).fits) ?? sizes[0];
  return {
    mau: inp.mau, requests_per_user: inp.requests_per_user, seats: inp.seats, db_gb: inp.db_gb, db_memory_gb: inp.db_memory_gb,
    egress_gb: inp.egress_gb, emails_per_month: inp.emails_per_month, commercial: Number(inp.commercial), need_soc2: Number(inp.need_soc2),
  };
}

const allowsCommercial = (svc: Service): boolean => svc.tiers.some((t) => t.commercial_allowed);

const toInput = (state: CalcState): StackInput => ({
  ...buildScenarioInputs()[2].input, ...state, commercial: state.commercial === 1, need_soc2: state.need_soc2 === 1,
});

export interface CalcRow {
  id: string;
  name: string;
  plan: string;
  price: string;
  own: boolean;
}

export interface CalcResult {
  est: LayerEstimate;
  price: string;
  plan: string;
  /** What the plan includes and leaves out. */
  caveat: string;
  /** Every tracked service of the same kind at this usage, cheapest first. */
  rows: CalcRow[];
  warnings: string[];
}

/** The bill for this usage, with the other services of the same kind next to it. */
export function calculate(ds: Pick<Dataset, 'services'>, svc: Service, state: CalcState): CalcResult {
  const inp = toInput(state);
  const est = estimateLayer(ds, svc, inp);
  const rows = rankCategory(ds, svc.category, inp).map((r) => ({
    id: r.svc.id,
    name: shortName(r.svc.name),
    plan: [
      r.est.fits && r.est.selected_tier,
      r.svc.static_only && (r.est.fits ? 'static sites only' : 'Static sites only'),
      r.svc.database_engine,
      r.est.fits && inp.db_memory_gb > 0 && svc.category === 'database' && !soldByMemory(r.svc) && 'bills rows, not server size',
    ].filter(Boolean).join(', '),
    price: priceLabel(r.est),
    own: r.svc.id === svc.id,
  }));
  return { est, price: priceLabel(est), plan: est.fits ? est.selected_tier : est.cliffs[0].headline, caveat: est.fits ? est.caveat : '', rows, warnings: est.fits ? est.cliffs.map((c) => c.headline) : [] };
}

const STACK_KEY: Record<string, 'hosting_id' | 'database_id' | 'auth_id' | 'email_id'> = {
  hosting: 'hosting_id', database: 'database_id', auth: 'auth_id', email: 'email_id',
};

/** The simulator with this service and the numbers typed here. */
export function calcStackUrl(ds: Pick<Dataset, 'presets'>, svc: Service, state: CalcState): string {
  const typed = Object.fromEntries(calcFields(svc).map((f) => [f.key, f.kind === 'check' ? state[f.key] === 1 : state[f.key]]));
  return buildStackUrl({ ...typed, [STACK_KEY[svc.category]]: svc.id }, ds.presets[0]);
}

const USER_SIZES = [1_000, 10_000, 50_000, 100_000, 200_000];
const EMAIL_SIZES = [1_000, 10_000, 50_000, 100_000, 500_000];

export interface GrowthRow {
  size: number;
  /** What the size stands for besides users, such as "80 GB of traffic". */
  usage: string;
  est: LayerEstimate;
  /** The bill of a team, where more people in the account cost more. */
  team?: LayerEstimate;
}

export interface Growth {
  unit: 'users' | 'emails a month';
  /** "a commercial app with 3 developers". */
  who: string;
  /** People in the bill of a team. */
  seats: number;
  rows: GrowthRow[];
}

const gb = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} GB`;

/** The bill at five sizes, with traffic and data growing in proportion to users. Email plans are priced for one person first. */
export function growth(ds: Pick<Dataset, 'services'>, svc: Service): Growth {
  const commercial = allowsCommercial(svc);
  const byEmail = svc.category === 'email';
  const seats = buildScenarioInputs()[2].input.seats;
  const rows = (byEmail ? EMAIL_SIZES : USER_SIZES).map((size) => {
    const inp: StackInput = byEmail
      ? { ...buildScenarioInputs()[2].input, emails_per_month: size, commercial, seats: 1 }
      : { ...scaledTeamInput(size), commercial };
    const usage = svc.category === 'hosting'
      ? `${gb(inp.egress_gb)} of traffic`
      : svc.category === 'database' ? `${gb(inp.db_gb)} of data and ${gb(inp.egress_gb)} of traffic` : '';
    const est = estimateLayer(ds, svc, inp);
    const team = estimateLayer(ds, svc, { ...inp, seats });
    return { size, usage, est, team: byEmail && team.fits && team.monthly_usd > est.monthly_usd ? team : undefined };
  });
  const who = byEmail ? 'one person in the account' : `${seats} developers`;
  return { unit: byEmail ? 'emails a month' : 'users', who: `a ${commercial ? 'commercial app' : 'non-commercial project'} with ${who}`, seats, rows };
}

const count = (n: number) => n.toLocaleString('en-US');

/** The one price of every size, or undefined when the bill changes with size. */
export function flatPrice(g: Growth): string | undefined {
  const [first, ...rest] = g.rows;
  return first.est.fits && g.rows.every((r) => !r.team) && rest.every((r) => r.est.fits && r.est.monthly_usd === first.est.monthly_usd) ? planPrice(first.est.monthly_usd) : undefined;
}

/** Question and answer about a large size, for the page and for search results. */
export function growthFaq(svc: Service, g: Growth): { q: string; a: string } {
  const name = shortName(svc.name);
  const [small, main, large] = [g.rows[1], g.rows[3], g.rows[4]];
  const q = `How much ${/ Droplets$|& Pages$/.test(name) ? 'do' : 'does'} ${name} cost for ${count(main.size)} ${g.unit}?`;
  const flat = flatPrice(g);
  if (flat) return { q, a: `${flat} a month, as at every size we price from ${count(g.rows[0].size)} to ${count(large.size)} ${g.unit}. ${main.est.caveat}` };
  const price = (r: GrowthRow) => (r.est.monthly_usd === 0 ? 'nothing' : usd(r.est.monthly_usd));
  if (!main.est.fits) {
    const last = g.rows.filter((r) => r.est.fits).pop();
    return { q, a: `No published plan covers that size${main.usage && ` with ${main.usage}`}.${last ? ` The largest size in our table with a price is ${count(last.size)} ${g.unit}: ${last.est.monthly_usd > 0 ? `${usd(last.est.monthly_usd)} a month` : 'free'} for ${g.who}.` : ''}` };
  }
  const bill = main.est.monthly_usd === 0 ? 'Nothing' : `${usd(main.est.monthly_usd)} a month`;
  const big = large.est.fits ? `${count(large.size)} cost ${price(large)}` : `no published plan covers ${count(large.size)}`;
  const team = [small, main].filter((r) => r.team);
  const same = team.length === 2 && small.team!.monthly_usd === main.team!.monthly_usd;
  const more = team.length === 0 ? '' : ` With ${g.seats} people${same ? ',' : ''} ${same ? `${listNames(team.map((r) => count(r.size)))} both cost ${usd(main.team!.monthly_usd)}` : `it is ${listNames(team.map((r) => `${usd(r.team!.monthly_usd)} for ${count(r.size)}`))}`}.`;
  return { q, a: `${bill} on ${main.est.selected_tier.endsWith(' plan') ? 'the ' : ''}${main.est.selected_tier}, for ${g.who}${main.usage && `${main.usage.includes(' and ') ? ',' : ' and'} ${main.usage}`}. ${count(small.size)} ${g.unit} cost ${price(small)}, and ${big}.${more} ${main.est.caveat}` };
}
