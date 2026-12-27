import bundle from '../../data/bundle.json';
import { verifiedRange } from '../../lib/display';
import { SITE_NAME, SITE_URL } from '../../lib/siteConfig';
import type { Dataset } from '../../lib/types';

export async function GET(): Promise<Response> {
  const payload = {
    schema_version: '1.0',
    source: SITE_NAME,
    site_url: `${SITE_URL}/`,
    generated_from: 'crates/engine validated JSON dataset',
    last_updated: verifiedRange(bundle as Dataset).newest,
    license_note: 'Informational pricing snapshot checked by AI agents against public vendor documentation. Confirm final rates directly with providers.',
    counts: {
      services: bundle.services.length,
      storage: bundle.storage.length,
      payments: bundle.payments.length,
      models: bundle.models.length,
      older_models: bundle.older_models.length,
      spend_limits: bundle.spend_limits.length,
      credits: bundle.credits.length,
      presets: bundle.presets.length,
      changelog: bundle.changelog.length,
      updates: bundle.updates.length,
    },
    data: bundle,
  };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
