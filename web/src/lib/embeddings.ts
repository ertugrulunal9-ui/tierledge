import type { NumberField } from '../scripts/numberInputs';
import { BUILD_DATE, longDate, rate, usd } from './display';
import { estimateEmbeddings, freeEmbeddingTokens } from './toolPricing';
import type { Dataset, EmbeddingEstimate, EmbeddingModel, EmbeddingUse } from './types';

type Data = Pick<Dataset, 'embeddings'>;

/** The calculator's state. A chunk is one piece of text that becomes one vector. `batch` is 1 or 0. */
export type EmbeddingState = Record<'chunks' | 'tokens' | 'fresh' | 'searches' | 'batch', number>;
export const EMBEDDING_FIELDS: NumberField<keyof EmbeddingState>[] = (['chunks', 'tokens', 'fresh', 'searches', 'batch'] as const).map((key) => ({ key, id: `em-${key}`, param: key }));
export const MAX_CHUNKS = 1_000_000_000;
export const MAX_CHUNK_TOKENS = 32_000;
/** Every model reads at least this much, also those whose vendor gives no clear limit. */
const SURE_TOKENS = 512;
/** Tokens in one search, about 15 words. */
export const SEARCH_TOKENS = 20;

export const EMBEDDING_EXAMPLES: { id: string; label: string; state: EmbeddingState }[] = [
  { id: 'million', label: '1 million chunks', state: { chunks: 1_000_000, tokens: 500, fresh: 10_000, searches: 100_000, batch: 0 } },
  { id: 'docs', label: 'Help center', state: { chunks: 5_000, tokens: 400, fresh: 200, searches: 20_000, batch: 0 } },
  { id: 'shop', label: 'Shop search', state: { chunks: 200_000, tokens: 150, fresh: 20_000, searches: 1_000_000, batch: 0 } },
  { id: 'archive', label: 'Big archive', state: { chunks: 20_000_000, tokens: 800, fresh: 100_000, searches: 100_000, batch: 1 } },
];

export const embeddingUse = (s: EmbeddingState): EmbeddingUse => ({ tokens_once: s.chunks * s.tokens, tokens_per_month: s.fresh * s.tokens + s.searches * SEARCH_TOKENS, batch: s.batch === 1 });

/** "$0.02" for a million tokens. */
export const embeddingPrice = (m: EmbeddingModel): string => rate(m.usd_per_1m_tokens);

export interface EmbeddingRow {
  m: EmbeddingModel;
  cost: EmbeddingEstimate;
}

/** Models that still answer today, the cheapest first year first. */
export const rankEmbeddings = (ds: Data, s: EmbeddingState): EmbeddingRow[] => {
  const year = (r: EmbeddingRow) => r.cost.once_usd + 12 * r.cost.monthly_usd;
  return ds.embeddings
    .filter((m) => !m.closes || m.closes > BUILD_DATE)
    .map((m) => ({ m, cost: estimateEmbeddings(m, embeddingUse(s)) }))
    .sort((a, b) => year(a) - year(b) || a.m.usd_per_1m_tokens - b.m.usd_per_1m_tokens || b.m.dimensions - a.m.dimensions);
};

/** What costs something but less than a cent does not show as nothing. */
const paidOr = (cost: number, tokens: number, freeMillions: number): string => (cost === 0 && tokens / 1e6 > freeMillions ? 'under $0.01' : usd(cost));

export function embeddingCells(r: EmbeddingRow, s: EmbeddingState): { once: string; month: string; detail: string; warning: string; noBatch: boolean } {
  const { m, cost } = r;
  const u = embeddingUse(s);
  const limit = m.max_input_tokens;
  return {
    once: paidOr(cost.once_usd, u.tokens_once, m.free_tokens_once / 1e6 + freeEmbeddingTokens(m, 1)),
    month: paidOr(cost.monthly_usd, u.tokens_per_month, freeEmbeddingTokens(m, 30)),
    detail: `${m.dimensions.toLocaleString('en-US')} numbers per vector${limit ? `, texts up to ${limit.toLocaleString('en-US')} tokens` : ''}. ${m.note}${m.free ? ` Free: ${m.free}` : ''}`,
    warning: s.tokens <= (limit ?? SURE_TOKENS) ? '' : limit === null ? 'May be too long' : 'Chunks too long',
    noBatch: s.batch === 1 && m.batch_discount_pct === null,
  };
}

/** One sentence about the cheapest models that take the text. */
export function embeddingHeadline(rows: EmbeddingRow[], s: EmbeddingState): string {
  const fits = rows.filter((r) => !r.m.closes && !embeddingCells(r, s).warning);
  const cells = (r: EmbeddingRow) => embeddingCells(r, s).once;
  const free = fits.filter((r) => cells(r) === '$0.00').length;
  const say = (r: EmbeddingRow) => `${cells(r) === '$0.00' ? 'nothing' : cells(r) === 'under $0.01' ? 'less than a cent' : cells(r)} on ${r.m.name} (${r.m.provider})`;
  const one = s.chunks === 1;
  const what = `Embedding ${s.chunks.toLocaleString('en-US')} chunk${one ? '' : 's'} once costs`;
  if (free > 0) return `${what} nothing${s.chunks > 0 ? ` on ${free} of ${rows.length} models, thanks to their free amounts` : ''}.`;
  const next = fits.find((r) => r.m.provider !== fits[0].m.provider);
  return `${what} ${say(fits[0])}${next && next.cost.once_usd > 0 ? ` or ${say(next)}` : ''}.`;
}

export const embeddingBadge = (m: EmbeddingModel): string => (m.closes ? `Until ${longDate(m.closes)}` : '');
