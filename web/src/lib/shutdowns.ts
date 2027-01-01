import { modelSlug, rate, usd } from './display';
import { cacheWriteCeiling, LLM_BOXES, LLM_START, longPromptNote, onSuccessor, priceGap, rankModels, type LlmUsage, type RankedModel } from './llm';
import type { Dataset, LlmModel, Shutdown } from './types';

/** A model we price that its vendor is about to stop serving, or has stopped serving. */
export type ClosingLlm = LlmModel & { shutdown: Shutdown };

/** The closing models, first date first. Models that close together keep the order of the dataset. */
export const closingLlms = (ds: Pick<Dataset, 'older_models'>): ClosingLlm[] =>
  ds.older_models.filter((m): m is ClosingLlm => m.shutdown !== null).sort((a, b) => a.shutdown.date.localeCompare(b.shutdown.date));

/** `model` is the position in `closingLlms`, `thinking` what the new model writes for itself on top of the answer. */
export type MoveState = LlmUsage & { model: number; thinking: number };

export const MOVE_FIELDS: { key: keyof MoveState; id: string; param: string; label: string; min: number; max: number }[] = [
  ...LLM_BOXES,
  { key: 'thinking', id: 'mv-thinking', param: 'thinking', label: 'Extra thinking tokens per request', min: 0, max: 200_000 },
];

export function moveStart(closing: ClosingLlm[]): MoveState {
  const { requestsPerDay, inputTokens, outputTokens, cachePct } = LLM_START;
  return { model: closing.findIndex((m) => m.id === 'openai/gpt-4o-mini'), requestsPerDay, inputTokens, outputTokens, cachePct, thinking: 0 };
}

/** The usage as another model bills it: more tokens where the vendor says so, and the thinking on top. */
function usageOn(target: LlmModel, old: LlmModel, s: LlmUsage, thinking: number): LlmUsage {
  const u = target.provider === old.provider ? onSuccessor(old, s) : { ...s };
  return { ...u, outputTokens: u.outputTokens + thinking };
}

export const billOn = (target: LlmModel, old: LlmModel, s: LlmUsage, thinking: number): RankedModel => rankModels([target], usageOn(target, old, s, thinking))[0];

/**
 * The thinking tokens per request at which the new model costs as much as the old one, or undefined
 * when it already costs as much or more without any.
 */
export function evenAt(newer: LlmModel, old: LlmModel, s: LlmUsage): number | undefined {
  const own = rankModels([old], s)[0].cost;
  const { cost, rates } = billOn(newer, old, s, 0);
  const left = own - cost;
  return left > 1e-9 * own ? Math.floor((left / (s.requestsPerDay * 30) / rates.output) * 1_000_000 + 1e-6) : undefined;
}

const tokens = (n: number) => `${n.toLocaleString('en-US')} extra thinking token${n === 1 ? '' : 's'} a request`;

export interface Move {
  headline: string;
  even: string;
  notes: string[];
  thinking: { tokens: string; price: string; gap: string; own: boolean }[];
  others: { slug: string; name: string; provider: string; price: string; gap: string; recommended: boolean }[];
}

const STEPS = [0, 100, 250, 500, 1000, 2500, 10_000];
/** Beyond this many tokens the exact point says nothing: no answer thinks that long. */
const EVEN_SHOWN = 100_000;
/** How many models the list of other choices shows. */
const CHOICES = 8;

export function moveBill(ds: Pick<Dataset, 'models'>, old: ClosingLlm, s: MoveState): Move {
  const newer = ds.models.find((m) => m.id === old.successor_id)!;
  const now = rankModels([old], s)[0].cost;
  const next = billOn(newer, old, s, s.thinking);
  const even = evenAt(newer, old, s);
  const gap = (cost: number) => priceGap(now, cost) || 'the same';
  const plain = billOn(newer, old, s, 0).cost;
  const writes = cacheWriteCeiling(newer, usageOn(newer, old, s, s.thinking));
  const oldWrites = cacheWriteCeiling(old, s);
  const ranked = ds.models.map((m) => billOn(m, old, s, s.thinking)).sort((a, b) => a.cost - b.cost || a.model.name.localeCompare(b.model.name));
  return {
    headline: `${old.name}: ${usd(now)}/mo. ${newer.name}: ${usd(next.cost)}/mo, ${gap(next.cost)}.`,
    even: even === 0
      ? `${newer.name} costs less only as long as it does no extra thinking.`
      : even !== undefined && even > EVEN_SHOWN
      ? `${newer.name} costs less even with ${tokens(EVEN_SHOWN)}.`
      : even !== undefined
      ? `Both cost the same at about ${tokens(even)}. Below that ${newer.name} costs less, above it more.`
      : `${newer.name} costs ${priceGap(now, plain) ? 'more even' : 'the same'} without extra thinking${priceGap(now, plain) ? '' : ', and more with it'}.`,
    notes: [
      old.successor_extra_tokens_pct && `${old.provider} says ${newer.name} counts about ${old.successor_extra_tokens_pct}% more tokens for the same text. Its bill includes that.`,
      next.est.cliffs.length > 0 && `Prompts this long are billed at the long-context rate of ${newer.name}.`,
      writes > oldWrites && `Writing the rest of the input to the cache can add up to ${usd(writes)}/mo on ${newer.name}${oldWrites > 0 ? ` and ${usd(oldWrites)} on ${old.name}` : `. ${old.name} has no such charge`}.`,
      longPromptNote([old, newer], s),
    ].filter((n): n is string => !!n),
    thinking: [...new Set([...STEPS, s.thinking])].sort((a, b) => a - b).map((n) => {
      const { cost } = billOn(newer, old, s, n);
      return { tokens: n.toLocaleString('en-US'), price: usd(cost), gap: gap(cost), own: n === s.thinking };
    }),
    others: ranked.filter((r, i) => i < CHOICES || r.model.id === newer.id).map((r) => ({
      slug: modelSlug(r.model), name: r.model.name, provider: r.model.provider, price: usd(r.cost), gap: gap(r.cost), recommended: r.model.id === newer.id,
    })),
  };
}

/** "$0.15 to $0.10", or one rate when both models cost the same. */
export const rateMove = (from: number, to: number): string => (from === to ? rate(from) : `${rate(from)} to ${rate(to)}`);
