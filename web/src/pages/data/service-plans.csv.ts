import rawBundle from '../../data/bundle.json';
import { csvResponse } from '../../lib/csv';
import type { Dataset } from '../../lib/types';

const bundle = rawBundle as unknown as Dataset;

/** What the vendors publish. The user limits and usage rates of the simulator are our estimates, so they stay out. */
export function GET(): Response {
  return csvResponse(bundle.services.flatMap((s) => s.tiers.map((t) => ({
    service_id: s.id,
    service: s.name,
    category: s.category,
    plan: t.name,
    base_usd_per_month: t.base_usd,
    extra_seat_usd_per_month: t.per_seat_usd,
    commercial_use_allowed: t.commercial_allowed,
    soc2_report: t.soc2_included,
    notes: t.caveat,
    last_verified: s.last_verified,
    source_url: s.official_url,
  }))));
}
