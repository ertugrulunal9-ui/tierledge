import { buildScenarioInputs } from './comparisons';
import { shortName, usd } from './display';
import { priceGap } from './llm';
import { estimateLayer } from './pricing';
import type { Dataset, LayerEstimate, Service, StackInput, Tier } from './types';
import { DB_MEMORY_GB } from './urlState';

/** What a visitor runs on Heroku today. Every value is a number, so it fits in the page address. */
export interface HerokuApp {
  /** Position in the list of dyno types, from 1. */
  dyno: number;
  dynos: number;
  /** Position in the list of database plans, from 1. 0 for an app without a database. */
  plan: number;
  db_gb: number;
  egress_gb: number;
  seats: number;
}

export const HEROKU_START: HerokuApp = { dyno: 3, dynos: 2, plan: 4, db_gb: 10, egress_gb: 100, seats: 2 };
export const HEROKU_LIMITS = { dynos: 50, db_gb: 768, egress_gb: 2000, seats: 25 };

type Services = Pick<Dataset, 'services'>;
const service = (ds: Services, id: string): Service => ds.services.find((s) => s.id === id)!;
const tierOf = (svc: Service, id: string): Tier => svc.tiers.find((t) => t.id === id)!;

export interface DynoType {
  name: string;
  memoryGb: number;
  usd: number;
  /** One fee for every dyno in the account, however many run. */
  flat: boolean;
}

/** Dynos that share a CPU, as the small plans of the other hosts do. Performance dynos have their own and are not comparable by memory. */
export function dynoTypes(ds: Services): DynoType[] {
  const price = (id: string) => tierOf(service(ds, 'heroku'), id).base_usd;
  return [
    { name: 'Eco', memoryGb: 0.5, usd: price('eco'), flat: true },
    { name: 'Basic', memoryGb: 0.5, usd: price('basic'), flat: false },
    { name: 'Standard-1X', memoryGb: 0.5, usd: price('standard'), flat: false },
    { name: 'Standard-2X', memoryGb: 1, usd: price('standard') * 2, flat: false },
  ];
}

/** Fixed-price plans without a standby, up to the biggest server the other vendors publish. */
export const databasePlans = (ds: Services): Tier[] =>
  ['essential-0', 'essential-1', 'essential-2', 'standard-0', 'standard-2', 'standard-3', 'standard-4'].map((id) => tierOf(service(ds, 'heroku-postgres'), id));

/** Essential plans are counted up to this many users on every page. */
const ESSENTIAL_USERS = 10_000;
/** Process types on heroku.com/pricing. Both plans run one dyno for each. */
const ECO_PROCESSES = 2;
const BASIC_PROCESSES = 10;
/** The other pages count 0.5 GB of memory for this many users, so memory turns into users the same way. */
const USERS_PER_HALF_GB = 10_000;

export interface Move {
  host: Service;
  /** Memory asked of the database, or 0 when Heroku states none for the plan. */
  databaseGb: number;
  app: LayerEstimate;
  database?: { svc: Service; est: LayerEstimate };
  total: number;
  fits: boolean;
}

export interface HerokuMove {
  heroku: { app: number; database: number; total: number };
  memoryGb: number;
  /** Why the numbers cannot run on the chosen Heroku plans, or "". */
  problem: string;
  /** What the prices do not show about the chosen dynos, or "". */
  caution: string;
  moves: Move[];
  /** Postgres services with at least the memory of the Heroku plan, for an app that runs on another vendor. */
  databases: { svc: Service; est: LayerEstimate }[];
}

const byPrice = (a: { est: LayerEstimate }, b: { est: LayerEstimate }) => Number(b.est.fits) - Number(a.est.fits) || a.est.monthly_usd - b.est.monthly_usd;

/** The same memory and the same data on every host that keeps a server running, each with its cheapest Postgres. */
export function priceMove(ds: Services, app: HerokuApp): HerokuMove {
  const dyno = dynoTypes(ds)[app.dyno - 1];
  const plan = app.plan > 0 ? databasePlans(ds)[app.plan - 1] : undefined;
  const memoryGb = dyno.memoryGb * app.dynos;
  const base: StackInput = { ...buildScenarioInputs()[1].input, seats: app.seats, egress_gb: app.egress_gb, db_gb: app.db_gb };
  // Heroku names no charge for traffic between app and database, so none is counted elsewhere either.
  const server: StackInput = { ...base, mau: (memoryGb / 0.5) * USERS_PER_HALF_GB };
  const store: StackInput = { ...base, egress_gb: 0, mau: ESSENTIAL_USERS, db_memory_gb: plan && plan.db_memory_gb > 0 ? DB_MEMORY_GB.find((gb) => gb >= plan.db_memory_gb)! : 0 };

  const postgres = ds.services.filter((s) => s.database_engine === 'Postgres' && s.id !== 'heroku-postgres');
  const databasesFor = (hostId: string) => postgres.map((svc) => ({ svc, est: estimateLayer(ds, svc, { ...store, hosting_id: hostId }) })).sort(byPrice);
  const moves = ds.services
    .filter((s) => s.category === 'hosting' && !s.static_only && !s.bills_requests && s.id !== 'heroku')
    .map((host): Move => {
      const est = estimateLayer(ds, host, server);
      const database = plan && databasesFor(host.id)[0];
      return { host, databaseGb: store.db_memory_gb, app: est, database, total: est.monthly_usd + (database?.est.monthly_usd ?? 0), fits: est.fits && (database?.est.fits ?? true) };
    })
    .sort((a, b) => Number(b.fits) - Number(a.fits) || a.total - b.total || a.host.name.localeCompare(b.host.name));

  const herokuApp = dyno.flat ? dyno.usd : dyno.usd * app.dynos;
  const herokuDb = plan?.base_usd ?? 0;
  const problem = [
    dyno.name === 'Eco' && app.seats > 1 && 'Apps owned by a team cannot use Eco dynos, so a team starts on Basic.',
    dyno.name === 'Eco' && app.dynos > ECO_PROCESSES && 'An Eco app has at most two process types with one dyno each.',
    dyno.name === 'Basic' && app.dynos > BASIC_PROCESSES && 'A Basic app has at most ten process types with one dyno each, so this many dynos need Standard-1X.',
    plan && app.db_gb > plan.max_db_gb && `${plan.name} holds ${plan.max_db_gb} GB, so this database needs a bigger Heroku plan.`,
  ].filter(Boolean).join(' ');
  const caution = [
    dyno.name === 'Eco' && 'Eco dynos sleep after 30 minutes without traffic and share 1,000 hours a month, which is less than two dynos use when they never sleep. The other hosts are priced as always on.',
    dyno.name === 'Basic' && app.dynos > 1 && !problem && 'Basic runs one dyno per process type, so each of these dynos has to do a different job.',
  ].filter(Boolean).join(' ');
  return { heroku: { app: herokuApp, database: herokuDb, total: herokuApp + herokuDb }, memoryGb, problem, caution, moves, databases: plan ? databasesFor('') : [] };
}

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** "2 Standard-1X dynos (1 GB of memory together), Standard-0 with 10 GB of data, 100 GB of traffic and 2 people." */
export function describeApp(ds: Services, app: HerokuApp): string {
  const dyno = dynoTypes(ds)[app.dyno - 1];
  const plan = app.plan > 0 ? databasePlans(ds)[app.plan - 1] : undefined;
  return `${count(app.dynos, `${dyno.name} dyno`)} (${dyno.memoryGb * app.dynos} GB of memory${app.dynos > 1 ? ' together' : ''}), ${plan ? `${plan.name} with ${app.db_gb.toLocaleString('en-US')} GB of data` : 'no database'}, ${app.egress_gb.toLocaleString('en-US')} GB of traffic and ${count(app.seats, 'person', 'people')}.`;
}

export interface MoveRow {
  name: string;
  detail: string;
  price: string;
  difference: string;
}

/** The rows of the table, ready to print on the server and in the browser. */
export function moveRows(m: HerokuMove, serversToRun: string[]): MoveRow[] {
  return m.moves.map((x) => ({
    name: x.database ? `${shortName(x.host.name)} + ${shortName(x.database.svc.name)}` : shortName(x.host.name),
    detail: x.fits
      ? [
        `App ${usd(x.app.monthly_usd)} on ${x.app.selected_tier}.`,
        x.database && `Database ${usd(x.database.est.monthly_usd)} on ${x.database.est.selected_tier}${x.databaseGb > 0 ? `, ${x.databaseGb} GB of memory` : ''}.`,
        serversToRun.includes(x.host.id) && 'You maintain the server.',
      ].filter(Boolean).join(' ')
      : x.app.fits ? 'No Postgres plan fits these numbers.' : serversToRun.includes(x.host.id) ? 'No single server is big enough.' : `No ${shortName(x.host.name)} plan fits these numbers.`,
    price: x.fits ? usd(x.total) : 'No plan fits',
    difference: x.fits && !m.problem ? priceGap(m.heroku.total, x.total) || 'same price' : '',
  }));
}
