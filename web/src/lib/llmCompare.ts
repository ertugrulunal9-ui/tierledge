import { modelSlug, shortName } from './display';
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

/**
 * Which model is cheaper at standard rates over every mix of input, cached input (up to the
 * calculator's 90%) and output. Cost is linear in all three, so the extremes cover every mix.
 */
export function compareStandardRates(left: LlmModel, right: LlmModel): Verdict {
  const sign = (cache_hit_pct: number, avg_input_tokens: number, avg_output_tokens: number) => {
    const volume = { ai_requests_per_day: 1, cache_hit_pct, avg_input_tokens, avg_output_tokens };
    const diff = llmCost(left, volume).cost - llmCost(right, volume).cost;
    return Math.abs(diff) < 1e-12 ? 0 : Math.sign(diff);
  };
  const input = sign(0, 1000, 0);
  const cached = sign(90, 1000, 0);
  const output = sign(0, 0, 1000);
  const signs = [input, cached, output];
  if (signs.every((s) => s === 0)) return 'same';
  if (signs.includes(1) && signs.includes(-1)) return 'depends';
  const cheaper = signs.includes(1) ? 'right' : 'left';
  if (!signs.includes(0)) return { cheaper, when: 'always' };
  return { cheaper, when: input === 0 && output === 0 ? 'cached' : 'sometimes' };
}

/** Prompt lengths that show each model's long-context step, with one row past every threshold. */
export function promptLengths(left: LlmModel, right: LlmModel): number[] {
  const steps = [left, right].flatMap((m) => (m.long_context_threshold_tokens ? [m.long_context_threshold_tokens, m.long_context_threshold_tokens + 1] : []));
  return [...new Set([1000, 10000, 50000, ...steps])].sort((a, b) => a - b);
}
