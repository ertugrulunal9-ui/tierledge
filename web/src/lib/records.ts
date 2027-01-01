import { modelSlug } from './display';
import type { Dataset, RecordUpdate } from './types';

export interface TrackedRecord {
  kind: 'service' | 'payments' | 'storage' | 'model' | 'credit' | 'calculator';
  /** What `record_id` in data/updates.json says. */
  id: string;
  name: string;
  verified: string;
  /** The vendor's own page. */
  url: string;
  /** Our page about it. */
  path: string;
}

/** Records that only one calculator page uses. */
export interface CalculatorSet {
  name: string;
  path: string;
  records: TrackedRecord[];
}

/** An id is unique only within its set, so data/updates.json writes the set in front: "transcription:deepgram-nova-3". */
export function calculatorSets(ds: Dataset): CalculatorSet[] {
  const set = <T extends { last_verified: string }>(key: string, name: string, path: string, rows: T[], of: (r: T) => { id: string; name: string; url: string }): CalculatorSet => ({
    name,
    path,
    records: rows.map((r) => ({ ...of(r), id: `${key}:${of(r).id}`, kind: 'calculator' as const, verified: r.last_verified, path })),
  });
  const vendor = (r: { id: string; provider: string; name: string; source_url: string }) => ({ id: r.id, name: `${r.name} (${r.provider})`, url: r.source_url });
  const service = (id: string) => ds.services.find((s) => s.id === id)?.name ?? id;
  const whole = (key: string, name: string, path: string, verified: string, url: string): CalculatorSet => ({
    name,
    path,
    records: [{ kind: 'calculator', id: key, name, verified, url, path }],
  });
  return [
    set('coming_changes', 'Announced changes', '/price-changes/', ds.coming_changes, (r) => ({ id: r.id, name: `${r.title} (${r.vendor})`, url: r.sources[0] })),
    set('closing_models', 'Closing LLM models', '/llm/shutdown-dates/', ds.closing_models, (r) => ({ id: r.id, name: `${r.api_names[0]} (${r.provider})`, url: r.source_url })),
    set('image_generation', 'Image prices', '/image-generation-pricing/', ds.image_generation, (r) => ({ ...vendor(r), name: `${r.name}${r.quality ? `, ${r.quality}` : ''} (${r.provider})` })),
    set('transcription', 'Speech-to-text prices', '/speech-to-text-pricing/', ds.transcription, (r) => ({ ...vendor(r), name: `${r.name}, ${r.mode} (${r.provider})` })),
    set('text_to_speech', 'Text-to-speech prices', '/text-to-speech-pricing/', ds.text_to_speech, vendor),
    set('embeddings', 'Embedding prices', '/embedding-pricing/', ds.embeddings, vendor),
    set('vector_stores', 'Vector databases', '/vector-database-pricing/', ds.vector_stores, (r) => ({ id: r.id, name: r.name, url: r.sources[0] })),
    set('sandboxes', 'AI sandboxes', '/sandbox-pricing/', ds.sandboxes, (r) => ({ id: r.id, name: r.name, url: r.sources[0] })),
    set('search_apis', 'Web search APIs', '/search-api-pricing/', ds.search_apis, (r) => ({ id: r.id, name: r.name, url: r.sources[0] })),
    set('app_hosts', 'Container and server prices', '/hosting-pricing/', ds.app_hosts, (r) => ({ id: r.id, name: `${r.name} sizes`, url: r.sources[0] })),
    set('server_lists', 'Server price lists', '/vps-pricing/', ds.server_lists, (r) => ({ id: r.id, name: `${r.name}, all sizes`, url: r.sources[0] })),
    set('model_hosts', 'Hosts of open models', '/open-model-pricing/', ds.model_hosts, (r) => ({ id: r.id, name: `${r.name}, open models`, url: r.sources[0] })),
    set('coding_plans', 'AI coding tools', '/ai-coding-pricing/', ds.coding_plans, (r) => ({ id: r.id, name: `${r.name} plans`, url: r.sources[0] })),
    set('job_services', 'Background jobs and queues', '/background-job-pricing/', ds.job_services, (r) => ({ id: r.id, name: r.name, url: r.sources[0] })),
    set('cron_services', 'Cron jobs', '/background-job-pricing/', ds.cron_services, (r) => ({ id: r.id, name: r.name, url: r.sources[0] })),
    set('support_plans', 'Support plans', '/cloud-support-pricing/', ds.support_plans, (r) => ({ id: r.id, name: `${r.name} support plans`, url: r.sources[0] })),
    set('support_included', 'Support of smaller hosts', '/cloud-support-pricing/', ds.support_included, (r) => ({ id: r.id, name: `${r.name} support`, url: r.sources[0] })),
    set('old_versions', 'Old database versions', '/database-extended-support/', ds.old_versions, (r) => ({ id: r.id, name: `Old ${r.engine} versions on ${r.service}`, url: r.sources[0] })),
    set('old_version_hosts', 'Old database versions on smaller hosts', '/database-extended-support/', ds.old_version_hosts, (r) => ({ id: r.id, name: `Old versions on ${r.name}`, url: r.sources[0] })),
    set('kubernetes_hosts', 'Managed Kubernetes prices', '/kubernetes-pricing/', ds.kubernetes_hosts, (r) => ({ id: r.id, name: r.name, url: r.sources[0] })),
    set('redis_hosts', 'Redis and Valkey prices', '/redis-pricing/', ds.redis_hosts, (r) => ({ id: r.id, name: `${r.name}, ${r.variant}`, url: r.sources[0] })),
    whole('redis_extended_support', 'Old Redis versions on Amazon ElastiCache', '/redis-pricing/', ds.redis_extended_support.last_verified, ds.redis_extended_support.sources[0]),
    whole('copilot', 'GitHub Copilot price list', '/github-copilot-credits/', ds.copilot.last_verified, ds.copilot.sources.models),
    whole('github_actions', 'GitHub Actions price list', '/github-actions-pricing/', ds.github_actions.last_verified, ds.github_actions.sources.rates),
    set('log_costs', 'Log prices', '/log-pricing/', ds.log_costs, (r) => ({ id: r.id, name: `${r.name} logs`, url: r.sources[0] })),
    set('spend_limits', 'Spending limits', '/spending-limits/', ds.spend_limits, (r) => ({ id: r.id, name: `${r.name} spending limit`, url: r.sources[0] })),
    set('project_rules', 'Rules for several projects', '/side-projects/', ds.project_rules, (r) => ({ id: r.service_id, name: `${service(r.service_id)} project rules`, url: r.sources[0] })),
  ];
}

/** The records with a page or a row of their own, in the order of the freshness table. */
export function mainRecords(ds: Dataset): TrackedRecord[] {
  return [
    ...ds.services.map((s) => ({ kind: 'service' as const, id: s.id, name: s.name, verified: s.last_verified, url: s.official_url, path: `/services/${s.id}/` })),
    ...ds.payments.map((s) => ({ kind: 'payments' as const, id: s.id, name: s.name, verified: s.last_verified, url: s.official_url, path: '/payment-fees/' })),
    ...ds.storage.map((s) => ({ kind: 'storage' as const, id: s.id, name: s.name, verified: s.last_verified, url: s.official_url, path: '/storage-pricing/' })),
    ...[...ds.models, ...ds.older_models].map((m) => ({ kind: 'model' as const, id: m.id, name: m.name, verified: m.last_verified, url: m.official_url, path: `/llm/${modelSlug(m)}/` })),
    ...ds.credits.map((c) => ({ kind: 'credit' as const, id: c.id, name: c.name, verified: c.last_verified, url: c.official_url, path: `/credits/${c.id}/` })),
  ];
}

/** Everything with a check date. */
export const trackedRecords = (ds: Dataset): TrackedRecord[] => [...mainRecords(ds), ...calculatorSets(ds).flatMap((s) => s.records)];

export const UPDATE_LABEL: Record<RecordUpdate['kind'], string> = {
  correction: 'Correction',
  vendor_change: 'Vendor change',
};

export interface PublicUpdate extends RecordUpdate {
  /** Stable: links and RSS entries use it. */
  anchor: string;
  record: TrackedRecord;
}

/** Corrections of published records and changes by vendors, newest first. */
export function publicUpdates(ds: Dataset): PublicUpdate[] {
  const records = new Map(trackedRecords(ds).map((r) => [r.id, r]));
  return ds.updates.map((u) => ({
    ...u,
    anchor: `${u.date}-${u.record_id.replace(/[^a-z0-9]+/g, '-')}`,
    record: records.get(u.record_id)!,
  }));
}

/** The first data set, December 20, 2026. Its error rate is counted on these ids only, not on records added later. */
const LAUNCH_IDS = new Set([
  'aws-ses', 'better-auth', 'clerk', 'cloudflare', 'flyio', 'github-pages', 'hetzner', 'mongodb-atlas', 'neon', 'netlify', 'postmark',
  'railway', 'resend', 'supabase', 'supabase-auth', 'turso', 'vercel',
  'openai/gpt-6.2-astra', 'openai/gpt-6.2-sol', 'openai/gpt-6-luna', 'anthropic/claude-fable-5.2', 'anthropic/claude-sonnet-5.5',
  'anthropic/claude-haiku-5.5', 'google/gemini-4-carbon', 'google/gemini-4-neon', 'google/gemini-3.8-flash', 'deepseek/deepseek-v4.1-flash',
  'deepseek/deepseek-v4-pro', 'mistral/mistral-large-4',
  'anthropic-startup-program', 'aws-activate-founders', 'aws-activate-portfolio', 'cloudflare-for-startups', 'digitalocean-hatch',
  'elevenlabs-grants', 'github-student-and-startups', 'google-cloud-scale', 'google-cloud-start', 'microsoft-founders-hub',
  'mongodb-for-startups', 'neon-startup-program', 'notion-for-startups', 'nvidia-inception', 'openai-startup-credits', 'ovhcloud-startup',
  'posthog-for-startups', 'scaleway-startup', 'sentry-for-startups', 'supabase-startups',
]);

/** Of the records we launched with, how many needed a correction since. */
export function launchRecord(ds: Dataset): { total: number; corrected: number } {
  const wrong = new Set(ds.updates.filter((u) => u.kind === 'correction').map((u) => u.record_id));
  return { total: LAUNCH_IDS.size, corrected: [...LAUNCH_IDS].filter((id) => wrong.has(id)).length };
}

/** Its page refuses our agents, so nobody has compared the record with it since launch. Undefined once that changes. */
export const uncheckedSinceLaunch = (ds: Pick<Dataset, 'credits'>) => ds.credits.find((c) => c.id === 'scaleway-startup' && c.last_verified === '2026-12-20');

/** How many records of each kind we had to correct. A record that was wrong twice counts once. */
export function correctedRecords(ds: Dataset): (kind: TrackedRecord['kind']) => number {
  const wrong = new Map(publicUpdates(ds).filter((u) => u.kind === 'correction').map((u) => [u.record_id, u.record.kind]));
  return (kind) => [...wrong.values()].filter((k) => k === kind).length;
}

const KIND_WORDS: [TrackedRecord['kind'], string, string][] = [
  ['credit', 'startup credit program', 'startup credit programs'],
  ['service', 'service', 'services'],
  ['storage', 'file storage service', 'file storage services'],
  ['payments', 'payment service', 'payment services'],
  ['model', 'LLM model', 'LLM models'],
  ['calculator', 'calculator record', 'calculator records'],
];

/** "19 startup credit programs, 15 services and 5 LLM models": the kinds of record we corrected. */
export function correctedSentence(ds: Dataset): string {
  const count = correctedRecords(ds);
  const parts = KIND_WORDS.filter(([kind]) => count(kind) > 0).map(([kind, one, many]) => `${count(kind)} ${count(kind) === 1 ? one : many}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join('');
}
