import rawBundle from '../../data/bundle.json';
import { csvResponse } from '../../lib/csv';
import { isEstimatedPlan } from '../../lib/display';
import type { Dataset } from '../../lib/types';

const bundle = rawBundle as unknown as Dataset;

/**
 * Plan prices. `price_is_estimate` marks those that count usage we estimated; the notes say how.
 * An empty seat price means the plan takes no more members, 0 that they are free.
 */
export function GET(): Response {
  return csvResponse(bundle.services.flatMap((s) => s.tiers.map((t) => ({
    service_id: s.id,
    service: s.name,
    category: s.category,
    plan: t.name,
    base_usd_per_month: t.base_usd,
    price_is_estimate: isEstimatedPlan(t),
    extra_seat_usd_per_month: t.per_seat_usd === 0 && t.included_seats < 100 ? null : t.per_seat_usd,
    commercial_use_allowed: t.commercial_allowed,
    soc2_report: t.soc2_included,
    notes: t.caveat,
    last_verified: s.last_verified,
    source_url: s.official_url,
  }))));
}
