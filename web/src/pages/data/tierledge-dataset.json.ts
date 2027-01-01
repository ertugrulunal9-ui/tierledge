import bundle from '../../data/bundle.json';
import { verifiedRange } from '../../lib/display';
import { DATA_LICENSE, SITE_NAME, SITE_URL } from '../../lib/siteConfig';
import type { Dataset } from '../../lib/types';

export async function GET(): Promise<Response> {
  const payload = {
    schema_version: '1.0',
    source: SITE_NAME,
    site_url: `${SITE_URL}/`,
    generated_from: 'crates/engine validated JSON dataset',
    last_updated: verifiedRange(bundle as Dataset).newest,
    license: DATA_LICENSE.name,
    license_url: DATA_LICENSE.url,
    attribution: `${SITE_NAME}, ${SITE_URL}/`,
    license_note: 'Informational pricing snapshot checked by AI agents against public vendor documentation. Confirm final rates directly with providers.',
    counts: {
      services: bundle.services.length,
      storage: bundle.storage.length,
      payments: bundle.payments.length,
      models: bundle.models.length,
      older_models: bundle.older_models.length,
      closing_models: bundle.closing_models.length,
      coming_changes: bundle.coming_changes.length,
      spend_limits: bundle.spend_limits.length,
      project_rules: bundle.project_rules.length,
      copilot_models: bundle.copilot.models.length,
      github_actions_runners: bundle.github_actions.runners.length,
      log_costs: bundle.log_costs.length,
      speech_to_text_models: bundle.transcription.length,
      text_to_speech_models: bundle.text_to_speech.length,
      image_generation_prices: bundle.image_generation.length,
      embedding_models: bundle.embeddings.length,
      vector_stores: bundle.vector_stores.length,
      sandboxes: bundle.sandboxes.length,
      search_apis: bundle.search_apis.length,
      app_hosts: bundle.app_hosts.length,
      server_lists: bundle.server_lists.length,
      open_models: bundle.open_models.length,
      model_hosts: bundle.model_hosts.length,
      coding_tools: bundle.coding_plans.length,
      job_services: bundle.job_services.length,
      cron_services: bundle.cron_services.length,
      support_vendors: bundle.support_plans.length,
      support_included: bundle.support_included.length,
      old_version_offers: bundle.old_versions.length,
      old_version_hosts: bundle.old_version_hosts.length,
      redis_hosts: bundle.redis_hosts.length,
      kubernetes_hosts: bundle.kubernetes_hosts.length,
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
