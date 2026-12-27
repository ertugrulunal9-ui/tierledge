import rawBundle from '../../data/bundle.json';
import { csvResponse } from '../../lib/csv';
import { BUILD_DATE } from '../../lib/display';
import { applyScheduledPrices } from '../../lib/pricing';
import type { Dataset } from '../../lib/types';

const bundle = applyScheduledPrices(rawBundle as unknown as Dataset, BUILD_DATE);

export function GET(): Response {
  return csvResponse([...bundle.models, ...bundle.older_models].map((m) => ({
    id: m.id,
    provider: m.provider,
    model: m.name,
    input_per_1m_usd: m.input_per_1m_usd,
    cached_input_per_1m_usd: m.cached_input_per_1m_usd,
    output_per_1m_usd: m.output_per_1m_usd,
    cache_write_per_1m_usd: m.cache_write_per_1m_usd,
    batch_discount_pct: m.batch_discount_pct,
    context_window_tokens: m.context_window_tokens,
    max_input_tokens: m.max_input_tokens,
    long_context_above_input_tokens: m.long_context_threshold_tokens,
    long_context_input_per_1m_usd: m.long_context_input_per_1m_usd,
    long_context_cached_input_per_1m_usd: m.long_context_cached_input_per_1m_usd,
    long_context_output_per_1m_usd: m.long_context_output_per_1m_usd,
    next_price_from: m.scheduled_price?.effective_date,
    next_input_per_1m_usd: m.scheduled_price?.input_per_1m_usd,
    next_cached_input_per_1m_usd: m.scheduled_price?.cached_input_per_1m_usd,
    next_output_per_1m_usd: m.scheduled_price?.output_per_1m_usd,
    newer_model: m.successor_id,
    shutdown_date: m.shutdown?.date,
    shutdown_date_is_earliest: m.shutdown ? m.shutdown.earliest : null,
    last_verified: m.last_verified,
    source_url: m.official_url,
  })));
}
