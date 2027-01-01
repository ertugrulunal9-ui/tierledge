import { JOB_EXAMPLES, jobMonth, rankJobs } from './backgroundJobs';
import { oldVersionExamples, oldVersionRows } from './oldVersions';
import { KUBERNETES_EXAMPLES, kubernetesRows } from './kubernetesPrices';
import { REDIS_EXAMPLES, redisName, redisRows } from './redisPrices';
import { planName, rankSupport, SUPPORT_EXAMPLES, supportMonth } from './supportPlans';
import { CODING_EXAMPLES, rankCoding, toolName } from './codingPlans';
import bundle from '../data/bundle.json';
import { count as actionCount, minutesFor } from './actions';
import { ALTERNATIVE_PAGE_IDS } from './alternatives';
import { buildScenarioInputs, COMPARISONS } from './comparisons';
import { evaluateCredits } from './credits';
import { BUILD_DATE, freeTierKind, isPeakPriced, latestOf, longDate, modelSlug, monthYear, planPrice, rate, shortName, usd } from './display';
import { EMAIL_EXAMPLES, rankEmail } from './emailPrices';
import { HOSTING_EXAMPLES, rankHosts } from './hostingPrices';
import { describeApp, HEROKU_START, priceMove } from './heroku';
import { describeSales, PAYMENT_START, rankPayments } from './payments';
import { count as creditCount, COPILOT_TASKS, copilotStart, modelRows } from './copilot';
import { billsLogs, describeLogs, LOG_START, rankLogs } from './logs';
import { plainName, PROJECT_START, rankProjects } from './projects';
import { describeUsage, onSuccessor, rankModels, WORKLOADS } from './llm';
import { LLM_BRANDS } from './llmBrands';
import { llmPairs } from './llmCompare';
import { applyScheduledPrices, estimateLayer, lastDayBefore, priceLabel, simulateStack } from './pricing';
import { DEFAULT_PROFILE } from './profileStore';
import { rankCategory } from './ranking';
import { correctedRecords, trackedRecords } from './records';
import { growth } from './serviceCalculator';
import { canonicalUrl } from './siteConfig';
import { billOn, closingLlms, evenAt } from './shutdowns';
import { AUTH_EXAMPLES, rankAuth } from './authPrices';
import { DATABASE_EXAMPLES, rankDatabases } from './databasePrices';
import { FAMILIES, familyPath, hostedSpread, rankHosted } from './openModels';
import { cores, ownLists, ram, stock } from './serverLists';
import { listPath, rankServers, SERVER_EXAMPLES } from './serverPrices';
import { describeSso, rankSso, SSO_START } from './sso';
import { describeStorage, rankStorage, STORAGE_START, STORAGE_USES } from './storage';
import { cheaperStorage, storagePairs } from './storageCompare';
import { millionPrice } from './speech';
import { imageLabel } from './images';
import { rankSandboxes, SANDBOX_EXAMPLES } from './sandboxes';
import { AGENT_EXAMPLES, rankAgents } from './agents';
import { rankSearches, SEARCH_EXAMPLES } from './searchApis';
import { rankVectors, VECTOR_EXAMPLES } from './vectors';
import { hourPrice } from './transcription';
import { dayLabel, isDated, plannedChanges, stageOn } from './comingChanges';
import type { Dataset, LlmModel } from './types';

export interface ShareRow {
  label: string;
  /** One value, or one for each column. */
  values: string[];
  /** The row the page is about. */
  lead?: boolean;
}

/** What the picture of a page shows when its link is shared. Every amount also stands in the page's own text (check-site.mjs). */
export interface ShareCard {
  section: string;
  title: string;
  note: string;
  /** Month of the price check. */
  checked: string;
  columns?: [string, string];
  rows: ShareRow[];
}

const ds = applyScheduledPrices(bundle as Dataset, BUILD_DATE);
const cards = new Map<string, ShareCard>();
const month = (...dates: string[]) => monthYear(latestOf(...dates));
const count = (n: number) => n.toLocaleString('en-US');

/** The three cheapest and the dearest, which show the spread of a longer list. */
const spread = <T>(sorted: T[]): T[] => (sorted.length <= 4 ? sorted : [...sorted.slice(0, 3), sorted[sorted.length - 1]]);
const ofMany = (costs: number[], what: string) => {
  if (costs.length <= 4) return '';
  const tied = Math.abs(costs[costs.length - 1] - costs[costs.length - 2]) < 1e-9;
  return `The 3 cheapest and ${tied ? 'one of the two dearest' : 'the dearest'} of ${costs.length} ${what}.`;
};
const sentence = (...parts: string[]) => parts.filter(Boolean).join(' ');

// Home: the example stack the simulator opens with.
const preset = ds.presets[0];
const stack = simulateStack(ds, preset);
const layers = [...stack.layers].sort((a, b) => b.monthly_usd - a.monthly_usd).slice(0, 3);
cards.set('/', {
  section: 'Stack cost simulator',
  title: 'What will your stack cost?',
  note: `Example: ${count(preset.mau)} monthly users, ${preset.seats} developers, ${count(preset.ai_requests_per_day)} AI requests a day.`,
  checked: month(...ds.services.map((s) => s.last_verified)),
  rows: [...layers.map((l) => ({ label: shortName(l.service_name), values: [usd(l.monthly_usd)] })), { label: `All ${stack.layers.length} services, per month`, values: [usd(stack.total_monthly_usd)], lead: true }],
});

// LLM prices.
const [chat] = WORKLOADS;
const bill = (m: LlmModel, w: (typeof WORKLOADS)[number]) => usd(rankModels([m], w)[0].cost);
const byWorkload = WORKLOADS.map((w) => rankModels(ds.models, w));
cards.set('/llm/', {
  section: 'LLM API prices',
  title: `${ds.models.length} LLM APIs, one workload at a time`,
  note: 'Monthly bill on the cheapest and the dearest current model.',
  checked: month(...ds.models.map((m) => m.last_verified)),
  columns: ['Cheapest', 'Dearest'],
  rows: WORKLOADS.map((w, i) => ({ label: w.label, values: [usd(byWorkload[i][0].cost), usd(byWorkload[i][byWorkload[i].length - 1].cost)] })),
});
const until = (...ms: LlmModel[]) => {
  const dates = ms.flatMap((m) => m.scheduled_price?.effective_date ?? []).sort();
  return dates.length > 0 ? `Prices through ${lastDayBefore(dates[0])}.` : '';
};
for (const m of [...ds.models, ...ds.older_models]) {
  const newer = ds.models.find((x) => x.id === m.successor_id);
  cards.set(`/llm/${modelSlug(m)}/`, {
    section: 'LLM API prices',
    title: `${m.name} API pricing`,
    note: sentence(`${rate(m.input_per_1m_usd)} in, ${rate(m.output_per_1m_usd)} out, ${rate(m.cached_input_per_1m_usd)} cached per 1M tokens.`, until(m, ...(newer ? [newer] : [])), m.successor_extra_tokens_pct ? `${newer!.name} with ${m.successor_extra_tokens_pct}% more tokens for the same text.` : ''),
    checked: month(m.last_verified),
    ...(newer ? { columns: [m.name, newer.name] as [string, string] } : {}),
    rows: WORKLOADS.map((w) => ({ label: newer ? w.label : `${w.label}, per month`, values: [bill(m, w), ...(newer ? [bill(newer, onSuccessor(m, w))] : [])] })),
  });
}
const [goneFirst] = closingLlms(ds);
const goneMini = closingLlms(ds).find((m) => m.id === 'openai/gpt-4o-mini')!;
const goneNewer = ds.models.find((m) => m.id === goneMini.successor_id)!;
cards.set('/llm/shutdown-dates/', {
  section: 'LLM shutdown dates',
  title: 'GPT-4o closes. What does the replacement cost?',
  note: `Shutdown date: ${longDate(goneFirst.shutdown.date)}. Support chatbot, per month. Above ${count(evenAt(goneNewer, goneMini, chat)!)} thinking tokens a request ${goneNewer.name} costs more than ${goneMini.name}.`,
  checked: month(goneMini.last_verified),
  columns: ['Before', goneNewer.name],
  rows: closingLlms(ds).filter((m) => m.shutdown.date === goneFirst.shutdown.date).map((m) => ({ label: m.name, values: [bill(m, chat), usd(billOn(goneNewer, m, chat, 0).cost)] })),
});
for (const brand of LLM_BRANDS) {
  const ranked = rankModels(ds.models.filter((m) => m.provider === brand.provider), chat);
  const shown = spread(ranked);
  cards.set(brand.path, {
    section: 'LLM API prices',
    title: `${brand.name} API pricing`,
    note: sentence(`${chat.label}: ${describeUsage(chat)}.`, ofMany(ranked.map((r) => r.cost), 'current models'), until(...shown.map((r) => r.model))),
    checked: month(...ranked.map((r) => r.model.last_verified)),
    rows: shown.map((r) => ({ label: r.model.name, values: [`${usd(r.cost)}/mo`] })),
  });
}
for (const pair of llmPairs(ds.models)) {
  cards.set(pair.path, {
    section: 'LLM comparison',
    title: pair.title,
    note: sentence('Monthly API bill for the same work.', [pair.left, pair.right].some(isPeakPriced) ? 'DeepSeek at peak rates; off-peak costs half.' : '', until(pair.left, pair.right)),
    checked: month(pair.left.last_verified, pair.right.last_verified),
    columns: [shortName(pair.left.name), shortName(pair.right.name)],
    rows: WORKLOADS.map((w) => ({ label: w.label, values: [bill(pair.left, w), bill(pair.right, w)] })),
  });
}

// Services, their comparisons and alternatives.
for (const svc of ds.services) {
  const g = growth(ds, svc);
  cards.set(`/services/${svc.id}/`, {
    section: 'Service prices',
    title: `${shortName(svc.name)} pricing`,
    note: `Monthly bill for ${g.who}.`,
    checked: month(svc.last_verified),
    rows: [0, 1, 3, 4].map((i) => g.rows[i]).map((r) => ({ label: `${count(r.size)} ${g.unit}`, values: [r.est.fits ? usd(r.est.monthly_usd) : 'No plan fits'] })),
  });
}
const scenarios = buildScenarioInputs();
for (const c of COMPARISONS) {
  const [left, right] = [c.leftId, c.rightId].map((id) => ds.services.find((s) => s.id === id)!);
  cards.set(`/compare/${c.slug}/`, {
    section: 'Price comparison',
    title: `${shortName(left.name)} vs ${shortName(right.name)}`,
    note: 'Monthly bill for the same app at four sizes.',
    checked: month(left.last_verified, right.last_verified),
    columns: [shortName(left.name), shortName(right.name)],
    rows: scenarios.map((sc) => ({ label: sc.label.replace(/ \(.*\)$/, ''), values: [left, right].map((s) => priceLabel(estimateLayer(ds, s, sc.input))) })),
  });
}
for (const id of ALTERNATIVE_PAGE_IDS) {
  const svc = ds.services.find((s) => s.id === id)!;
  const ranked = rankCategory(ds, svc.category, scenarios[2].input);
  const others = ranked.filter((r) => r.svc.id !== id && r.est.fits && (!r.svc.static_only || svc.static_only)).slice(0, 3);
  const shown = ranked.filter((r) => r.svc.id === id || others.includes(r));
  cards.set(`/alternatives/${id}/`, {
    section: 'Alternatives by price',
    title: `${shortName(svc.name)} alternatives`,
    note: 'Monthly bill for a 3-person team with 25K monthly users.',
    checked: month(...ranked.map((r) => r.svc.last_verified)),
    rows: shown.map((r) => ({ label: shortName(r.svc.name), values: [priceLabel(r.est)], lead: r.svc.id === id })),
  });
}

// Tools for one kind of cost.
const TRAFFIC_GB = 1000;
const hosts = rankCategory(ds, 'hosting', { ...scenarios[1].input, mau: 1000, emails_per_month: 0, egress_gb: TRAFFIC_GB }).filter((r) => r.est.fits);
cards.set('/bandwidth/', {
  section: 'Bandwidth pricing',
  title: '1 TB of traffic a month',
  note: sentence('Full monthly price, plan fee included.', ofMany(hosts.map((r) => r.est.monthly_usd), 'hosts')),
  checked: month(...hosts.map((r) => r.svc.last_verified)),
  rows: spread(hosts).map((r) => ({ label: shortName(r.svc.name), values: [priceLabel(r.est)] })),
});
/** R2 costs more on subscriptions started in 2027, and older ones keep their price until March 15. */
const r2Price = (...ids: string[]) => (ids.includes('cloudflare-r2') && BUILD_DATE < '2027-03-15' ? 'R2 at its 2027 price.' : '');
const stores = rankStorage(ds, STORAGE_START).filter((r) => r.est);
cards.set('/storage-pricing/', {
  section: 'Object storage pricing',
  title: 'What storing files costs',
  note: sentence(`${describeStorage(STORAGE_START)}.`, ofMany(stores.map((r) => r.est!.monthly_usd), 'options'), r2Price(...spread(stores).map((r) => r.svc.id))),
  checked: month(...stores.map((r) => r.svc.last_verified)),
  rows: spread(stores).map((r) => ({ label: r.svc.name, values: [`${usd(r.est!.monthly_usd)}/mo`] })),
});
for (const pair of storagePairs(ds)) {
  const priced = STORAGE_USES.map(({ use }) => cheaperStorage(pair, use));
  const viaCdn = priced.some((p) => p.left && p.left.svc.id !== pair.left.options[0].id);
  cards.set(pair.path, {
    section: 'Object storage pricing',
    title: pair.title,
    note: sentence('Monthly bill for the same files and downloads.', viaCdn ? `${pair.left.name} through CloudFront where that is cheaper.` : '', r2Price(...[pair.left, pair.right].flatMap((s) => s.options.map((o) => o.id)))),
    checked: month(pair.last_verified),
    columns: [pair.left.name, pair.right.name],
    rows: STORAGE_USES.map(({ name }, i) => ({ label: name, values: [priced[i].left, priced[i].right].map((x) => (x ? usd(x.est.monthly_usd) : 'Does not fit')) })),
  });
}
const sso = rankSso(ds, SSO_START.customers, SSO_START.users).filter((r) => r.est);
const databases = rankDatabases(ds, { ...DATABASE_EXAMPLES[0].state, memory: 8 }).filter((r) => r.est.fits);
cards.set('/postgres-pricing/', {
  section: 'Postgres pricing',
  title: 'What does a Postgres database cost?',
  note: sentence('8 GB of memory, always on, with 10 GB of data.', ofMany(databases.map((r) => r.est.monthly_usd), 'services')),
  checked: month(...databases.map((r) => r.svc.last_verified)),
  rows: spread(databases).map((r) => ({ label: shortName(r.svc.name), values: [`${usd(r.est.monthly_usd)}/mo`] })),
});

const authBills = rankAuth(ds, AUTH_EXAMPLES[0].state).filter((r) => r.est.fits);
cards.set('/auth-pricing/', {
  section: 'Auth pricing',
  title: 'What does user sign-in cost?',
  note: `A month with 100,000 users. ${authBills.filter((r) => r.est.monthly_usd === 0).length} of ${authBills.length} priced services cost nothing.`,
  checked: month(...authBills.map((r) => r.svc.last_verified)),
  rows: authBills.slice(-4).map((r) => ({ label: shortName(r.svc.name), values: [`${usd(r.est.monthly_usd)}/mo`] })),
});

const appBills = rankHosts(ds, { ...HOSTING_EXAMPLES[0].state, traffic: 0 }).filter((r) => r.kind === 'container');
cards.set('/hosting-pricing/', {
  section: 'Hosting pricing',
  title: 'What does it cost to host a web app?',
  note: sentence('One container with 1 GB of memory, always on.', ofMany(appBills.map((r) => r.usd!), 'hosts')),
  checked: month(...ds.app_hosts.map((h) => h.last_verified)),
  rows: spread(appBills).map((r) => ({ label: r.name, values: [`${usd(r.usd!)}/mo`] })),
});

const serverBills = rankServers(ds, { ...SERVER_EXAMPLES[0].state, memory: 8, out: 0, in: 0 }).filter((r) => r.est && !r.est.sold_out);
cards.set('/vps-pricing/', {
  section: 'VPS pricing',
  title: 'What does a VPS cost, and where is it cheapest?',
  note: sentence('A server with 8 GB of memory in the USA, before tax.', ofMany(serverBills.map((r) => r.est!.monthly_usd), 'vendors')),
  checked: month(...ds.server_lists.map((l) => l.last_verified)),
  rows: spread(serverBills).map((r) => ({ label: r.vendor, values: [`${usd(r.est!.monthly_usd)}/mo`] })),
});
for (const l of ownLists(ds)) {
  const sizes = [1, 2, 4, 8, 16, 24].flatMap((gb) => l.servers.find((s) => s.memory_gb === gb && !s.dedicated) ?? []).slice(-4);
  const gone = stock(l)?.short;
  cards.set(listPath(l), {
    section: 'VPS pricing',
    title: `${l.vendor} pricing`,
    note: `${l.servers.length} sizes, before tax.${gone ? ` ${gone[0].toUpperCase()}${gone.slice(1)} when we checked.` : ''}`,
    checked: month(l.last_verified),
    rows: sizes.map((s) => ({ label: `${ram(s.memory_gb)}, ${cores(s)}`, values: [`${usd(s.prices[0].usd)}/mo`] })),
  });
}

const emailBills = rankEmail(ds, EMAIL_EXAMPLES[0].state).filter((r) => r.est.fits);
cards.set('/email-pricing/', {
  section: 'Email pricing',
  title: 'What does it cost to send email from your app?',
  note: sentence('100,000 emails a month.', ofMany(emailBills.map((r) => r.est.monthly_usd), 'services')),
  checked: month(...emailBills.map((r) => r.svc.last_verified)),
  rows: spread(emailBills).map((r) => ({ label: shortName(r.svc.name), values: [`${usd(r.est.monthly_usd)}/mo`] })),
});

cards.set('/sso-pricing/', {
  section: 'SSO pricing',
  title: 'What SAML SSO costs',
  note: sentence(`${describeSso(SSO_START.customers, SSO_START.users)}.`, ofMany(sso.map((r) => r.est!.monthly_usd), 'services')),
  checked: month(...sso.map((r) => r.svc.last_verified)),
  rows: spread(sso).map((r) => ({ label: shortName(r.svc.name), values: [`${usd(r.est!.monthly_usd)}/mo`] })),
});

const copilotFix = COPILOT_TASKS[1];
const onPro = modelRows(ds.copilot, copilotStart(ds.copilot)).filter((r) => r.model.plans.includes('pro'));
cards.set('/github-copilot-credits/', {
  section: 'GitHub Copilot',
  title: `What ${creditCount(ds.copilot.plans[0].credits)} Copilot credits buy`,
  note: `Small fixes a month on Copilot Pro. One fix: ${copilotFix.calls} calls with ${creditCount(copilotFix.input_tokens)} tokens each.`,
  checked: month(ds.copilot.last_verified),
  rows: ['gpt-6-luna', 'gemini-helium', 'claude-sonnet-5.6', 'grok-4.7'].map((id) => onPro.find((r) => r.model.id === id)!).map((r) => ({ label: r.model.name, values: [r.tasks[0]] })),
});

const { plans: actionPlans, runners: actionRunners, last_verified: actionsChecked } = ds.github_actions;
cards.set('/github-actions-pricing/', {
  section: 'GitHub Actions',
  title: 'How many minutes do you really get?',
  note: 'Minutes a month in private repositories. Every job is rounded up to a whole minute.',
  checked: month(actionsChecked),
  columns: ['Free', 'Pro and Team'],
  rows: ['actions_linux', 'actions_linux_arm', 'actions_windows', 'actions_macos']
    .map((id) => actionRunners.find((r) => r.id === id)!)
    .map((r) => ({ label: r.name, values: [actionPlans[0], actionPlans[1]].map((p) => actionCount(minutesFor(p.included_usd, r))) })),
});

const speech = ds.transcription;
cards.set('/speech-to-text-pricing/', {
  section: 'Speech to text',
  title: 'What does an hour of audio cost?',
  note: 'List price of speech-to-text APIs for an hour of recorded audio.',
  checked: month(...speech.map((m) => m.last_verified)),
  rows: ['openai-whisper', 'openai-gpt-transcribe', 'elevenlabs', 'gemini-transcribe'].map((id) => speech.find((m) => m.id === id)!).map((m) => ({ label: m.closes ? `${m.name} (until ${longDate(m.closes)})` : m.name, values: [hourPrice(m)] })),
});

const voices = ds.text_to_speech;
cards.set('/text-to-speech-pricing/', {
  section: 'Text to speech',
  title: 'What do a million characters cost?',
  note: 'List price of text-to-speech APIs for a million characters, about 21 hours of speech.',
  checked: month(...voices.map((m) => m.last_verified)),
  rows: ['openai-tts-1', 'openai-realtime-mini', 'assemblyai-tts', 'google-chirp'].map((id) => voices.find((m) => m.id === id)!).map((m) => ({ label: m.closes ? `${m.name} (until ${longDate(m.closes)})` : m.name, values: [millionPrice(m)] })),
});

const pictures = ds.image_generation;
cards.set('/image-generation-pricing/', {
  section: 'Image generation',
  title: 'What does a generated image cost?',
  note: 'List price of one image of 1024 × 1024, without the prompt.',
  checked: month(...pictures.map((m) => m.last_verified)),
  rows: ['openai-2.6-medium', 'openai-2.5-low', 'google-nano-banana-3', 'cloudflare-flux-2-klein-4b'].map((id) => pictures.find((m) => m.id === id)!).map((m) => ({ label: `${imageLabel(m)} (${m.provider})`, values: [rate(m.usd_1k!)] })),
});

const embeddings = ds.embeddings;
cards.set('/embedding-pricing/', {
  section: 'Embeddings',
  title: 'What does it cost to embed your texts?',
  note: `List price for a million tokens, about 1,250 pages. 5 of ${embeddings.length} models, the last one is the cheapest.`,
  checked: month(...embeddings.map((m) => m.last_verified)),
  rows: ['openai-3-small', 'openai-3-large', 'google-embedding-2', 'voyage-4', 'cloudflare-embeddinggemma-2'].map((id) => embeddings.find((m) => m.id === id)!).map((m) => ({ label: `${m.name} (${m.provider})`, values: [rate(m.usd_per_1m_tokens)] })),
});

const vectorBills = rankVectors(ds, VECTOR_EXAMPLES[0].state).filter((r) => r.est);
cards.set('/vector-database-pricing/', {
  section: 'Vector databases',
  title: 'What do a million vectors cost?',
  note: sentence('A month with vectors of 1,536 numbers and 100,000 searches.', ofMany(vectorBills.map((r) => r.est!.monthly_usd), 'vendors')),
  checked: month(...ds.vector_stores.map((s) => s.last_verified)),
  rows: spread(vectorBills).map((r) => ({ label: r.store.name, values: [`${usd(r.est!.monthly_usd)}/mo`] })),
});

const sandboxBills = rankSandboxes(ds, SANDBOX_EXAMPLES[0].state).filter((r) => r.est);
cards.set('/sandbox-pricing/', {
  section: 'AI sandboxes',
  title: 'What does a sandbox for AI agents cost?',
  note: sentence('A month with 1,000 runs of 10 minutes, 2 vCPU and 4 GB.', ofMany(sandboxBills.map((r) => r.est!.monthly_usd), 'products')),
  checked: month(...ds.sandboxes.map((b) => b.last_verified)),
  rows: spread(sandboxBills).map((r) => ({ label: r.box.name, values: [`${usd(r.est!.monthly_usd)}/mo`] })),
});

const agentBills = rankAgents(ds.models, AGENT_EXAMPLES[0].state);
cards.set('/ai-agent-cost/', {
  section: 'AI agents',
  title: 'What does an AI agent cost to run?',
  note: sentence('A month with 300 coding tasks of 40 model calls.', ofMany(agentBills.map((r) => r.est.monthly_usd), 'models')),
  checked: month(...ds.models.map((m) => m.last_verified)),
  rows: spread(agentBills).map((r) => ({ label: r.model.name, values: [`${usd(r.est.monthly_usd)}/mo`] })),
});

const openBills = ds.open_models.map((m) => ({ m, rows: rankHosted(ds, m.id, chat) })).filter(({ m }) => FAMILIES.some((f) => f.lead === m.id)).sort((a, b) => a.rows[0].usd - b.rows[0].usd);
cards.set('/open-model-pricing/', {
  section: 'Open models',
  title: 'What does an open model cost on each host?',
  note: `${chat.label}: ${describeUsage(chat)}.`,
  checked: month(...ds.model_hosts.map((h) => h.last_verified)),
  columns: ['Cheapest host', 'Dearest'],
  rows: ['gpt-oss-120b', 'glm-5.3', 'qwen3.8-27b', 'kimi-k3.1-pro'].map((id) => openBills.find((r) => r.m.id === id)!).map(({ m, rows }) => ({ label: m.name, values: [usd(rows[0].usd), usd(hostedSpread(rows).high.usd)] })),
});
for (const f of FAMILIES) {
  const { m, rows } = openBills.find((r) => r.m.id === f.lead)!;
  cards.set(familyPath(f.slug), {
    section: 'Open models',
    title: `What does ${f.name} cost on each host?`,
    note: `${m.name}, ${chat.label.toLowerCase()}: ${describeUsage(chat)}.`,
    checked: month(...rows.map((r) => r.host.last_verified)),
    rows: spread(rows).map((r) => ({ label: r.name, values: [`${usd(r.usd)}/mo`] })),
  });
}

const jobRows = rankJobs(ds, JOB_EXAMPLES[0].state).filter((r) => r.est);
cards.set('/background-job-pricing/', {
  section: 'Background jobs and cron',
  title: 'What do background jobs cost?',
  note: sentence('A month with 100,000 jobs of 3 steps.', ofMany(jobRows.map((r) => r.est!.monthly_usd), 'services')),
  checked: month(...ds.job_services.map((j) => j.last_verified)),
  rows: spread(jobRows).map((r) => ({ label: r.service.name, values: [`${jobMonth(r, JOB_EXAMPLES[0].state)}/mo`] })),
});

const supportRows = rankSupport(ds, SUPPORT_EXAMPLES[0].state);
cards.set('/cloud-support-pricing/', {
  section: 'Cloud support plans',
  title: 'What does cloud support cost?',
  note: 'For a bill of $5,000 a month, with an answer within an hour at any time.',
  checked: month(...ds.support_plans.map((v) => v.last_verified)),
  rows: supportRows.filter((r, i) => supportRows.findIndex((x) => x.vendor === r.vendor) === i).slice(0, 4).map((r) => ({ label: planName(r.vendor, r.plan), values: [`${supportMonth(r)}/mo`] })),
});

const oldVersionExample = oldVersionExamples(ds)[0].state;
cards.set('/database-extended-support/', {
  section: 'Old database versions',
  title: 'What does an outdated Postgres or MySQL cost?',
  note: `The extra charge for PostgreSQL 14 on 2 vCPU in the cheapest US regions, and the day it starts in ${oldVersionRows(ds, oldVersionExample, BUILD_DATE)[0].version.from.slice(0, 4)}.`,
  checked: month(...ds.old_versions.map((o) => o.last_verified)),
  rows: oldVersionRows(ds, oldVersionExample, BUILD_DATE).map((r) => ({ label: r.offer.service, values: [`${planPrice(r.est.first_usd)}/mo from ${longDate(r.version.from).replace(/^(\w{3})\w* (\d+), \d+$/, '$1 $2')}`] })),
});

cards.set('/kubernetes-pricing/', {
  section: 'Kubernetes pricing',
  title: 'What does a Kubernetes cluster cost?',
  note: 'A month with three nodes of 2 vCPU and 4 GB, their disks and addresses and one load balancer.',
  checked: month(...ds.kubernetes_hosts.map((h) => h.last_verified)),
  rows: kubernetesRows(ds, KUBERNETES_EXAMPLES[0].state).filter((r) => r.host.id !== 'linode-lke').map((r) => ({ label: r.host.name, values: [`${planPrice(r.est!.monthly_usd)}/mo`] })),
});

cards.set('/redis-pricing/', {
  section: 'Redis pricing',
  title: 'What does a managed Redis cost?',
  note: 'A month with 1 GB of data and 50 million commands, without a standby.',
  checked: month(...ds.redis_hosts.map((h) => h.last_verified)),
  rows: redisRows(ds, REDIS_EXAMPLES[0].state).filter((r) => ['redis-cloud', 'elasticache-nodes', 'upstash-fixed', 'heroku-key-value'].includes(r.host.id)).map((r) => ({ label: redisName(r.host), values: [`${planPrice(r.est!.monthly_usd)}/mo`] })),
});

const codingRows = rankCoding(ds, CODING_EXAMPLES[0].state);
cards.set('/ai-coding-pricing/', {
  section: 'AI coding tools',
  title: 'What do AI coding tools cost?',
  note: 'The biggest plan for $20 a month or less, one person.',
  checked: month(...ds.coding_plans.map((t) => t.last_verified)),
  rows: ['claude-code', 'codex', 'github-copilot', 'grok-build'].map((id) => codingRows.find((r) => r.tool.id === id)!).map((r) => ({ label: toolName(r.tool), values: [`${r.plan!.name}, ${planPrice(r.est!.monthly_usd)}/mo`] })),
});

const searchBills = rankSearches(ds, SEARCH_EXAMPLES[0].state).filter((r) => r.est);
cards.set('/search-api-pricing/', {
  section: 'Web search APIs',
  title: 'What does a web search API cost?',
  note: sentence('A month with 10,000 searches.', ofMany(searchBills.map((r) => r.est!.monthly_usd), 'products')),
  checked: month(...ds.search_apis.map((a) => a.last_verified)),
  rows: spread(searchBills).map((r) => ({ label: r.api.name, values: [`${usd(r.est!.monthly_usd)}/mo`] })),
});

const logBills = [...rankLogs(ds, 'platform', LOG_START), ...rankLogs(ds, 'tool', LOG_START)].filter((r) => billsLogs(r.rule));
cards.set('/log-pricing/', {
  section: 'Log pricing',
  title: 'What do your logs cost?',
  note: `${describeLogs(LOG_START).split('. ')[0]}. Hosts without the fee of their plan, Sentry with it.`,
  checked: month(latestOf(...ds.log_costs.map((r) => r.last_verified))),
  rows: ['cloudflare', 'supabase', 'vercel-plus', 'sentry'].map((id) => logBills.find((r) => r.rule.id === id)!).map((r) => ({ label: r.rule.not_yet ? `${r.rule.name} (${r.rule.not_yet.toLowerCase()})` : r.rule.name, values: [`${usd(r.est.monthly_usd)}/mo`] })),
});

const many = rankProjects(ds, 'database', PROJECT_START).filter((r) => r.est);
cards.set('/side-projects/', {
  section: 'Side projects',
  title: `The database bill for ${PROJECT_START.projects} projects`,
  note: sentence(`${PROJECT_START.mau} users, ${PROJECT_START.db_gb} GB of data and ${PROJECT_START.egress_gb} GB of traffic a month for each.`, ofMany(many.map((r) => r.est!.monthly_usd), 'databases')),
  checked: month(...ds.project_rules.map((r) => r.last_verified)),
  rows: spread(many).map((r) => ({ label: plainName(r.svc), values: [`${usd(r.est!.monthly_usd)}/mo`] })),
});

const fees = rankPayments(ds, { ...PAYMENT_START, moving: 0 }).filter((r) => r.svc.merchant_of_record);
cards.set('/payment-fees/', {
  section: 'Payment fees',
  title: 'Lemon Squeezy alternatives',
  note: sentence(`Regular monthly fees for ${describeSales(PAYMENT_START)}`, ofMany(fees.map((r) => r.est.monthly_usd), 'merchants of record')),
  checked: month(...ds.payments.map((s) => s.last_verified)),
  rows: spread(fees).map((r) => ({ label: r.svc.name, values: [`${usd(r.est.monthly_usd)}/mo`] })),
});
const move = priceMove(ds, HEROKU_START);
cards.set('/heroku-migration/', {
  section: 'Heroku migration',
  title: 'Your Heroku app elsewhere',
  note: describeApp(ds, HEROKU_START),
  checked: month(...ds.services.filter((s) => s.id.startsWith('heroku')).map((s) => s.last_verified), ...move.moves.map((m) => m.host.last_verified)),
  rows: [{ label: 'Heroku', total: move.heroku.total }, ...move.moves.filter((m) => m.fits).slice(0, 4).map((m) => ({ label: `${shortName(m.host.name)} + ${shortName(m.database!.svc.name)}`, total: m.total }))]
    .map((r) => ({ label: r.label, values: [`${usd(r.total)}/mo`] })),
});

// Lists.
const KINDS = [['hosting', 'Hosting'], ['database', 'Databases'], ['auth', 'Authentication'], ['email', 'Email']] as const;
const servicesChecked = month(...ds.services.map((s) => s.last_verified));
cards.set('/free-tiers/', {
  section: 'Free tiers',
  title: 'Developer free tiers compared',
  note: 'How many of the services we track have a free plan.',
  checked: servicesChecked,
  rows: KINDS.map(([kind, label]) => {
    const all = ds.services.filter((s) => s.category === kind);
    return { label, values: [`${all.filter((s) => freeTierKind(s) === 'free').length} of ${all.length}`] };
  }),
});
cards.set('/spending-limits/', {
  section: 'Spending limits',
  title: 'Who stops at your budget?',
  note: `What ${ds.spend_limits.length} services do when your usage explodes.`,
  checked: month(...ds.spend_limits.map((l) => l.last_verified)),
  rows: ([['Stop at a limit or an empty balance', ['stops', 'prepaid']], ['No usage charges', ['free']], ['Stop only part of it', ['partly']], ['Fixed price, extra traffic', ['traffic']], ['No limit that stops', ['alerts', 'none']]] as const)
    .map(([label, kinds]) => ({ label, values: [String(ds.spend_limits.filter((l) => (kinds as readonly string[]).includes(l.control)).length)] }))
    .filter((r) => r.values[0] !== '0'),
});
cards.set('/services/', {
  section: 'Service prices',
  title: `${ds.services.length} services, every plan and limit`,
  note: 'Each with a calculator for your own usage.',
  checked: servicesChecked,
  rows: KINDS.map(([kind, label]) => ({ label, values: [String(ds.services.filter((s) => s.category === kind).length)] })),
});
const comparisonsOf = (kind: string) => COMPARISONS.filter((c) => c.category === kind).length;
cards.set('/compare/', {
  section: 'Price comparison',
  title: 'Side-by-side price comparisons',
  note: 'The same workload priced on both sides.',
  checked: servicesChecked,
  rows: [
    ...KINDS.slice(0, 2).map(([kind, label]) => ({ label, values: [String(comparisonsOf(kind))] })),
    { label: 'Sign-in and email', values: [String(comparisonsOf('auth') + comparisonsOf('email'))] },
    { label: 'LLM APIs', values: [String(llmPairs(ds.models).length)] },
    { label: 'File storage', values: [String(storagePairs(ds).length)] },
  ],
});

cards.set('/methodology/', {
  section: 'Methodology',
  title: 'How we check every price',
  note: "Read on the vendor's own page. The formula behind each bill is open.",
  checked: month(...ds.services.map((s) => s.last_verified)),
  rows: [
    { label: 'Hosting, database, sign-in and email services', values: [String(ds.services.length)] },
    { label: 'LLM models', values: [String(ds.models.length + ds.older_models.length)] },
    { label: 'File storage options', values: [String(ds.storage.length)] },
    { label: 'Startup credit programs', values: [String(ds.credits.length)] },
  ],
});

const ahead = plannedChanges(ds).filter(isDated).filter((c) => stageOn(c, BUILD_DATE) === 'ahead');
cards.set('/price-changes/', {
  section: 'Coming price changes',
  title: 'What gets dearer, and what closes?',
  note: `${ahead.length} announced changes by date, with a calendar to subscribe to.`,
  checked: month(...ds.coming_changes.map((c) => c.last_verified)),
  rows: [
    ['gemini-3-8-flash-price', 'Gemini 3.8 Flash doubles its price'],
    ['closes-gpt-4o', 'GPT-4o and GPT-4.1 close'],
    ['closes-openai-transcribe', 'whisper-1 closes'],
    ['cloudflare-r2-existing', 'Cloudflare R2 storage costs more'],
    ['lemon-squeezy-closes', 'Lemon Squeezy closes'],
    ['heroku-22-end-of-life', 'The Heroku-22 stack ends'],
    ['firebase-test-lab-closes', 'Firebase Test Lab closes'],
  ].flatMap(([id, label]) => ahead.filter((c) => c.id === id && c.date > BUILD_DATE).map((c) => ({ label, values: [dayLabel(c)] }))).slice(0, 4),
});

const records = trackedRecords(ds);
const corrected = correctedRecords(ds);
const recordsChecked = month(...records.map((r) => r.verified));
cards.set('/corrections/', {
  section: 'Corrections',
  title: 'What we got wrong, and the fix',
  note: 'The old value, the new value and the day it changed.',
  checked: recordsChecked,
  rows: [
    { label: 'Services corrected', values: [String(corrected('service'))] },
    { label: 'LLM models corrected', values: [String(corrected('model'))] },
    { label: 'Startup credit programs corrected', values: [String(corrected('credit'))] },
  ],
});
cards.set('/about/', {
  section: 'About',
  title: 'Who runs TierLedge',
  note: 'AI agents check the prices, one person answers for the site.',
  checked: recordsChecked,
  rows: [
    { label: 'Records with a check date', values: [String(records.length)] },
    { label: 'Corrections published', values: [String(ds.updates.filter((u) => u.kind === 'correction').length)] },
    { label: 'Paid placements', values: ['None'] },
  ],
});

// The list of calculators: how far the prices of one example are apart.
const apart = (path: string) => {
  const { rows } = cards.get(path)!;
  return [`${rows[0].values[0].replace('/mo', '')} to ${rows[rows.length - 1].values[0].replace('/mo', '')}`];
};
cards.set('/calculators/', {
  section: 'Calculators',
  title: 'One question, one calculator',
  note: 'Cheapest to dearest vendor, a month, for one example each.',
  checked: servicesChecked,
  rows: [
    { label: `${TRAFFIC_GB / 1000} TB of traffic`, values: apart('/bandwidth/') },
    { label: `${STORAGE_START.stored_gb} GB of files, ${STORAGE_START.egress_gb} GB downloaded`, values: apart('/storage-pricing/') },
    { label: `SAML sign-in for ${SSO_START.customers} business customers`, values: apart('/sso-pricing/') },
    { label: `Merchant of record for ${PAYMENT_START.sales} sales of ${usd(PAYMENT_START.price_usd)}`, values: apart('/payment-fees/') },
  ],
});

// Startup credits.
const programs = evaluateCredits(ds, DEFAULT_PROFILE).items.filter((i) => i.eligibility === 'eligible' && i.realistic_value_usd > 0).sort((a, b) => b.realistic_value_usd - a.realistic_value_usd);
const dollars = (n: number) => `$${count(n)}`;
cards.set('/credits/', {
  section: 'Startup credits',
  title: 'Startup credits you can really get',
  note: 'For a registered company without investors.',
  checked: month(...ds.credits.map((c) => c.last_verified)),
  rows: programs.slice(0, 4).map((i) => ({ label: shortName(i.name), values: [dollars(i.realistic_value_usd)] })),
});
for (const c of ds.credits) {
  cards.set(`/credits/${c.id}/`, {
    section: 'Startup credits',
    title: c.name,
    note: c.status !== 'open' ? `Marked ${c.status} when we last checked.` : c.student_or_oss_only ? 'For verified students only.' : 'Who qualifies, what it covers and when it expires.',
    checked: month(c.last_verified),
    rows: [
      { label: 'Advertised', values: [c.headline_value_usd > 0 ? dollars(c.headline_value_usd) : 'None published'] },
      { label: c.student_or_oss_only ? 'Realistic for a student' : 'Realistic for a solo founder', values: [dollars(c.realistic_solo_value_usd)], lead: true },
      { label: 'Expires after', values: [c.expiry_months === null ? 'Not stated' : `${c.expiry_months} month${c.expiry_months === 1 ? '' : 's'}`] },
    ],
  });
}

export const SHARE_CARDS: ReadonlyMap<string, ShareCard> = cards;

/** The card of a page, or the home page's for pages without one. */
export function shareImage(pathname: string): { url: string; alt: string } {
  const path = cards.has(pathname) ? pathname : '/';
  const card = cards.get(path)!;
  const rows = card.rows.map((r) => `${r.label}: ${r.values.join(' and ')}`);
  const order = card.columns ? ` ${card.columns.join(', then ')}.` : '';
  return { url: canonicalUrl(`/og/${imageName(path)}.png`), alt: `${card.title.replace(/([^?])$/, '$1.')} ${card.note}${order} ${rows.join('. ')}. Prices checked ${card.checked}.` };
}

export const imageName = (path: string): string => path.replace(/^\/|\/$/g, '') || 'home';
