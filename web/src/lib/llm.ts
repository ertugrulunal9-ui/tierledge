import { isPeakPriced, longFrom, modelSlug, rate, usd } from './display';
import { round2 } from './amounts';
import { estimateLlm, llmCost } from './pricing';
import type { LayerEstimate, LlmModel } from './types';

export interface LlmUsage {
  requestsPerDay: number;
  inputTokens: number;
  outputTokens: number;
  cachePct: number;
}

export interface LlmWorkload extends LlmUsage {
  id: string;
  label: string;
}

/** Example workloads. The volumes are our assumptions, not vendor figures. */
export const WORKLOADS: LlmWorkload[] = [
  { id: 'chatbot', label: 'Support chatbot', requestsPerDay: 1000, inputTokens: 1500, outputTokens: 300, cachePct: 50 },
  { id: 'rag', label: 'Document Q&A (RAG)', requestsPerDay: 500, inputTokens: 8000, outputTokens: 500, cachePct: 30 },
  { id: 'agent', label: 'Coding agent', requestsPerDay: 300, inputTokens: 60000, outputTokens: 2000, cachePct: 80 },
  { id: 'classify', label: 'Bulk classification', requestsPerDay: 20000, inputTokens: 400, outputTokens: 20, cachePct: 0 },
];

/** "three" for 3. Sentences about the example workloads count up to four. */
export const inWords = (n: number): string => ['none', 'one', 'two', 'three', 'four'][n] ?? String(n);

/** What the calculators hold: the usage, and 1 for batch prices or 0 for standard ones. */
export type LlmState = LlmUsage & { batch: number };
export const LLM_START: LlmState = { requestsPerDay: WORKLOADS[0].requestsPerDay, inputTokens: WORKLOADS[0].inputTokens, outputTokens: WORKLOADS[0].outputTokens, cachePct: WORKLOADS[0].cachePct, batch: 0 };

/** The number boxes, with their names in the page address. */
export const LLM_BOXES: { key: keyof LlmUsage; id: string; param: string; label: string; min: number; max: number }[] = [
  { key: 'requestsPerDay', id: 'llm-req', param: 'req', label: 'API calls per day', min: 1, max: 10_000_000 },
  { key: 'inputTokens', id: 'llm-in', param: 'in', label: 'Input tokens per request', min: 1, max: 1_000_000 },
  { key: 'outputTokens', id: 'llm-out', param: 'out', label: 'Output tokens per request', min: 0, max: 200_000 },
  { key: 'cachePct', id: 'llm-cache', param: 'cache', label: 'Input served from cache (%)', min: 0, max: 90 },
];
export const LLM_FIELDS: { key: keyof LlmState; id: string; param: string }[] = [...LLM_BOXES, { key: 'batch', id: 'llm-batch', param: 'batch' }];

export function describeUsage(u: LlmUsage): string {
  const n = (v: number) => v.toLocaleString('en-US');
  return `${n(u.requestsPerDay)} request${u.requestsPerDay === 1 ? '' : 's'}/day, ${n(u.inputTokens)} token${u.inputTokens === 1 ? '' : 's'} in, ${n(u.outputTokens)} out, ${u.cachePct}% cached`;
}

/** The model with every token rate multiplied by `factor`. */
function scaleRates(m: LlmModel, factor: number): LlmModel {
  const x = <T extends number | null>(rate: T) => (rate === null ? null : rate * factor) as T;
  return {
    ...m,
    input_per_1m_usd: x(m.input_per_1m_usd),
    output_per_1m_usd: x(m.output_per_1m_usd),
    cached_input_per_1m_usd: x(m.cached_input_per_1m_usd),
    long_context_input_per_1m_usd: x(m.long_context_input_per_1m_usd),
    long_context_output_per_1m_usd: x(m.long_context_output_per_1m_usd),
    long_context_cached_input_per_1m_usd: x(m.long_context_cached_input_per_1m_usd),
    cache_write_per_1m_usd: x(m.cache_write_per_1m_usd),
    long_context_cache_write_per_1m_usd: x(m.long_context_cache_write_per_1m_usd),
  };
}

/** The model at its batch prices, or unchanged when the vendor publishes none. */
export function batchPrices(m: LlmModel): LlmModel {
  if (m.batch_discount_pct === null) return m;
  const half = scaleRates(m, 1 - m.batch_discount_pct / 100);
  const batch = m.batch_no_cache_discount ? { ...half, cached_input_per_1m_usd: half.input_per_1m_usd } : half;
  return m.batch_cache_writes_free ? { ...batch, cache_write_per_1m_usd: null, long_context_cache_write_per_1m_usd: null } : batch;
}

/** A model we price at peak rates, at the half price it charges off-peak. Other models are unchanged. */
export const offPeakPrices = (m: LlmModel): LlmModel => (isPeakPriced(m) ? scaleRates(m, 0.5) : m);

export interface RankedModel {
  model: LlmModel;
  est: LayerEstimate;
  /** Monthly cost before rounding to cents; small workloads are ranked and divided by this. */
  cost: number;
  /** Rates per 1M tokens at this prompt length, so long-context rates where they apply. */
  rates: { input: number; cached: number; output: number };
}

export function rankModels(models: LlmModel[], u: LlmUsage): RankedModel[] {
  const volume = { ai_requests_per_day: u.requestsPerDay, avg_input_tokens: u.inputTokens, avg_output_tokens: u.outputTokens, cache_hit_pct: u.cachePct };
  return models
    .map((model) => {
      const { cost, inRate, cachedRate, outRate } = llmCost(model, volume);
      return { model, est: estimateLlm(model, volume), cost, rates: { input: inRate, cached: cachedRate, output: outRate } };
    })
    .sort((a, b) => (samePrice(a, b) ? a.model.name.localeCompare(b.model.name) : a.cost - b.cost));
}

function samePrice(a: RankedModel, b: RankedModel): boolean {
  return Math.abs(a.cost - b.cost) < 1e-9;
}

/** All models that share the lowest (or highest) cost. Equal prices are reported together, never as one winner. */
export function tiedModels(ranked: RankedModel[], end: 'cheapest' | 'dearest'): RankedModel[] {
  const edge = end === 'cheapest' ? ranked[0] : ranked[ranked.length - 1];
  return ranked.filter((r) => samePrice(r, edge));
}

/** 1 for the cheapest model; models at the same price share a rank. */
export function priceRank(ranked: RankedModel[], id: string): number {
  const own = ranked.find((r) => r.model.id === id)!;
  return 1 + ranked.filter((r) => r.cost < own.cost && !samePrice(r, own)).length;
}

/**
 * The most this workload could cost on top of the estimate if every input token that is not a cache
 * hit were written to the cache. Zero without caching or without a separate write rate.
 */
export function cacheWriteCeiling(model: LlmModel, u: LlmUsage): number {
  if (u.cachePct === 0 || model.cache_write_per_1m_usd === null) return 0;
  const { isLong, inRate, inM, cacheFrac } = llmCost(model, { ai_requests_per_day: u.requestsPerDay, avg_input_tokens: u.inputTokens, avg_output_tokens: u.outputTokens, cache_hit_pct: u.cachePct });
  const writeRate = (isLong ? model.long_context_cache_write_per_1m_usd : null) ?? model.cache_write_per_1m_usd;
  return Math.max(0, inM * (1 - cacheFrac) * (writeRate - inRate));
}

/** Whether the model takes a request of this length. */
export const takesPrompt = (m: LlmModel, inputTokens: number, outputTokens: number): boolean =>
  inputTokens <= (m.max_input_tokens ?? Infinity) && inputTokens + outputTokens <= (m.context_window_tokens ?? Infinity);

/** The longest prompt that the model takes. */
export const longestPrompt = (m: LlmModel): number => m.max_input_tokens ?? m.context_window_tokens!;

/** "1,000,000 tokens for prompt and reply together". */
export function requestLimit(m: LlmModel): string {
  const n = (v: number) => `${v.toLocaleString('en-US')} tokens`;
  if (m.context_window_tokens === null) return `${n(m.max_input_tokens!)} for the prompt, with a limit of its own for the reply`;
  return `${n(m.context_window_tokens)} for prompt and reply together${m.max_input_tokens ? `, and at most ${n(m.max_input_tokens)} for the prompt` : ''}`;
}

/** Names the models that do not take requests of this length. */
export function longPromptNote(models: LlmModel[], u: LlmUsage): string {
  const no = models.filter((m) => !takesPrompt(m, u.inputTokens, u.outputTokens));
  if (no.length === 0) return '';
  if (no.length > 3) return `${no.length === models.length ? 'None of these models takes' : `${no.length} of these models do not take`} so many tokens in one request.`;
  return `${no.map((m) => `${m.name} takes ${requestLimit(m)}.`).join(' ')} So ${no.length === 1 ? 'its price is' : 'their prices are'} only for comparison.`;
}

export interface ModelBill {
  price: string;
  perThousand: string;
  formula: string;
  /** What changes this price or is left out of it. */
  notes: string[];
  /** Every model at this usage, cheapest first. */
  rows: { slug: string; name: string; provider: string; price: string; difference: string; own: boolean }[];
}

/** "$12.00 less" for the second price seen from the first, "under $0.01 more", or "" when they are equal. */
export function priceGap(from: number, to: number): string {
  if (Math.abs(to - from) < 1e-9 * Math.max(from, to)) return '';
  // The gap between the two prices as shown, or "under $0.01" when they round to the same cent.
  const gap = Math.abs(round2(to) - round2(from)) || Math.min(Math.abs(to - from), 0.004);
  return `${usd(gap)} ${to < from ? 'less' : 'more'}`;
}

/** The older model's usage as its newer model counts it: the same text can be more tokens there. */
export function onSuccessor<T extends LlmUsage>(older: LlmModel, u: T): T {
  const factor = 1 + (older.successor_extra_tokens_pct ?? 0) / 100;
  return { ...u, inputTokens: u.inputTokens * factor, outputTokens: u.outputTokens * factor };
}

/** Says why the newer model is priced with more tokens, or "". */
export const extraTokensNote = (older: LlmModel, newer: LlmModel): string =>
  (older.successor_extra_tokens_pct ? `${older.provider} says ${newer.name} counts about ${older.successor_extra_tokens_pct}% more tokens for the same text` : '');

/** Says what the newer model costs for the same work. */
function newerNote(older: LlmModel, newer: LlmModel, cost: number, s: LlmState): string {
  const { cost: onNewer, est } = rankModels([newer], onSuccessor(older, s))[0];
  const gap = priceGap(cost, onNewer);
  const extra = extraTokensNote(older, newer);
  const crossed = est.cliffs.length > 0 && s.inputTokens <= newer.long_context_threshold_tokens! ? ` That takes your prompt past ${newer.long_context_threshold_tokens!.toLocaleString('en-US')} tokens, where ${newer.name} charges its long-context rate.` : '';
  const price = gap ? `${usd(onNewer)}/mo ${extra ? 'for the same text' : 'at this usage'}, ${gap}` : `the same ${extra ? 'for the same text' : 'at this usage'}`;
  return `The newer ${newer.name} costs ${price}.${extra && ` ${extra}.${crossed} The list below gives every model the same number of tokens.`}`;
}

/** One model's bill for this usage, with every other model next to it. An older model is put among the current ones. */
export function modelBill(models: LlmModel[], id: string, s: LlmState): ModelBill {
  const batch = s.batch === 1;
  const ranked = rankModels(batch ? models.map(batchPrices) : models, s);
  const { model: m, est, cost } = ranked.find((r) => r.model.id === id)!;
  const writes = cacheWriteCeiling(m, s);
  const newer = ranked.find((r) => r.model.id === m.successor_id);
  return {
    price: `${usd(cost)}/mo`,
    perThousand: `${rate((cost / (s.requestsPerDay * 30)) * 1000)} per 1,000 requests`,
    formula: `${est.formula.split(' => ')[0]} => ${usd(cost)}/mo`,
    notes: [
      newer && newerNote(m, newer.model, cost, s),
      est.cliffs.length > 0 && `Prompts ${longFrom(m.long_context_threshold_tokens ?? 0)} tokens are billed at the long-context rate.`,
      writes > 0 && `Writing the rest of the input to the cache can add up to ${usd(writes)}/mo.`,
      batch && m.batch_discount_pct === null && `${m.provider} publishes no batch price for this model, so this is the standard price.`,
      longPromptNote([m, ...(newer ? [newer.model] : [])], s),
      isPeakPriced(m) && 'This is the peak rate. Off-peak requests cost half.',
    ].filter((n): n is string => !!n),
    rows: ranked.map((r) => ({
      slug: modelSlug(r.model),
      name: r.model.name,
      provider: `${r.model.provider}${batch && r.model.batch_discount_pct === null ? ', no batch price' : ''}`,
      price: usd(r.cost),
      difference: r.model.id === id ? '' : priceGap(cost, r.cost) || 'Same price',
      own: r.model.id === id,
    })),
  };
}
