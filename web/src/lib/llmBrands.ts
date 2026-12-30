import { esc, listNames, longFrom, modelSlug, rate, shutdownDay, usd } from './display';
import { batchPrices, describeUsage, longPromptNote, offPeakPrices, onSuccessor, priceGap, rankModels, tiedModels, type LlmState, type RankedModel } from './llm';
import type { LlmModel } from './types';

export interface LlmBrand {
  provider: string;
  slug: string;
  /** What people call the API: "Claude", not "Anthropic". */
  name: string;
  path: string;
  /** Charges on the vendor's pages that a price per token leaves out. Read on 25 December 2026, those of xAI on 29 December. */
  extra: string;
  /** What the vendor says about the time a batch takes, where it promises none. */
  batchNote?: string;
  /** What its cache needs to work well. */
  cacheNote?: string;
  /** Models we do not price on their own: what they cost, and the names people search for. */
  others?: { note: string; names: string };
}

/** Vendors with a page of their own: those with several tracked models. */
export const LLM_BRANDS: LlmBrand[] = [
  { provider: 'OpenAI', slug: 'openai', name: 'OpenAI', extra: 'OpenAI adds 10% when requests have to be processed in one region, on models released since March 5, 2026.' },
  { provider: 'Anthropic', slug: 'claude', name: 'Claude', extra: 'Anthropic adds 10% if you ask for processing in the US only, on Claude 4.6 and later models.' },
  { provider: 'Google', slug: 'gemini', name: 'Gemini', extra: 'Google bills storage by the hour for caches you create yourself. Its automatic caching has no storage fee.' },
  { provider: 'xAI', slug: 'grok', name: 'Grok', extra: 'xAI adds 10% when a request uses its US regional endpoint, which serves only Grok 4.7 and 4.6, and doubles every rate with priority processing. A request that breaks its usage rules is still billed, and one that its Responses API blocks before answering costs $0.05. The xAI docs now carry the company name SpaceXSI.',
    batchNote: 'xAI says that most batches are done within 24 hours, and guarantees no time.',
    cacheNote: 'Send a prompt_cache_key with each request, or on Chat Completions the x-grok-conv-id header: xAI says that without it you often pay the full input price.',
    others: {
      note: 'xAI also sells three Grok 4.20 models at the rates of Grok 4.3. The old grok-3, grok-4-0709, grok-4-fast and grok-4-1-fast names still work, but Grok 4.3 answers them and you pay its rates. xAI sent grok-code-fast-1 to grok-build-0.1, which closed on November 19, 2026.',
      names: 'grok-4.20 grok-3 grok-4-0709 grok-4-fast grok-4-1-fast grok-code-fast-1 grok-build',
    } },
  { provider: 'DeepSeek', slug: 'deepseek', name: 'DeepSeek', extra: '' },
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
      ...(limit ? [row(m, `${longFrom(m.long_context_threshold_tokens!)} input tokens`, true)] : []),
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
  /** Table rows of the vendor's older models, with what the newer one costs instead. */
  older: string;
  status: string;
}

/** What this usage costs on every model of one vendor. The page and its calculator print the same rows. */
export function brandBill(models: LlmModel[], olderModels: LlmModel[], brand: LlmBrand, s: LlmState): BrandBill {
  const batch = s.batch === 1;
  const rank = (ms: LlmModel[]) => rankModels(batch ? ms.map(batchPrices) : ms, s);
  const ranked = rank(models);
  const row = ({ model: m, est, cost, rates }: RankedModel, note: string, last = rate((cost / (s.requestsPerDay * 30)) * 1000)) => {
    const badges = `${est.cliffs.length > 0 ? ' <span class="badge badge-cliff">Long-context rate</span>' : ''}${batch && m.batch_discount_pct === null ? ' <span class="badge badge-neutral">No batch price</span>' : ''}`;
    return `<tr><td><a href="/llm/${esc(modelSlug(m))}/#calculator"><strong>${esc(m.name)}</strong></a>${badges}<div class="field-note">${esc(note)}${rate(rates.input)} in, ${rate(rates.output)} out</div></td><td class="num"><strong>${usd(cost)}</strong></td><td class="num">${last}</td></tr>`;
  };
  const own = ranked.filter((r) => r.model.provider === brand.provider);
  const vendors = [...new Set(ranked.filter((r) => r.model.provider !== brand.provider).map((r) => r.model.provider))];
  const others = vendors.flatMap((v) => tiedModels(ranked.filter((r) => r.model.provider === v), 'cheapest'));
  const older = rank(olderModels.filter((m) => m.provider === brand.provider)).map((r) => {
    const newer = ranked.find((x) => x.model.id === r.model.successor_id)!;
    const [{ cost, est }] = rankModels([newer.model], onSuccessor(r.model, s));
    const extra = r.model.successor_extra_tokens_pct;
    return row(r, r.model.shutdown ? `Shutdown date: ${shutdownDay(r.model.shutdown)}. ` : '', `${usd(cost)}<div class="field-note">${esc(newer.model.name)}${extra ? `, ${extra}% more tokens` : ''}${est.cliffs.length > 0 ? ', long-context rate' : ''}</div><div class="field-note">${priceGap(r.cost, cost) || 'same price'}</div>`);
  });
  const low = tiedModels(own, 'cheapest');
  return {
    usage: [`${describeUsage(s)}${batch ? ', at batch prices where the vendor has them' : ''}.`, longPromptNote([...own.map((r) => r.model), ...olderModels.filter((m) => m.provider === brand.provider)], s)].filter(Boolean).join(' '),
    own: own.map((r) => row(r, '')).join(''),
    others: others.map((r) => row(r, `${r.model.provider}. `)).join(''),
    older: older.join(''),
    status: `Cheapest current ${brand.name} model: ${listNames(low.map((r) => r.model.name))} at ${usd(low[0].cost)} per month.`,
  };
}
