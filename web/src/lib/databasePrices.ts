import type { NumberField } from '../scripts/numberInputs';
import { buildScenarioInputs } from './comparisons';
import { listNames, shortName, usd } from './display';
import { soldByMemory } from './pricing';
import { rankCategory, type RankedService } from './ranking';
import type { Dataset, StackInput } from './types';

type Data = Pick<Dataset, 'services'>;

/** The calculator's state. `memory` 0 means the smallest server that fits. */
export type DatabaseState = Record<'data' | 'memory' | 'traffic' | 'users' | 'seats' | 'soc2' | 'postgres', number>;
export const DATABASE_FIELDS: NumberField<keyof DatabaseState>[] = (['data', 'memory', 'traffic', 'users', 'seats', 'soc2', 'postgres'] as const).map((key) => ({ key, id: `db-${key}`, param: key }));
export const MAX_DATABASE = { data: 3_000, traffic: 100_000, users: 1_000_000, seats: 20 };

const START: DatabaseState = { data: 10, memory: 2, traffic: 20, users: 20_000, seats: 3, soc2: 0, postgres: 1 };
export const DATABASE_EXAMPLES: { id: string; label: string; state: DatabaseState }[] = [
  { id: 'app', label: 'App with 2 GB of memory', state: START },
  { id: 'small', label: 'Small side project', state: { data: 0.5, memory: 0, traffic: 2, users: 500, seats: 1, soc2: 0, postgres: 1 } },
  { id: 'busy', label: 'Busy app with 8 GB', state: { ...START, data: 50, memory: 8, traffic: 100, users: 100_000 } },
  { id: 'soc2', label: '8 GB with a SOC2 report', state: { ...START, data: 50, memory: 8, traffic: 100, users: 100_000, soc2: 1 } },
  { id: 'big', label: '500 GB of data', state: { ...START, data: 500, memory: 16, traffic: 200, users: 100_000 } },
];

export const databaseInput = (s: DatabaseState): StackInput => ({
  ...buildScenarioInputs()[2].input,
  mau: s.users, seats: s.seats, db_gb: s.data, db_memory_gb: s.memory, egress_gb: s.traffic, commercial: true, need_soc2: s.soc2 === 1,
  // Alone: no host shares its workspace fee.
  hosting_id: '',
});

/** Every database service at this size, cheapest first. A service without a plan for it comes last. */
export const rankDatabases = (ds: Data, s: DatabaseState): RankedService[] =>
  rankCategory({ services: ds.services.filter((x) => s.postgres === 0 || x.category !== 'database' || x.database_engine === 'Postgres') }, 'database', databaseInput(s));

export interface DatabaseCells {
  month: string;
  plan: string;
  formula: string;
  detail: string;
}

export function databaseCells(r: RankedService, s: DatabaseState): DatabaseCells {
  if (!r.est.fits) return { month: 'No plan fits', plan: '', formula: '', detail: r.est.cliffs[0].headline };
  const plan = r.svc.tiers.find((t) => t.name === r.est.selected_tier)!;
  // The plan's own text starts from its smallest server.
  const size = s.memory > plan.db_memory_gb ? plan.db_sizes.find((x) => x.memory_gb >= s.memory) : undefined;
  const bigger = size ? `Priced with ${size.memory_gb} GB of memory. ` : '';
  const rows = s.memory > 0 && !soldByMemory(r.svc) ? ' Bills rows and storage, so the memory you chose changes nothing here.' : '';
  return { month: usd(r.est.monthly_usd), plan: r.est.selected_tier, formula: r.est.formula, detail: `${bigger}${r.est.caveat}${rows}` };
}

/** One sentence about the cheapest services. */
export function databaseHeadline(rows: RankedService[], s: DatabaseState): string {
  // A service that does not sell memory has no answer to a question about a server of some size.
  const fits = rows.filter((r) => r.est.fits && (s.memory === 0 || soldByMemory(r.svc)));
  const what = `database with ${s.data.toLocaleString('en-US')} GB of data${s.memory > 0 ? ` on a server with ${s.memory} GB of memory` : ''}${s.soc2 === 1 ? ' and a SOC2 report' : ''}`;
  if (fits.length === 0) return `No plan here fits a ${what}.`;
  const prices = [...new Set(fits.map((r) => r.est.monthly_usd))].slice(0, 2);
  const at = (price: number) => listNames(fits.filter((r) => r.est.monthly_usd === price).map((r) => shortName(r.svc.name)));
  const say = (price: number) => `${price === 0 ? 'nothing' : `${usd(price)} a month`} on ${at(price)}`;
  return `A ${what} costs ${prices.map(say).join(', and ')}.`;
}
