import { isPeakPriced, modelSlug, shortName } from './display';
import type { LlmUsage } from './llm';
import { llmCost } from './pricing';
import type { LlmModel } from './types';

/** Models a buyer would weigh against each other. Within a pair the names are in alphabetical order. */
const PAIRS: [string, string][] = [
  ['anthropic/claude-sonnet-5.6', 'openai/gpt-6.2-sol'],
  ['anthropic/claude-fable-5.2', 'openai/gpt-6.3-astra'],
  ['anthropic/claude-haiku-5.5', 'openai/gpt-6-luna'],
  ['anthropic/claude-opus-5.6', 'openai/gpt-6.3-astra'],
  ['anthropic/claude-opus-5.6', 'google/gemini-4-carbon'],
  ['anthropic/claude-sonnet-5.6', 'google/gemini-4-neon'],
  ['anthropic/claude-haiku-5.5', 'google/gemini-3.8-flash'],
  ['anthropic/claude-opus-5.6', 'anthropic/claude-sonnet-5.6'],
  ['deepseek/deepseek-v4.1-flash', 'openai/gpt-6-luna'],
  ['deepseek/deepseek-v4-pro', 'openai/gpt-6.2-sol'],
  ['deepseek/deepseek-v4.1-flash', 'google/gemini-3.8-flash'],
  ['google/gemini-3.8-flash', 'openai/gpt-6.1-terra'],
];

export interface LlmPair {
  slug: string;
  path: string;
  /** "Claude Sonnet 5.6 vs GPT-6.2 Sol" */
  title: string;
  left: LlmModel;
  right: LlmModel;
}

export function llmPairs(models: LlmModel[]): LlmPair[] {
  const byId = new Map(models.map((m) => [m.id, m]));
  return PAIRS.map(([a, b]) => {
    const left = byId.get(a);
    const right = byId.get(b);
    if (!left || !right) throw new Error(`LLM comparison ${a} vs ${b} names a model that is not in the dataset`);
    const slug = `${modelSlug(left)}-vs-${modelSlug(right)}`;
    return { slug, path: `/llm/compare/${slug}/`, title: `${shortName(left.name)} vs ${shortName(right.name)}`, left, right };
  });
}

export type Verdict = 'same' | 'depends' | { cheaper: 'left' | 'right'; when: 'always' | 'cached' | 'sometimes' };
export type Side = 'left' | 'right' | 'same';

/** One range of prompt lengths with the same verdict: above `above` input tokens, up to `upTo`. */
export interface LengthVerdict { above: number; upTo: number | null; verdict: Verdict; }

/**
 * Which model is cheaper over every mix of input, cached input (up to the calculator's 90%) and
 * output, for each range of prompt lengths between the long-context thresholds. Within a range the
 * cost is linear in all three, so the extremes cover every mix.
 */
export function compareByLength(left: LlmModel, right: LlmModel): LengthVerdict[] {
  const thresholds = [...new Set([left, right].flatMap((m) => m.long_context_threshold_tokens ?? []))].sort((a, b) => a - b);
  const ranges: LengthVerdict[] = [];
  [0, ...thresholds].forEach((above, i) => {
    const verdict = verdictAt(left, right, above + 1);
    const upTo = thresholds[i] ?? null;
    const last = ranges[ranges.length - 1];
    if (last && JSON.stringify(last.verdict) === JSON.stringify(verdict)) last.upTo = upTo;
    else ranges.push({ above, upTo, verdict });
  });
  return ranges;
}

function verdictAt(left: LlmModel, right: LlmModel, avg_input_tokens: number): Verdict {
  const diff = (cache_hit_pct: number, avg_output_tokens: number) => {
    const volume = { ai_requests_per_day: 1000, cache_hit_pct, avg_input_tokens, avg_output_tokens };
    return llmCost(left, volume).cost - llmCost(right, volume).cost;
  };
  const sign = (d: number) => (Math.abs(d) < 1e-9 ? 0 : Math.sign(d));
  const input = sign(diff(0, 0));
  const cached = sign(diff(90, 0));
  const output = sign(diff(0, 1000) - diff(0, 0));
  const signs = [input, cached, output];
  if (signs.every((s) => s === 0)) return 'same';
  if (signs.includes(1) && signs.includes(-1)) return 'depends';
  const cheaper = signs.includes(1) ? 'right' : 'left';
  if (!signs.includes(0)) return { cheaper, when: 'always' };
  return { cheaper, when: input === 0 && output === 0 ? 'cached' : 'sometimes' };
}

/** Who is cheaper for one workload at a given cache share. */
export function cheaperSide(left: LlmModel, right: LlmModel, u: LlmUsage, cachePct: number): Side {
  const cost = (m: LlmModel) => llmCost(m, { ai_requests_per_day: u.requestsPerDay, avg_input_tokens: u.inputTokens, avg_output_tokens: u.outputTokens, cache_hit_pct: cachePct }).cost;
  const diff = cost(left) - cost(right);
  return Math.abs(diff) < 1e-9 ? 'same' : diff < 0 ? 'left' : 'right';
}

/** A model we price at peak rates, at the half price it charges off-peak. Other models are unchanged. */
export function offPeakPrices(m: LlmModel): LlmModel {
  if (!isPeakPriced(m)) return m;
  return { ...m, input_per_1m_usd: m.input_per_1m_usd / 2, cached_input_per_1m_usd: m.cached_input_per_1m_usd / 2, output_per_1m_usd: m.output_per_1m_usd / 2 };
}

/** Prompt lengths that show each model's long-context step, with one row past every threshold. */
export function promptLengths(left: LlmModel, right: LlmModel): number[] {
  const steps = [left, right].flatMap((m) => (m.long_context_threshold_tokens ? [m.long_context_threshold_tokens, m.long_context_threshold_tokens + 1] : []));
  return [...new Set([1000, 10000, 50000, ...steps])].sort((a, b) => a - b);
}
