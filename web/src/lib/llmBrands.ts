import { esc, listNames, modelSlug, rate, usd } from './display';
import { batchPrices, describeUsage, longPromptNote, offPeakPrices, rankModels, tiedModels, type LlmState, type RankedModel } from './llm';
import type { LlmModel } from './types';

export interface LlmBrand {
  provider: string;
  slug: string;
  /** What people call the API: "Claude", not "Anthropic". */
  name: string;
  path: string;
}

/** Vendors with a page of their own: those with several tracked models. */
export const LLM_BRANDS: LlmBrand[] = [
  { provider: 'OpenAI', slug: 'openai', name: 'OpenAI' },
  { provider: 'Anthropic', slug: 'claude', name: 'Claude' },
  { provider: 'Google', slug: 'gemini', name: 'Gemini' },
  { provider: 'DeepSeek', slug: 'deepseek', name: 'DeepSeek' },
].map((b) => ({ ...b, path: `/llm/${b.slug}/` }));

export const brandOf = (m: Pick<LlmModel, 'provider'>): LlmBrand | undefined => LLM_BRANDS.find((b) => b.provider === m.provider);

export interface RateRow {
  model: LlmModel;
  when: string;
  input: number;
  cached: number;
  output: number;
  write: number | null;
  batchInput: number | null;
  batchOutput: number | null;
}

/** Every published rate of these models: standard, announced, long prompts and off-peak. */
export function rateRows(models: LlmModel[], lastDayBefore: (date: string) => string): RateRow[] {
  const row = (model: LlmModel, when: string, long = false): RateRow => {
    const batch = model.batch_discount_pct === null ? null : batchPrices(model);
    const pick = (m: LlmModel, field: 'input_per_1m_usd' | 'cached_input_per_1m_usd' | 'output_per_1m_usd' | 'cache_write_per_1m_usd') => (long ? m[`long_context_${field}`] : null) ?? m[field];
    return {
      model,
      when,
      input: pick(model, 'input_per_1m_usd')!,
      cached: pick(model, 'cached_input_per_1m_usd')!,
      output: pick(model, 'output_per_1m_usd')!,
      write: pick(model, 'cache_write_per_1m_usd'),
      batchInput: batch && pick(batch, 'input_per_1m_usd'),
      batchOutput: batch && pick(batch, 'output_per_1m_usd'),
    };
  };
  return models.flatMap((m) => {
    const next = m.scheduled_price;
    const limit = m.long_context_threshold_tokens?.toLocaleString('en-US');
    const offPeak = offPeakPrices(m);
    const conditions = [limit && `up to ${limit} input tokens`, next && `through ${lastDayBefore(next.effective_date)}`, offPeak !== m && 'peak hours'];
    return [
      row(m, conditions.filter(Boolean).join(', ')),
      ...(limit ? [row(m, `above ${limit} input tokens`, true)] : []),
      ...(next ? [row({ ...m, ...next }, `from ${next.effective_date}`)] : []),
      ...(offPeak !== m ? [row(offPeak, 'off-peak')] : []),
    ];
  });
}

export interface BrandBill {
  usage: string;
  /** Table rows of the vendor's own models, cheapest first. */
  own: string;
  /** Table rows of the cheapest model of every other vendor. */
  others: string;
  status: string;
}

/** What this usage costs on every model of one vendor. The page and its calculator print the same rows. */
export function brandBill(models: LlmModel[], brand: LlmBrand, s: LlmState): BrandBill {
  const batch = s.batch === 1;
  const ranked = rankModels(batch ? models.map(batchPrices) : models, s);
  const row = ({ model: m, est, cost, rates }: RankedModel, note: string) => {
    const badges = `${est.cliffs.length > 0 ? ' <span class="badge badge-cliff">Long-context rate</span>' : ''}${batch && m.batch_discount_pct === null ? ' <span class="badge badge-neutral">No batch price</span>' : ''}`;
    return `<tr><td><a href="/llm/${esc(modelSlug(m))}/#calculator"><strong>${esc(m.name)}</strong></a>${badges}<div class="field-note">${esc(note)}${rate(rates.input)} in, ${rate(rates.output)} out</div></td><td class="num"><strong>${usd(cost)}</strong></td><td class="num">${rate((cost / (s.requestsPerDay * 30)) * 1000)}</td></tr>`;
  };
  const own = ranked.filter((r) => r.model.provider === brand.provider);
  const vendors = [...new Set(ranked.filter((r) => r.model.provider !== brand.provider).map((r) => r.model.provider))];
  const others = vendors.flatMap((v) => tiedModels(ranked.filter((r) => r.model.provider === v), 'cheapest'));
  const low = tiedModels(own, 'cheapest');
  return {
    usage: [`${describeUsage(s)}${batch ? ', at batch prices where the vendor has them' : ''}.`, longPromptNote(s)].filter(Boolean).join(' '),
    own: own.map((r) => row(r, '')).join(''),
    others: others.map((r) => row(r, `${r.model.provider}. `)).join(''),
    status: `Cheapest ${brand.name} model: ${listNames(low.map((r) => r.model.name))} at ${usd(low[0].cost)} per month.`,
  };
}
