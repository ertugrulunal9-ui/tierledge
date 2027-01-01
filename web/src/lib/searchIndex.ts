import { jobPrice } from './backgroundJobs';
import { ALTERNATIVE_PAGE_IDS } from './alternatives';
import { CALCULATORS } from './calculators';
import { closes, eventTitle, isDated, KIND, plannedChanges, stageOn } from './comingChanges';
import { COMPARISONS } from './comparisons';
import { serviceAnchor } from './oldVersions';
import { BUILD_DATE, longDate, longFrom, modelSlug, nextPlan, planPrice, rate, shortName, shutdownDay, usd } from './display';
import { LLM_BRANDS } from './llmBrands';
import { llmPairs } from './llmCompare';
import { WORKLOADS } from './llm';
import { allHosts, FAMILIES, familyModels, familyPath, hostedSpread, inOut, offers, rankHosted } from './openModels';
import { rateLabel } from './payments';
import { KUBERNETES_EXAMPLES, kubernetesRows } from './kubernetesPrices';
import { REDIS_EXAMPLES, redisName, redisRows } from './redisPrices';
import type { SearchEntry } from './search';
import { perThousand } from './searchApis';
import { ram } from './serverLists';
import { listPath } from './serverPrices';
import { millionPrice } from './speech';
import { paidPlan, perGb, trafficPrice } from './storage';
import { storagePairs } from './storageCompare';
import { hourPrice } from './transcription';
import type { Dataset, LlmModel, Service, StoragePlan, Tier } from './types';

const CATEGORY: Record<string, { kind: string; words: string }> = {
  hosting: { kind: 'Hosting', words: 'host deploy app server website' },
  database: { kind: 'Database', words: 'db sql storage' },
  auth: { kind: 'Sign-in', words: 'auth authentication login users' },
  email: { kind: 'Email', words: 'mail send transactional' },
};

/** Other words for what a page answers. Only what the page really covers. */
const ALSO: Record<string, string> = {
  '/llm/': 'ai model token tokens chatgpt',
  '/open-model-pricing/': 'open source weights inference provider hosted',
  '/llm/shutdown-dates/': 'deprecated deprecation retired sunset end of life model closes',
  '/image-generation-pricing/': 'picture photo dall-e dalle nano banana',
  '/speech-to-text-pricing/': 'stt transcription transcribe whisper audio subtitles',
  '/text-to-speech-pricing/': 'tts voice speech audio elevenlabs',
  '/embedding-pricing/': 'embeddings rag vectors',
  '/vector-database-pricing/': 'rag vectors vectordb pgvector semantic',
  '/sandbox-pricing/': 'code interpreter execution microvm agent',
  '/search-api-pricing/': 'serp google bing results web',
  '/ai-agent-cost/': 'coding support bot claude code',
  '/ai-coding-pricing/': 'cursor claude code codex windsurf copilot subscription ide editor assistant vibe',
  '/github-copilot-credits/': 'premium requests code review',
  '/kubernetes-pricing/': 'k8s cluster container orchestration autopilot control plane',
  '/redis-pricing/': 'cache key-value kv store in-memory memorystore',
  '/hosting-pricing/': 'paas container deploy server app',
  '/vps-pricing/': 'virtual machine droplet cloud server memory ram 1 2 4 8 16 32 64 gb',
  '/bandwidth/': 'egress traffic transfer cdn',
  '/postgres-pricing/': 'postgresql database sql soc2',
  '/database-extended-support/': 'extended support end of life eol outdated upgrade postgres mysql',
  '/storage-pricing/': 's3 bucket files blob egress',
  '/background-job-pricing/': 'queue queues worker workers message cron crontab schedule scheduled scheduler workflow durable execution task async',
  '/log-pricing/': 'logs observability errors monitoring',
  '/github-actions-pricing/': 'ci runner build',
  '/heroku-migration/': 'dyno move alternative',
  '/price-changes/': 'increase calendar announced shutdown',
  '/free-tiers/': 'limits hobby',
  '/spending-limits/': 'budget cap surprise bill',
  '/side-projects/': 'multiple apps hobby',
  '/compare/': 'comparison',
  '/credits/': 'startup program',
  '/auth-pricing/': 'authentication login sign-in users mau',
  '/sso-pricing/': 'saml scim okta enterprise soc2',
  '/email-pricing/': 'transactional send mail',
  '/payment-fees/': 'merchant of record tax checkout stripe paddle',
};

/** One plan with what limits it, so that "$0/mo" never stands alone where it does not hold for everyone. */
function planText(s: Service, t: Tier): string {
  const users = (n: number) => `${n.toLocaleString('en-US')} users`;
  // Only sign-in vendors set a limit in users. For the others `max_mau` is our own estimate of what fits.
  const holds = s.category === 'auth' && t.max_mau > 0 && t.max_mau <= 1_000_000 ? ` up to ${users(t.max_mau)}`
    : t.included_emails_per_month > 0 ? ` with ${t.included_emails_per_month.toLocaleString('en-US')} emails` : '';
  const price = t.base_usd > 0
    ? `${planPrice(t.base_usd)}/mo${s.category === 'email' ? holds : ''}${t.per_seat_usd > 0 ? ` plus ${planPrice(t.per_seat_usd)} for each extra seat` : ''}`
    : t.mau_overage_usd > 0 && t.mau_overage_after > 0 ? `free up to ${users(t.mau_overage_after)}, then $${t.mau_overage_usd} each`
      : t.overage_email_per_1k_usd > 0 && t.included_emails_per_month === 0 ? `${usd(t.overage_email_per_1k_usd)} per 1,000 emails`
        : `$0/mo${holds}`;
  return `${t.name}: ${price}${t.testing_only ? ', for testing only' : t.commercial_allowed ? '' : ', not for business'}`;
}

function serviceText(ds: Dataset, s: Service): string {
  const [first] = s.tiers;
  const next = nextPlan(ds, s);
  if (!next) return planText(s, first);
  // Where a free plan covers many users, the next plan of the same size is not the cheapest one.
  const paid = s.tiers.filter((t) => t.base_usd > first.base_usd && t.commercial_allowed);
  const cheapest = first.base_usd > 0 ? next.tier : paid.reduce((a, b) => (b.base_usd < a.base_usd ? b : a), next.tier);
  return `${planText(s, first)}. ${s.bundled_with_id || next.tier.base_usd === 0 ? `${next.name}: ${next.price}` : planText(s, cheapest)}`;
}

const minimum = (p: StoragePlan): string => {
  if (p.base_usd === 0) return p.minimum_usd > 0 ? `At least ${planPrice(p.minimum_usd)}/mo. ` : '';
  return p.included_stored_gb > 0 ? `${planPrice(p.base_usd)}/mo with ${p.included_stored_gb.toLocaleString('en-US')} GB, then ` : `Needs the ${planPrice(p.base_usd)}/mo plan. `;
};

function llmText(m: Pick<LlmModel, 'input_per_1m_usd' | 'output_per_1m_usd' | 'long_context_threshold_tokens'> & Partial<Pick<LlmModel, 'shutdown'>>): string {
  return `${rate(m.input_per_1m_usd)} in, ${rate(m.output_per_1m_usd)} out per 1M tokens${m.long_context_threshold_tokens ? `, more for prompts ${longFrom(m.long_context_threshold_tokens)} tokens` : ''}${m.shutdown ? `. Shutdown: ${shutdownDay(m.shutdown)}` : ''}`;
}

/** The models with the same name are one result, at the lowest price: "GPT-Image-2.6" in five qualities. */
function byName<T extends { provider: string; name: string }>(rows: T[]): { name: string; provider: string; rows: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const r of rows) groups.set(`${r.provider} ${r.name}`, [...(groups.get(`${r.provider} ${r.name}`) ?? []), r]);
  return [...groups.values()].map((g) => ({ name: g[0].name, provider: g[0].provider, rows: g }));
}
/** "Neural voices" says nothing without its vendor. "Gemini 3.8 Flash TTS" does without "Google Gemini API". */
const withVendor = (name: string, vendor: string): string => (vendor.split(' ').some((w) => w.length > 4 && name.toLowerCase().includes(w.toLowerCase())) ? name : `${vendor} ${name}`);

/** Names of the same company. */
const COMPANY: [RegExp, string][] = [[/\bamazon\b/i, 'aws'], [/\baws\b/i, 'amazon'], [/\bgoogle\b/i, 'gcp'], [/\bgemini\b/i, 'google'], [/\bmicrosoft\b/i, 'azure'], [/\blinode\b/i, 'akamai'], [/\bblack forest\b/i, 'bfl'], [/\bgpt\b/i, 'openai chatgpt'], [/\bclaude\b/i, 'anthropic'], [/\bgrok\b/i, 'spacexsi spacex'], [/\bz\.ai\b/i, 'zhipu zai'], [/\bgpt-oss\b/i, 'gptoss']];
const closing = (date: string | null | undefined): string => (date ? `. Shutdown: ${longDate(date)}` : '');

/** Everything on the site that has a name and a price. */
export function searchEntries(ds: Dataset): SearchEntry[] {
  const out: SearchEntry[] = [];
  const add = (kind: string, path: string, name: string, text: string, words = '', weight = 3) => out.push({ kind, path, name, text, words: [words, ...COMPANY.filter(([re]) => re.test(`${name} ${words}`)).map(([, w]) => w)].join(' ').trim(), weight });

  add('Calculator', '/', 'Stack simulator', 'Hosting, database, sign-in, email and AI in one bill, on your own numbers.', 'calculator total infrastructure estimate', 5);
  for (const c of CALCULATORS) add('Calculator', c.path, c.name, c.note, ALSO[c.path], 8);
  for (const b of LLM_BRANDS) add('LLM API', b.path, `${b.name} API pricing`, `Every ${b.name} model we track, with a calculator.`, `${b.provider} ${b.others?.names ?? ''}`.trim(), 11);

  for (const s of ds.services) {
    add(CATEGORY[s.category].kind, `/services/${s.id}/`, shortName(s.name), serviceText(ds, s), `${s.name} ${CATEGORY[s.category].words} ${s.database_engine ?? ''} ${s.database_engine === 'Postgres' ? 'postgresql' : ''} ${s.sso ? 'sso saml' : ''} ${s.tiers.some((t) => t.soc2_included) ? 'soc2 soc 2' : ''} ${s.tiers.map((t) => t.name).join(' ')}`, 7);
  }
  for (const id of ALTERNATIVE_PAGE_IDS) add('Alternatives', `/alternatives/${id}/`, `${shortName(ds.services.find((s) => s.id === id)!.name)} alternatives`, 'What the same usage costs elsewhere.', 'alternative instead replace', 2);
  const nameOf = (id: string) => shortName(ds.services.find((s) => s.id === id)!.name);
  for (const c of COMPARISONS) add('Comparison', `/compare/${c.slug}/`, `${nameOf(c.leftId)} vs ${nameOf(c.rightId)}`, c.angle, 'compare', 3);

  for (const m of ds.models) add('LLM API', `/llm/${modelSlug(m)}/`, m.name, llmText(m), `${m.id} ${m.provider} model token`, 10);
  for (const m of ds.older_models) add('Older LLM', `/llm/${modelSlug(m)}/`, m.name, llmText(m), `${m.id} ${m.provider} model token ${m.shutdown ? `shutdown deprecated replaces replacement ${m.shutdown.api_names.join(' ')}` : ''}`, 6);
  for (const p of llmPairs(ds.models)) add('Comparison', p.path, p.title, 'The same tokens on both models.', 'compare llm', 2);

  for (const f of FAMILIES) add('Open models', familyPath(f.slug), f.slug === 'deepseek' ? 'DeepSeek on other hosts' : `${f.name} API pricing by host`, `${familyModels(ds, f.slug).length} models with a calculator.`, `${[...new Set(familyModels(ds, f.slug).map((m) => m.maker))].join(' ')} open source model`, f.slug === 'deepseek' ? 4 : 10);
  for (const m of ds.open_models) {
    const all = offers(ds, m.id);
    const { low, hosts } = hostedSpread(rankHosted(ds, m.id, WORKLOADS[0]));
    const same = hosts > 1 && all.every((o) => inOut(o.price) === inOut(low.price));
    const where = same ? allHosts(hosts) : `${low.host.name}${low.price.when === 'Other hours' ? ' outside peak hours' : ''}${hosts > 1 ? `, and on ${hosts - 1} other host${hosts > 2 ? 's' : ''}` : ''}`;
    add('Open model', familyPath(m.family), m.name, `${inOut(low.price)} per 1M tokens on ${where}`, `${m.id} ${m.maker} open source model token`, m.family === 'deepseek' ? 3 : 7);
  }
  const madeBy = new Map(ds.open_models.map((m) => [m.id, m.maker]));
  for (const h of ds.model_hosts) if (h.prices.some((p) => madeBy.get(p.model) !== h.makes) && !FAMILIES.some((f) => f.name === h.name)) add('Model host', `/open-model-pricing/#host-${h.id}`, h.name, `Its rules, and ${new Set(h.prices.map((p) => p.model)).size} open models with prices.`, 'inference provider open source models api', 4);

  for (const g of byName(ds.image_generation)) {
    const low = Math.min(...g.rows.map((r) => r.usd_1k ?? r.usd_2k ?? Infinity));
    add('Image model', '/image-generation-pricing/', withVendor(g.name, g.provider), `From ${rate(low)} an image${closing(g.rows[0].closes)}`, `${g.provider} ${g.rows.flatMap((r) => r.api_names).join(' ')} picture`, 2);
  }
  for (const m of ds.transcription) add('Speech to text', '/speech-to-text-pricing/', withVendor(m.name, m.provider), `${hourPrice(m).replace(/^a/, 'A')} an hour of ${m.mode === 'live' ? 'live audio' : 'audio'}${closing(m.closes)}`, `${m.provider} transcription transcribe stt ${m.mode === 'live' ? 'streaming' : ''}`, 2);
  for (const m of ds.text_to_speech) add('Text to speech', '/text-to-speech-pricing/', withVendor(m.name, m.provider), `${millionPrice(m).replace(/^a/, 'A')} per 1M characters${closing(m.closes)}`, `${m.provider} tts voice`, 2);
  for (const m of ds.embeddings) add('Embedding model', '/embedding-pricing/', withVendor(m.name, m.provider), `${rate(m.usd_per_1m_tokens)} per 1M tokens${closing(m.closes)}`, `${m.provider} ${m.api_name} embeddings vector`, 2);
  for (const v of ds.vector_stores) add('Vector database', '/vector-database-pricing/', withVendor(v.name, v.provider), 'Its price for your number of vectors and searches.', `${v.provider} vectordb rag embeddings`);
  for (const b of ds.sandboxes) add('AI sandbox', '/sandbox-pricing/', b.name, 'Its price for your runs, minutes and memory.', `${b.provider} code execution agent`);
  for (const a of ds.search_apis) {
    const price = perThousand(a);
    add('Web search API', '/search-api-pricing/', a.name, `${price === undefined ? 'Sold in plans or credits' : price === 0 ? 'The search is free, its tokens are not' : `${rate(price)} per 1,000 searches`}${closing(a.closes)}`, `${a.provider} serp`);
  }

  for (const s of ds.storage) {
    const p = paidPlan(s);
    add('File storage', '/storage-pricing/', s.name, `${minimum(p)}${p.stored_steps.length > 0 ? `${perGb(p.stored_steps[0].usd_per_gb)} per GB a month. ` : ''}Traffic: ${trafficPrice(p)}`, `${s.vendor} object bucket files blob s3 egress`);
  }
  for (const p of storagePairs(ds)) add('Comparison', p.path, p.title, 'The same files and traffic on both.', 'compare storage', 2);
  for (const l of ds.server_lists) {
    if (!l.service_id) add('Servers', listPath(l), `${l.vendor} pricing`, `${l.servers.length} sizes with processors, disk and traffic.`, 'vps cloud server virtual machine', 5);
    for (const s of l.servers) {
      const p = s.prices.find((x) => x.region === l.regions[0].id) ?? s.prices[0];
      const region = l.regions.find((r) => r.id === p.region)!;
      const only = l.regions.length > 1 && region.id !== 'most' ? ` in ${region.name.replace(/^Up to/, 'up to')}` : '';
      add('Server', listPath(l), s.name.toLowerCase().startsWith(l.vendor.split(' ')[0].toLowerCase()) ? s.name : `${l.vendor.replace(' (Akamai)', '')} ${s.name}`, `${usd(p.usd)}/mo${only}: ${s.vcpus} vCPU, ${ram(s.memory_gb)} of memory${s.available ? '' : '. Not on sale when we checked'}`, `${l.vendor} vps ${s.line} ${ram(s.memory_gb)}`, 1);
    }
  }
  for (const h of ds.app_hosts) if (!h.service_id) add('Hosting', '/hosting-pricing/', h.name, 'The same app next to the other hosts.', CATEGORY.hosting.words);

  for (const s of ds.payments) add('Payments', `/payment-fees/#${s.id}`, s.name, `${rateLabel(s)}${s.closes_on ? `. Stops on ${longDate(s.closes_on)}` : ''}`, 'fee checkout merchant of record');
  for (const l of ds.log_costs.filter((x) => !x.service_id)) add('Logs and errors', `/log-pricing/#${l.id}`, l.name, 'What its logs and errors cost.', 'monitoring observability');
  for (const r of ds.github_actions.runners) add('GitHub Actions', '/github-actions-pricing/', `GitHub Actions ${r.name}`, `${rate(r.usd_per_minute)} a minute`, `runner ci ${r.label ?? ''}`, 1);
  for (const j of ds.job_services) add('Background jobs', `/background-job-pricing/#${j.id}`, j.name, jobPrice(j), `${j.provider} background jobs queue worker workflow durable execution`, 4);
  for (const c of ds.cron_services) add('Cron jobs', `/background-job-pricing/#${c.id}`, c.name, `Free: ${c.free[0].toLowerCase()}${c.free.slice(1)}`, `${c.provider} cron schedule scheduler scheduled`, 2);
  for (const v of ds.support_plans) {
    const low = v.plans.filter((p) => !p.ended && p.min_usd > 0).reduce((a, b) => (b.min_usd < a.min_usd ? b : a));
    add('Support plans', `/cloud-support-pricing/#${v.id}`, `${v.name} support plans`, `${low.name} from ${planPrice(low.min_usd)} a month${low.rates.length > 0 ? `, or ${low.rates[0].pct}% of the bill` : ''}`, `cost pricing technical help ticket ${v.plans.map((p) => p.name).join(' ')}`, 3);
  }
  for (const o of ds.old_versions) {
    const { first_usd } = o.regions[0];
    add('Old database versions', `/database-extended-support/#${serviceAnchor(o.service)}`, `Old ${o.engine} versions on ${o.service}`, `$${first_usd.toFixed(2)} extra per vCPU and hour`, `extended support end of life eol outdated upgrade rds ${o.engine === 'PostgreSQL' ? 'postgres' : ''} ${o.versions.map((v) => `${v.version} ${o.engine.toLowerCase()}${v.version}`).join(' ')}`, 2);
  }
  const K8S: Record<string, string> = { 'amazon-eks': 'eks aws', 'google-gke': 'gke autopilot', 'azure-aks': 'aks', 'digitalocean-kubernetes': 'doks', 'linode-lke': 'lke akamai' };
  for (const { host, est } of kubernetesRows(ds, KUBERNETES_EXAMPLES[0].state)) {
    add('Kubernetes', `/kubernetes-pricing/#${host.id}`, host.name, `${planPrice(est!.monthly_usd)} a month for three small nodes`, `kubernetes k8s cluster ${K8S[host.id] ?? ''}`, 5);
  }
  add('Kubernetes', '/kubernetes-pricing/#old-versions', 'Old Kubernetes versions', 'What they cost extra at AWS, Google and Azure, and when each one ends', 'extended support eks gke aks upgrade end of life eol version k8s', 5);
  for (const { host, est } of redisRows(ds, REDIS_EXAMPLES[0].state)) {
    add('Redis', `/redis-pricing/#${host.id}`, redisName(host), est ? `${planPrice(est.monthly_usd)} a month for 1 GB of data` : 'No plan for 1 GB of data', `redis valkey cache key-value kv store in-memory ${host.id.startsWith('upstash') ? 'fly.io' : ''}`, 5);
  }
  // Other names that people type for these tools.
  const alsoCalled: Record<string, string> = { 'Grok Build': 'supergrok', Cursor: 'anysphere', 'JetBrains AI': 'junie air assistant', Amp: 'ampcode sourcegraph' };
  for (const t of ds.coding_plans.filter((x) => x.id !== 'github-copilot')) {
    const paid = t.plans.filter((p) => p.monthly_usd > 0);
    const low = paid.reduce((a, b) => (b.monthly_usd < a.monthly_usd ? b : a));
    const text = `${low.name} from ${planPrice(low.monthly_usd)} a month${t.plans.some((p) => p.monthly_usd === 0) ? ', and a free plan' : ''}`;
    const words = `${t.vendor} ai coding tool editor ide agent plan subscription ${t.plans.map((p) => p.name).join(' ')}`;
    add('AI coding tool', `/ai-coding-pricing/#${t.id}`, `${t.name} plans`, text, `${words} ${alsoCalled[t.name] ?? ''}`, 6);
    if (t.former) add('AI coding tool', `/ai-coding-pricing/#${t.former.name.toLowerCase()}`, t.former.name, `Now ${t.name}. ${text}`, `${words} ${alsoCalled[t.former.name] ?? ''}`, 9);
  }
  for (const p of ds.copilot.plans) add('GitHub Copilot', '/github-copilot-credits/', p.name, `${planPrice(p.price_usd)} a month${p.sold_to === 'person' ? '' : ' for each person'}`, 'github coding assistant', 1);
  for (const l of ds.spend_limits) add('Spending limit', `/spending-limits/#${l.id}`, `${l.name} spending limit`, l.summary, 'budget cap', 1);
  for (const c of ds.credits) add('Startup credits', `/credits/${c.id}/`, c.name, c.headline_value_usd > 0 ? `Up to ${planPrice(c.headline_value_usd)} advertised` : 'The vendor names no amount', `${c.provider} startup credit program`);

  const llms = new Set(ds.older_models.flatMap((m) => m.shutdown?.api_names ?? []));
  for (const c of plannedChanges(ds)) {
    if (c.names.length > 0 && c.names.every((n) => llms.has(n))) continue;
    // The list drops a change 60 days after its day.
    const listed = !isDated(c) || stageOn(c, BUILD_DATE) !== 'past';
    if (!listed && !c.path) continue;
    if (c.kind === 'offer' && isDated(c) && stageOn(c, BUILD_DATE) !== 'ahead') continue;
    add(KIND[c.kind].label, c.path || `/price-changes/#${c.id}`, isDated(c) ? eventTitle(c) : `${c.vendor}: ${c.title}`, isDated(c) ? `${c.earliest ? 'Not before ' : ''}${longDate(c.date)}` : c.when, `${c.names.join(' ')} price change${closes(c) ? ' shutdown deprecated' : ''}`, 2);
  }
  for (const [name, path, text] of [
    ['Methodology', '/methodology/', 'How we count users, traffic and tokens.'],
    ['About TierLedge', '/about/', 'Who runs the site and how prices are checked.'],
    ['Corrections', '/corrections/', 'What was wrong or has changed.'],
    ['All services', '/services/', 'Every service and model with its first plan.'],
  ]) add('About the data', path, name, text, '', 1);
  return out;
}
