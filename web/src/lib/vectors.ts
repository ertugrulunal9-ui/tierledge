import type { NumberField } from '../scripts/numberInputs';
import { listNames, usd } from './display';
import { estimateVectors, vectorBytes } from './toolPricing';
import type { Dataset, VectorEstimate, VectorStore, VectorUnit, VectorUse } from './types';

type Data = Pick<Dataset, 'vector_stores'>;

/** The calculator's state. `length` is how many numbers a vector has, `text` the bytes stored next to it. */
export type VectorState = Record<'vectors' | 'length' | 'text' | 'searches' | 'fresh', number>;
export const VECTOR_FIELDS: NumberField<keyof VectorState>[] = (['vectors', 'length', 'text', 'searches', 'fresh'] as const).map((key) => ({ key, id: `ve-${key}`, param: key }));
export const MAX_VECTORS = 1_000_000_000;
export const MAX_TEXT_BYTES = 10_000;
export const VECTOR_LENGTHS: { value: number; label: string }[] = [
  { value: 384, label: '384 (BGE Small)' },
  { value: 768, label: '768 (EmbeddingGemma)' },
  { value: 1024, label: '1,024 (Voyage, BGE-M3)' },
  { value: 1536, label: '1,536 (OpenAI small)' },
  { value: 3072, label: '3,072 (OpenAI large, Gemini)' },
];

export const VECTOR_EXAMPLES: { id: string; label: string; state: VectorState }[] = [
  { id: 'million', label: '1 million vectors', state: { vectors: 1_000_000, length: 1536, text: 1000, searches: 100_000, fresh: 10_000 } },
  { id: 'docs', label: 'Help center', state: { vectors: 5_000, length: 1536, text: 1500, searches: 20_000, fresh: 200 } },
  { id: 'shop', label: 'Shop search', state: { vectors: 200_000, length: 768, text: 300, searches: 1_000_000, fresh: 20_000 } },
  { id: 'archive', label: 'Big archive', state: { vectors: 20_000_000, length: 1024, text: 2000, searches: 100_000, fresh: 100_000 } },
];

export const vectorUse = (s: VectorState): VectorUse => ({ vectors: s.vectors, dimensions: s.length, text_bytes: s.text, searches: s.searches, new_vectors: s.fresh });

/** "7.14 GB" for the vectors and their text. */
export const vectorSize = (s: VectorState): string => {
  const gb = (s.vectors * vectorBytes(vectorUse(s))) / 1e9;
  return gb < 1 ? `${Math.round(gb * 1000).toLocaleString('en-US')} MB` : `${gb.toLocaleString('en-US', { maximumFractionDigits: gb < 100 ? 1 : 0 })} GB`;
};

export interface VectorRow {
  store: VectorStore;
  /** Undefined when no plan takes the collection. */
  est?: VectorEstimate;
}

/** Cheapest first. Vendors without a plan for the collection come last. */
export const rankVectors = (ds: Data, s: VectorState): VectorRow[] =>
  ds.vector_stores
    .map((store) => ({ store, est: estimateVectors(store, vectorUse(s)) }))
    .sort((a, b) => Number(!a.est) - Number(!b.est) || (a.est?.monthly_usd ?? 0) - (b.est?.monthly_usd ?? 0) || a.store.name.localeCompare(b.store.name));

/** What to show where no plan takes the collection. */
export function tooMuch(store: VectorStore, s: VectorState): string {
  if (store.bigger_on_request) return 'Price on request';
  const longest = Math.max(...store.plans.map((p) => p.max_dimensions ?? Infinity));
  if (s.length > longest) return `Up to ${longest.toLocaleString('en-US')} numbers`;
  return store.plans.some((p) => p.servers.length > 0) ? 'No benchmark this big' : 'Too big for one index';
}

/** How long a plan with monthly or daily limits takes to load the collection. */
export function loadingTime(r: VectorRow, s: VectorState): string {
  const limit = (unit: VectorUnit) => r.store.plans.find((p) => p.name === r.est?.plan)?.meters.find((m) => m.unit === unit)?.limit;
  const [gb, requests] = [limit('written_gb'), limit('requests')];
  const months = gb ? Math.ceil((s.vectors * vectorBytes(vectorUse(s))) / 1e9 / gb) : 0;
  if (months > 1) return `Loading takes ${months} months, at ${gb} GB a month`;
  const days = requests ? Math.ceil(s.vectors / (requests / 30)) : 0;
  return days > 1 ? `Loading takes ${days} days, at ${(requests! / 30).toLocaleString('en-US')} requests a day` : '';
}

export function vectorCells(r: VectorRow, s: VectorState): { month: string; plan: string; detail: string } {
  if (!r.est) return { month: tooMuch(r.store, s), plan: '', detail: r.store.note };
  // Usage that rounds to nothing on a plan without a fee.
  const paid = r.est.monthly_usd === 0 && r.store.plans.find((p) => p.name === r.est!.plan)?.meters.some((m) => m.steps.some((step) => step.usd > 0));
  return { month: paid && s.vectors > 0 ? 'under $0.01' : usd(r.est.monthly_usd), plan: r.est.plan, detail: [r.est.formula, loadingTime(r, s), r.store.note].filter(Boolean).join('. ') };
}

/** One sentence about the cheapest vendors. */
export function vectorHeadline(rows: VectorRow[], s: VectorState): string {
  const fits = rows.filter((r) => r.est);
  const what = `${s.vectors.toLocaleString('en-US')} vector${s.vectors === 1 ? '' : 's'} (${vectorSize(s)} with text) and ${s.searches.toLocaleString('en-US')} search${s.searches === 1 ? '' : 'es'} a month`;
  const say = (r: VectorRow) => {
    const { month } = vectorCells(r, s);
    const same = fits.filter((x) => vectorCells(x, s).month === month).map((x) => x.store.name);
    return `${month === '$0.00' ? 'nothing' : month === 'under $0.01' ? 'less than a cent' : month} on ${listNames(same)}`;
  };
  const next = fits.find((r) => vectorCells(r, s).month !== vectorCells(fits[0], s).month);
  return `${what} cost ${say(fits[0])}${next ? ` or ${say(next)}` : ''}.`;
}

/** How many vectors of that length, with their text, a free plan keeps. */
export function freeVectors(store: VectorStore, length: number, text: number): number {
  const plan = store.plans.find((p) => p.base_usd === 0 && p.minimum_usd === 0 && p.meters.every((m) => m.steps.every((step) => step.usd === 0)));
  if (!plan || (plan.max_dimensions !== null && length > plan.max_dimensions)) return 0;
  const limits = plan.meters.map((m) => (m.limit === null ? Infinity : m.unit === 'stored_gb' ? (m.limit * 1e9) / vectorBytes({ dimensions: length, text_bytes: text }) : m.unit === 'text_gb' ? (m.limit * 1e9) / text : m.unit === 'stored_numbers' ? (m.limit * 1e6) / length : Infinity));
  return Math.floor(Math.min(plan.max_vectors ?? Infinity, ...limits));
}
