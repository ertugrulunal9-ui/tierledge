import type { NumberField } from '../scripts/numberInputs';
import { listNames, longDate, rate, usd } from './display';
import { estimateSearch } from './pricing';
import type { Dataset, SearchApi, SearchEstimate } from './types';

type Data = Pick<Dataset, 'search_apis'>;

/** The calculator's state. `who` runs the search: 1 your code, 2 the model, 0 both. `google` is 1 for Google's results only. */
export type SearchState = Record<'searches' | 'who' | 'google', number>;
export const SEARCH_FIELDS: NumberField<keyof SearchState>[] = (['searches', 'who', 'google'] as const).map((key) => ({ key, id: `sa-${key}`, param: key }));
export const MAX_SEARCHES = 10_000_000;
export const WHO: { value: number; label: string }[] = [
  { value: 1, label: 'My code' },
  { value: 2, label: 'The model, while it answers' },
  { value: 0, label: 'Show both' },
];

export const SEARCH_EXAMPLES: { id: string; label: string; state: SearchState }[] = [
  { id: 'start', label: '10,000 searches', state: { searches: 10_000, who: 1, google: 0 } },
  { id: 'free', label: '100 a day', state: { searches: 3_000, who: 1, google: 0 } },
  { id: 'big', label: '1 million', state: { searches: 1_000_000, who: 1, google: 0 } },
  { id: 'google', label: "Google's results", state: { searches: 10_000, who: 1, google: 1 } },
  { id: 'model', label: 'Inside the model', state: { searches: 10_000, who: 2, google: 0 } },
];

export interface SearchRow {
  api: SearchApi;
  /** Undefined when no plan takes so many searches. */
  est?: SearchEstimate;
}

/** The products for the chosen way to search, cheapest first. One that closes, and one that searches only named sites, are not in it. */
export const rankSearches = (ds: Data, s: SearchState): SearchRow[] =>
  ds.search_apis
    .filter((api) => !api.closes && api.kind !== 'sites' && (s.who === 0 || api.kind === (s.who === 1 ? 'api' : 'tool')) && (s.google === 0 || api.google_results))
    .map((api) => ({ api, est: estimateSearch(api, s) }))
    .sort((a, b) => Number(!a.est) - Number(!b.est) || (a.est?.monthly_usd ?? 0) - (b.est?.monthly_usd ?? 0) || a.api.name.localeCompare(b.api.name));

const count = (n: number) => n.toLocaleString('en-US');

export function searchCells({ api, est }: SearchRow, s: SearchState): { month: string; each: string; plan: string; detail: string } {
  if (!est) return { month: 'No plan for so many', each: '', plan: '', detail: api.note };
  return {
    month: usd(est.monthly_usd),
    each: s.searches > 0 ? rate((est.monthly_usd / s.searches) * 1000) : '',
    plan: est.plan,
    detail: [est.formula, api.note].filter(Boolean).join('. '),
  };
}

/** One sentence about the cheapest products. */
export function searchHeadline(rows: SearchRow[], s: SearchState): string {
  const fits = rows.filter((r) => r.est);
  const what = `${count(s.searches)} search${s.searches === 1 ? '' : 'es'} a month`;
  if (fits.length === 0) return `No product in this list has a price for ${what}.`;
  const month = (r: SearchRow) => searchCells(r, s).month;
  const say = (r: SearchRow) => {
    const same = fits.filter((x) => month(x) === month(r)).map((x) => x.api.name);
    return `${month(r) === '$0.00' ? 'nothing' : month(r)} on ${same.length > 3 ? `${same.length} of the products below` : listNames(same)}`;
  };
  const next = fits.find((r) => month(r) !== month(fits[0]));
  return `${what} cost${s.searches === 1 ? 's' : ''} ${say(fits[0])}${next ? ` or ${say(next)}` : ''}.`;
}

/** What Google's own search API charged for the same searches, for those who have to leave it. */
export function googleNote(ds: Data, s: SearchState, today: string): string {
  const old = ds.search_apis.find((a) => a.closes)!;
  const est = estimateSearch(old, s);
  const [over, bill] = today >= old.closes! ? ['closed', 'charged'] : ['closes', 'charges'];
  const price = !est ? 'does not take so many' : `${bill} ${est.monthly_usd === 0 ? 'nothing' : usd(est.monthly_usd)} for them`;
  return `The ${old.name}, which ${over} on ${longDate(old.closes!)}, ${price}.`;
}

/** Searches a month that cost nothing, on the plan with the most of them. */
export const freeSearches = (api: SearchApi): number =>
  Math.floor(Math.max(0, ...api.plans.filter((p) => p.base_usd === 0).map((p) => p.searches + (p.extra && p.credit_usd > 0 ? (p.credit_usd / p.extra.usd) * p.extra.searches : 0))) + 1e-9);

/** Searches that a new account gets one time. */
export function onceSearches(api: SearchApi): number {
  const price = api.plans.find((p) => p.extra)?.extra;
  return Math.floor(api.once_searches + (price && api.once_usd > 0 ? (api.once_usd / price.usd) * price.searches : 0) + 1e-9);
}
