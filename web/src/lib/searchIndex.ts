import { ALTERNATIVE_PAGE_IDS } from './alternatives';
import { CALCULATORS } from './calculators';
import { closes, eventTitle, isDated, KIND, plannedChanges, stageOn } from './comingChanges';
import { COMPARISONS } from './comparisons';
import { BUILD_DATE, longDate, modelSlug, nextPlan, planPrice, rate, shortName, shutdownDay, usd } from './display';
import { LLM_BRANDS } from './llmBrands';
import { llmPairs } from './llmCompare';
import { rateLabel } from './payments';
import type { SearchEntry } from './search';
import { perThousand } from './searchApis';
import { ram } from './serverLists';
import { listPath } from './serverPrices';
import { millionPrice } from './speech';
import { paidPlan, perGb, trafficPrice } from './storage';
import { storagePairs } from './storageCompare';
import { hourPrice } from './transcription';
import type { Dataset, LlmModel, Service } from './types';

const CATEGORY: Record<string, { kind: string; words: string }> = {
  hosting: { kind: 'Hosting', words: 'host deploy app server website' },
  database: { kind: 'Database', words: 'db sql postgres storage' },
  auth: { kind: 'Sign-in', words: 'auth authentication login users' },
  email: { kind: 'Email', words: 'mail send transactional' },
};

/** Other words for what a page answers. Only what the page really covers. */
const ALSO: Record<string, string> = {
  '/llm/': 'ai model token tokens chatgpt',
  '/llm/shutdown-dates/': 'deprecated deprecation retired sunset end of life model closes',
  '/image-generation-pricing/': 'picture photo dall-e nano banana',
  '/speech-to-text-pricing/': 'stt transcription transcribe whisper audio subtitles',
  '/text-to-speech-pricing/': 'tts voice speech audio elevenlabs',
  '/embedding-pricing/': 'embeddings rag vectors',
  '/vector-database-pricing/': 'rag vectors pgvector semantic',
  '/sandbox-pricing/': 'code interpreter execution microvm agent',
  '/search-api-pricing/': 'serp google bing results web',
  '/ai-agent-cost/': 'coding support bot claude code',
  '/github-copilot-credits/': 'premium requests code review',
  '/hosting-pricing/': 'paas container deploy server app',
  '/vps-pricing/': 'virtual machine droplet cloud server memory ram 1 2 4 8 16 32 64 gb',
  '/bandwidth/': 'egress traffic transfer cdn',
  '/postgres-pricing/': 'database sql',
  '/storage-pricing/': 's3 bucket files blob egress',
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
  '/sso-pricing/': 'saml scim okta enterprise',
  '/email-pricing/': 'transactional send mail',
  '/payment-fees/': 'merchant of record tax checkout stripe paddle',
};

function llmText(m: Pick<LlmModel, 'input_per_1m_usd' | 'output_per_1m_usd'> & Partial<Pick<LlmModel, 'shutdown'>>): string {
  return `${rate(m.input_per_1m_usd)} in, ${rate(m.output_per_1m_usd)} out per 1M tokens${m.shutdown ? `. Shutdown: ${shutdownDay(m.shutdown)}` : ''}`;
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
const COMPANY: [RegExp, string][] = [[/\bamazon\b/i, 'aws'], [/\baws\b/i, 'amazon'], [/\bgoogle\b/i, 'gcp'], [/\bgemini\b/i, 'google'], [/\bmicrosoft\b/i, 'azure'], [/\blinode\b/i, 'akamai'], [/\bblack forest\b/i, 'bfl'], [/\bgpt\b/i, 'openai chatgpt'], [/\bclaude\b/i, 'anthropic']];
const closing = (date: string | null | undefined): string => (date ? `. Shutdown: ${longDate(date)}` : '');

/** Everything on the site that has a name and a price. */
export function searchEntries(ds: Dataset): SearchEntry[] {
  const out: SearchEntry[] = [];
  const add = (kind: string, path: string, name: string, text: string, words = '', weight = 3) => out.push({ kind, path, name, text, words: [words, ...COMPANY.filter(([re]) => re.test(`${name} ${words}`)).map(([, w]) => w)].join(' ').trim(), weight });

  add('Calculator', '/', 'Stack simulator', 'Hosting, database, sign-in, email and AI in one bill, on your own numbers.', 'calculator total infrastructure estimate', 5);
  for (const c of CALCULATORS) add('Calculator', c.path, c.name, c.note, ALSO[c.path], 8);
  for (const b of LLM_BRANDS) add('LLM API', b.path, `${b.name} API pricing`, `Every ${b.name} model we track, with a calculator.`, b.provider, 11);

  for (const s of ds.services) {
    const [first] = s.tiers;
    const next = nextPlan(ds, s);
    add(CATEGORY[s.category].kind, `/services/${s.id}/`, shortName(s.name), `${first.name}: ${planPrice(first.base_usd)}/mo${next ? `. ${next.name}: ${next.price}` : ''}`, `${s.name} ${CATEGORY[s.category].words} ${s.database_engine ?? ''} ${s.sso ? 'sso saml' : ''}`, 7);
  }
  for (const id of ALTERNATIVE_PAGE_IDS) add('Alternatives', `/alternatives/${id}/`, `${shortName(ds.services.find((s) => s.id === id)!.name)} alternatives`, 'What the same usage costs elsewhere.', 'alternative instead replace', 2);
  const nameOf = (id: string) => shortName(ds.services.find((s) => s.id === id)!.name);
  for (const c of COMPARISONS) add('Comparison', `/compare/${c.slug}/`, `${nameOf(c.leftId)} vs ${nameOf(c.rightId)}`, c.angle, 'compare', 3);

  for (const m of ds.models) add('LLM API', `/llm/${modelSlug(m)}/`, m.name, llmText(m), `${m.id} ${m.provider} model token`, 10);
  for (const m of ds.older_models) add('Older LLM', `/llm/${modelSlug(m)}/`, m.name, llmText(m), `${m.id} ${m.provider} model token ${m.shutdown ? `shutdown deprecated replaces replacement ${m.shutdown.api_names.join(' ')}` : ''}`, 6);
  for (const p of llmPairs(ds.models)) add('Comparison', p.path, p.title, 'The same tokens on both models.', 'compare llm', 2);

  for (const g of byName(ds.image_generation)) {
    const low = Math.min(...g.rows.map((r) => r.usd_1k ?? r.usd_2k ?? Infinity));
    add('Image model', '/image-generation-pricing/', withVendor(g.name, g.provider), `From ${rate(low)} an image${closing(g.rows[0].closes)}`, `${g.provider} ${g.rows.flatMap((r) => r.api_names).join(' ')} picture`, 2);
  }
  for (const m of ds.transcription) add('Speech to text', '/speech-to-text-pricing/', withVendor(m.name, m.provider), `${m.estimated ? 'About ' : ''}${hourPrice(m)} an hour of ${m.mode === 'live' ? 'live audio' : 'audio'}${closing(m.closes)}`, `${m.provider} transcription transcribe stt ${m.mode === 'live' ? 'streaming' : ''}`, 2);
  for (const m of ds.text_to_speech) add('Text to speech', '/text-to-speech-pricing/', withVendor(m.name, m.provider), `${millionPrice(m).replace(/^a/, 'A')} per 1M characters${closing(m.closes)}`, `${m.provider} tts voice`, 2);
  for (const m of ds.embeddings) add('Embedding model', '/embedding-pricing/', withVendor(m.name, m.provider), `${rate(m.usd_per_1m_tokens)} per 1M tokens${closing(m.closes)}`, `${m.provider} ${m.api_name} embeddings vector`, 2);
  for (const v of ds.vector_stores) add('Vector database', '/vector-database-pricing/', withVendor(v.name, v.provider), 'Its price for your number of vectors and searches.', `${v.provider} rag embeddings`);
  for (const b of ds.sandboxes) add('AI sandbox', '/sandbox-pricing/', b.name, 'Its price for your runs, minutes and memory.', `${b.provider} code execution agent`);
  for (const a of ds.search_apis) {
    const price = perThousand(a);
    add('Web search API', '/search-api-pricing/', a.name, `${price === undefined ? 'Sold in plans or credits' : price === 0 ? 'The search is free, its tokens are not' : `${rate(price)} per 1,000 searches`}${closing(a.closes)}`, `${a.provider} serp`);
  }

  for (const s of ds.storage) {
    const p = paidPlan(s);
    add('File storage', '/storage-pricing/', s.name, `${p.stored_steps.length > 0 ? `${perGb(p.stored_steps[0].usd_per_gb)} per GB a month. ` : ''}Traffic: ${trafficPrice(p)}`, `${s.vendor} object bucket files blob s3 egress`);
  }
  for (const p of storagePairs(ds)) add('Comparison', p.path, p.title, 'The same files and traffic on both.', 'compare storage', 2);
  for (const l of ds.server_lists) {
    if (!l.service_id) add('Servers', listPath(l), `${l.vendor} pricing`, `${l.servers.length} sizes with processors, disk and traffic.`, 'vps cloud server virtual machine', 5);
    for (const s of l.servers) {
      const p = s.prices.find((x) => x.region === l.regions[0].id) ?? s.prices[0];
      const region = l.regions.find((r) => r.id === p.region)!;
      const only = l.regions.length > 1 && region.id !== 'most' ? ` in ${region.name}` : '';
      add('Server', listPath(l), s.name.toLowerCase().startsWith(l.vendor.split(' ')[0].toLowerCase()) ? s.name : `${l.vendor.replace(' (Akamai)', '')} ${s.name}`, `${usd(p.usd)}/mo${only}: ${s.vcpus} vCPU, ${ram(s.memory_gb)} of memory${s.available ? '' : '. Not on sale when we checked'}`, `${l.vendor} vps ${s.line} ${ram(s.memory_gb)}`, 1);
    }
  }
  for (const h of ds.app_hosts) if (!h.service_id) add('Hosting', '/hosting-pricing/', h.name, 'The same app next to the other hosts.', CATEGORY.hosting.words);

  for (const s of ds.payments) add('Payments', `/payment-fees/#${s.id}`, s.name, rateLabel(s), 'fee checkout merchant of record');
  for (const l of ds.log_costs.filter((x) => !x.service_id)) add('Logs and errors', `/log-pricing/#${l.id}`, l.name, 'What its logs and errors cost.', 'monitoring observability');
  for (const r of ds.github_actions.runners) add('GitHub Actions', '/github-actions-pricing/', `GitHub Actions ${r.name}`, `${rate(r.usd_per_minute)} a minute`, `runner ci ${r.label ?? ''}`, 1);
  for (const p of ds.copilot.plans) add('GitHub Copilot', '/github-copilot-credits/', p.name, `${planPrice(p.price_usd)} a month${p.sold_to === 'person' ? '' : ' for each person'}`, 'github coding assistant', 1);
  for (const l of ds.spend_limits) add('Spending limit', `/spending-limits/#${l.id}`, `${l.name} spending limit`, l.summary.split(/(?<=[.!?]"?) (?=[A-Z])/)[0], 'budget cap', 1);
  for (const c of ds.credits) add('Startup credits', `/credits/${c.id}/`, c.name, c.headline_value_usd > 0 ? `Up to ${planPrice(c.headline_value_usd)} advertised` : 'The vendor names no amount', `${c.provider} startup credit program`);

  const llms = new Set(ds.older_models.flatMap((m) => m.shutdown?.api_names ?? []));
  for (const c of plannedChanges(ds)) {
    if (c.names.length > 0 && c.names.every((n) => llms.has(n))) continue;
    // The list drops a change 60 days after its day.
    const listed = !isDated(c) || stageOn(c, BUILD_DATE) !== 'past';
    if (!listed && !c.path) continue;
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
