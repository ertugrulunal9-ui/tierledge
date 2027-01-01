import { HALF_SLACK, countOf, exact, fixed, round2 } from './amounts';
import type {
  ActionsEstimate,
  ActionsPlan,
  ActionsRules,
  ActionsUse,
  AppEstimate,
  AppHost,
  AppSize,
  AppUse,
  CodingEstimate,
  CodingTool,
  CodingUse,
  CopilotEstimate,
  CopilotModel,
  CopilotPlan,
  CopilotRules,
  CopilotUse,
  EmbeddingEstimate,
  EmbeddingModel,
  EmbeddingUse,
  HostedPrice,
  HostedUse,
  ImageModel,
  ImageUse,
  JobEstimate,
  JobService,
  JobUse,
  KubernetesEstimate,
  KubernetesHost,
  KubernetesNode,
  KubernetesUse,
  LogEstimate,
  LogRule,
  LogUse,
  OldVersion,
  OldVersionEstimate,
  OldVersionRegion,
  OldVersionUse,
  RedisEstimate,
  RedisHost,
  RedisUse,
  PaymentEstimate,
  PaymentService,
  PaymentUse,
  PriceStep,
  Sandbox,
  SandboxEstimate,
  SandboxPlan,
  SandboxSize,
  SandboxUse,
  SearchApi,
  SearchEstimate,
  ServerEstimate,
  ServerList,
  ServerNeed,
  Service,
  SpeechModel,
  SpeechUse,
  SsoEstimate,
  SsoPlan,
  StorageEstimate,
  StoragePlan,
  StorageService,
  StorageStep,
  StorageUse,
  SupportEstimate,
  SupportPlan,
  SupportUse,
  Timestamps,
  TokenRates,
  TranscriptionModel,
  TranscriptionUse,
  VectorEstimate,
  VectorServer,
  VectorStore,
  VectorUnit,
  VectorUse,
} from './types';

function priceSsoPlan(p: SsoPlan, customers: number, users: number): SsoEstimate | undefined {
  if ((p.max_users > 0 && users > p.max_users) || (p.max_connections > 0 && customers > p.max_connections)) return undefined;
  let total = p.base_usd;
  const parts = [`${p.name} $${fixed(p.base_usd, 2)}`];
  let priced = p.included_connections;
  for (const step of p.connection_steps) {
    const count = Math.max(0, Math.min(customers, step.up_to) - priced);
    if (count > 0) {
      total += count * step.usd;
      parts.push(`${countOf(count, 'connection')} x $${fixed(step.usd, 2)}`);
    }
    priced = Math.max(priced, step.up_to);
  }
  const usersOver = Math.max(0, users - p.included_users);
  if (usersOver > 0 && p.user_usd > 0) {
    total += usersOver * p.user_usd;
    parts.push(`${countOf(usersOver, 'user')} x $${fixed(p.user_usd, 3)}`);
  }
  return { plan: p.name, monthly_usd: round2(total), formula: parts.join(' + ') };
}

/**
 * The cheapest published plan for this many business customers, each with its own identity
 * provider and this many users. `undefined` when the vendor publishes no price for it.
 */
export function estimateSso(svc: Service, customers: number, usersPerCustomer: number): SsoEstimate | undefined {
  let best: SsoEstimate | undefined;
  for (const p of svc.sso?.plans ?? []) {
    const e = priceSsoPlan(p, customers, customers * usersPerCustomer);
    if (e && (!best || e.monthly_usd < best.monthly_usd)) best = e;
  }
  return best;
}

/** Each step is where it ends (0 for no end) and the price of a unit in it. */
function stepped(units: number, steps: PriceStep[]): number {
  let total = 0;
  let priced = 0;
  for (const step of steps) {
    const end = step.up_to === 0 ? units : Math.min(units, step.up_to);
    if (end > priced) {
      total += (end - priced) * step.usd;
      priced = end;
    }
  }
  return total;
}

const steppedUsd = (gb: number, steps: StorageStep[]): number => stepped(gb, steps.map((s) => ({ up_to: s.up_to_gb, usd: s.usd_per_gb })));

export const logGb = (u: LogUse): number => (u.requests * u.kb_per_request) / 1_000_000;

/** Mirror of `estimate_actions` in the Rust engine: undefined when the plan lacks the larger runner a job needs. */
export function estimateActions(rules: ActionsRules, plan: ActionsPlan, u: ActionsUse): ActionsEstimate | undefined {
  let billed_minutes = 0;
  let compute = 0;
  for (const job of u.jobs.filter((j) => j.per_run > 0)) {
    const runner = rules.runners.find((r) => r.id === job.runner);
    if (!runner || (runner.larger && !plan.larger_runners)) return undefined;
    const minutes = u.runs * job.per_run * Math.ceil(job.seconds / 60);
    billed_minutes += minutes;
    compute += minutes * runner.usd_per_minute;
  }
  const storage_mb = Math.round((u.runs * u.artifact_mb * u.kept_days) / 30);
  const compute_usd = round2(compute);
  const compute_extra_usd = round2(Math.max(0, compute_usd - plan.included_usd));
  const storage_extra_usd = round2((Math.max(0, storage_mb - plan.storage_mb) / 1024) * rules.storage_usd_per_gb_month);
  return { billed_minutes, compute_usd, compute_extra_usd, storage_mb, storage_extra_usd, monthly_usd: round2(compute_extra_usd + storage_extra_usd) };
}

/** Dollars for a month of text read aloud. Undefined when the model does not do what is asked for. */
export function estimateSpeech(m: SpeechModel, u: SpeechUse): number | undefined {
  if ((u.openai_request && !m.openai_request) || (u.other_language && m.english_only !== false)) return undefined;
  const text = stepped(u.characters, m.million_character_steps) / 1e6;
  const usage = text + (u.characters / u.characters_per_minute) * m.usd_per_audio_minute;
  return round2(usage + (usage > 0 ? m.plan_usd : 0));
}

/** Dollars for one picture of that size. Undefined when the model does not make it. */
export const pictureUsd = (m: ImageModel, size_k: number): number | undefined => (size_k === 1 ? m.usd_1k : size_k === 2 ? m.usd_2k : size_k === 4 ? m.usd_4k : null) ?? undefined;

/** Pictures that cost nothing in 30 days of even use. */
export const freePictures = (m: ImageModel, size_k: number): number => Math.floor(m.free_usd_per_day / (pictureUsd(m, size_k) ?? Infinity)) * 30;

/** Dollars for a month of pictures. Undefined when the model does not make that size. */
export function estimateImages(m: ImageModel, u: ImageUse): number | undefined {
  const price = pictureUsd(m, u.size_k);
  if (price === undefined) return undefined;
  const paid = Math.max(0, u.images - freePictures(m, u.size_k));
  const discount = u.batch ? (m.batch_discount_pct ?? 0) : 0;
  return round2(paid * price * (1 - discount / 100) + (paid > 0 ? m.plan_usd : 0));
}

/** Tokens that cost nothing on that many days, in millions. */
export const freeEmbeddingTokens = (m: EmbeddingModel, days: number): number => (m.free_usd_per_day * days) / m.usd_per_1m_tokens;

/** Dollars for turning a collection into vectors on one day, and for each month after that. */
export function estimateEmbeddings(m: EmbeddingModel, u: EmbeddingUse): EmbeddingEstimate {
  const bill = (tokens: number, freeDays: number, discount: number): number => {
    const paid = Math.max(0, tokens / 1e6 - freeEmbeddingTokens(m, freeDays));
    return round2(paid * m.usd_per_1m_tokens * (1 - discount / 100) + (paid > 0 ? m.plan_usd : 0));
  };
  const now = bill(u.tokens_once - m.free_tokens_once, 1, 0);
  const once_usd = u.batch && m.batch_discount_pct !== null ? Math.min(now, bill(u.tokens_once, 1, m.batch_discount_pct)) : now;
  return { once_usd, monthly_usd: bill(u.tokens_per_month, 30, 0) };
}

/** Results that each search returns. */
export const RESULTS_PER_SEARCH = 10;

/** What one vector takes up, with the text next to it. */
export const vectorBytes = (u: Pick<VectorUse, 'dimensions' | 'text_bytes'>): number => u.dimensions * 4 + u.text_bytes;

/** The cheapest plan for a collection of vectors and one month of searches. Undefined when no plan takes them. */
export function estimateVectors(store: VectorStore, u: VectorUse): VectorEstimate | undefined {
  const gb = store.binary_gb ? 1_073_741_824 : 1e9;
  const bytes = vectorBytes(u);
  const size = (u.vectors * bytes) / gb;
  const steps = store.scan.steps.map((s) => ({ up_to: s.up_to, usd: s.share }));
  const searched = store.scan.without_text ? u.dimensions * 4 : bytes;
  const seen = store.scan.steps_in_vectors ? (stepped(u.vectors, steps) * searched) / gb : stepped(Math.max((u.vectors * searched) / gb, store.scan.minimum_gb), steps);
  const amounts: Record<VectorUnit, [string, number]> = {
    stored_gb: ['storage', size],
    text_gb: ['text', (u.vectors * u.text_bytes) / gb],
    stored_numbers: ['storage', (u.vectors * u.dimensions) / 1e6],
    searched_numbers: ['searches', u.searches > 0 ? ((u.vectors + u.searches) * u.dimensions) / 1e6 : 0],
    scanned_gb: ['searches', u.searches * seen],
    searches: ['searches', u.searches],
    requests: ['requests', u.searches + u.new_vectors],
    written_gb: ['new vectors', (u.new_vectors * bytes) / gb],
    returned_gb: ['results', (u.searches * RESULTS_PER_SEARCH * u.text_bytes) / gb],
  };
  const holds = (s: VectorServer) => u.vectors <= (s.holds.find((h) => h.dimensions >= u.dimensions)?.vectors ?? -1);
  let best: VectorEstimate | undefined;
  for (const p of store.plans) {
    if (u.dimensions > (p.max_dimensions ?? Infinity) || u.vectors > (p.max_vectors ?? Infinity)) continue;
    if (p.meters.some((m) => amounts[m.unit][1] > (m.limit ?? Infinity))) continue;
    const server = p.servers.find(holds);
    if (p.servers.length > 0 && !server) continue;
    const parts: [string, number][] = [['plan', p.base_usd]];
    if (server) parts.push([`${server.name} server`, server.extra_usd]);
    const used = new Map<string, number>();
    for (const m of p.meters) {
      const [what, units] = amounts[m.unit];
      used.set(what, (used.get(what) ?? 0) + stepped(units, m.steps));
    }
    const usage = [...used].map(([what, usd]): [string, number] => [what, round2(usd)]);
    if (p.minimum_usd > usage.reduce((sum, [, usd]) => sum + usd, 0)) parts.push(['minimum', p.minimum_usd]);
    else parts.push(...usage);
    const monthly_usd = round2(parts.reduce((sum, [, usd]) => sum + usd, 0));
    if (!best || monthly_usd < best.monthly_usd) {
      const formula = parts.filter(([, usd]) => usd > 0).map(([name, usd]) => `${name} $${fixed(usd, 2)}`).join(' + ');
      best = { plan: server ? `${p.name}, ${server.name} server` : p.name, monthly_usd, formula };
    }
  }
  return best;
}

const TRAFFIC_UNIT_GB = { TB: 1000, GB: 1, GiB: 1.073741824 };

/**
 * The cheapest server for this need, traffic included. What is sold out counts only when nothing else fits.
 * Undefined when the vendor has no such server there, or sells no traffic above its limit.
 */
export function estimateServer(l: Pick<ServerList, 'servers' | 'regions' | 'traffic_unit' | 'free_traffic' | 'inbound_counts'>, n: ServerNeed): ServerEstimate | undefined {
  const unit = TRAFFIC_UNIT_GB[l.traffic_unit];
  const [out, inbound] = [n.out_gb / unit, l.inbound_counts ? n.in_gb / unit : 0];
  let best: ServerEstimate | undefined;
  for (const s of l.servers) {
    if (s.memory_gb < n.memory_gb || s.vcpus < n.vcpus || s.disk_gb < n.disk_gb || (n.dedicated && !s.dedicated)) continue;
    for (const p of s.prices) {
      const region = l.regions.find((r) => r.id === p.region && (n.area === '' || r.areas.includes(n.area)));
      if (!region) continue;
      const extra = p.included_traffic === null ? 0 : Math.min(Math.max(out + inbound - p.included_traffic - l.free_traffic, 0), out);
      if (extra > 0 && region.extra_traffic_usd === null) continue;
      const traffic_usd = round2(extra * (region.extra_traffic_usd ?? 0));
      const monthly_usd = round2(p.usd + traffic_usd);
      const sold_out = p.sold_out === true || !s.available;
      if (!best || (sold_out === best.sold_out ? monthly_usd < best.monthly_usd : best.sold_out)) best = { server: s.name, region: region.id, monthly_usd, traffic_usd, sold_out };
    }
  }
  return best;
}

/** The cheapest plan for a month of containers or servers that never sleep. Undefined when no plan takes them. */
export function estimateApp(h: Pick<AppHost, 'plans' | 'sizes' | 'metered' | 'system_gb'>, u: AppUse): AppEstimate | undefined {
  const over = (most: number | null, n: number) => most !== null && n > most;
  const times = (usd: number) => (u.containers > 1 ? `${u.containers} x $${fixed(usd, 2)}` : `$${fixed(usd, 2)}`);
  let best: AppEstimate | undefined;
  for (const p of h.plans) {
    if (over(p.max_people, u.people) || over(p.max_containers, u.containers) || (u.soc2 && !p.soc2) || over(p.max_memory_gb, u.memory_gb)) continue;
    let size: AppSize | undefined;
    for (const s of h.sizes) if (s.memory_gb >= u.memory_gb + h.system_gb && !over(s.max_containers, u.containers) && (!size || s.usd < size.usd)) size = s;
    if (!size && !h.metered) continue;
    const each = size ? size.usd : u.memory_gb * h.metered!.memory_usd_per_gb + u.cpu * h.metered!.cpu_usd;
    const extra = Math.max(0, u.egress_gb - p.included_gb - u.containers * (size?.included_gb ?? 0));
    if (extra > 0 && p.egress_usd_per_gb === null) continue;
    const traffic = p.egress_steps ? steppedUsd(extra, p.egress_steps) : extra * (p.egress_usd_per_gb ?? 0);
    const usage = u.containers * each + traffic;
    if (p.hard_stop && usage > p.credit_usd + 1e-9) continue;
    const credit = Math.min(usage, p.credit_usd);
    const monthly_usd = round2(p.fee_usd + usage - credit);
    if (best && monthly_usd >= best.monthly_usd) continue;
    const parts = [
      p.fee_usd > 0 ? `${p.name} plan $${fixed(p.fee_usd, 2)}` : '',
      size ? times(each) : `${times(each)} for memory and CPU`,
      traffic > 0 ? `$${fixed(traffic, 2)} for ${fixed(extra, 0)} GB of traffic` : '',
    ];
    const formula = `${parts.filter(Boolean).join(' + ')}${credit > 0 ? `, less $${fixed(credit, 2)} included` : ''}`;
    best = { plan: p.name, size: size?.name ?? '', memory_gb: size?.memory_gb ?? u.memory_gb, cpu: size?.cpu ?? '', monthly_usd, formula };
  }
  return best;
}

/** Files that each sandbox keeps on its disk while it runs. */
export const SANDBOX_DISK_GB = 5;

const MINUTES_PER_MONTH = 730 * 60;

/** How many sandboxes are open at the same time. A full month needs some of them side by side. */
export const sandboxesOpen = (u: Pick<SandboxUse, 'sessions' | 'minutes' | 'open'>): number => Math.max(u.open, Math.ceil((u.sessions * u.minutes) / MINUTES_PER_MONTH));

/** The size that a plan bills, or undefined when it has none that is big enough. */
export function sandboxSize(p: SandboxPlan, u: Pick<SandboxUse, 'vcpu' | 'memory_gb'>): SandboxSize | undefined {
  if (p.sizes.length > 0) return p.sizes.find((s) => (s.vcpu ?? Infinity) >= u.vcpu && s.memory_gb >= u.memory_gb);
  return { vcpu: u.vcpu, memory_gb: u.memory_gb, usd_per_hour: null, cpu_usd_per_hour: null };
}

/** What an hour uses, what the plan includes in a month, and the price of one unit. */
export function sandboxMeters(b: Sandbox, p: SandboxPlan, size: SandboxSize, u: SandboxUse): [name: string, each: number, included: number, usd: number][] {
  if (size.usd_per_hour !== null) return [['hours', 1, p.included.hours, size.usd_per_hour]];
  const vcpu = size.vcpu ?? u.vcpu;
  const kept = Math.min(Math.max(b.cpu.kept_share * vcpu, b.cpu.kept_min), vcpu);
  const cpu = kept + (Math.max(u.vcpu - kept, 0) * u.cpu_pct) / 100;
  const memory = Math.min(Math.max(b.memory.kept_share * size.memory_gb, b.memory.kept_min, (u.memory_gb * u.memory_pct) / 100), size.memory_gb);
  return [
    ['CPU', cpu, p.included.cpu_hours, size.cpu_usd_per_hour ?? b.cpu.usd_per_hour / b.cpu.vcpus],
    ['memory', memory, p.included.memory_gb_hours, b.memory.usd_per_hour],
    ['disk', Math.max(SANDBOX_DISK_GB - b.disk.free_gb, 0), p.included.disk_gb_hours, b.disk.usd_per_gb / b.disk.hours],
  ];
}

/** The cheapest plan for a month of sandboxes. Undefined when no plan takes them. */
export function estimateSandbox(b: Sandbox, u: SandboxUse): SandboxEstimate | undefined {
  const open = sandboxesOpen(u);
  const over = (most: number | null, n: number) => n > (most ?? Infinity);
  let best: SandboxEstimate | undefined;
  for (const p of b.plans) {
    const size = sandboxSize(p, u);
    if (!size) continue;
    const vcpu = size.vcpu ?? u.vcpu;
    if (over(p.max_vcpu, vcpu) || over(p.max_memory_gb, size.memory_gb) || over(p.max_minutes, u.minutes) || over(p.max_open, open) || over(p.pool_vcpu, open * vcpu) || over(p.pool_memory_gb, open * size.memory_gb)) continue;
    const meters = sandboxMeters(b, p, size, u);
    const hours = (u.sessions * Math.max(u.minutes, p.min_minutes)) / 60;
    const exactParts = meters.map(([name, each, included, usd]): [string, number] => [name, Math.max(hours * each - included, 0) * usd]);
    exactParts.push(['starts', Math.max(u.sessions - p.included.starts, 0) * b.start_usd]);
    // A plan that stops has no room for a tenth of a cent either.
    if (p.hard_stop && exactParts.reduce((sum, [, usd]) => sum + usd, 0) > p.credit_usd + 1e-9) continue;
    const parts = exactParts.map(([name, usd]): [string, number] => [name, round2(usd)]);
    const usage = round2(parts.reduce((sum, [, usd]) => sum + usd, 0));
    const credit = Math.min(usage, p.credit_usd);
    const monthly_usd = round2(p.base_usd + usage - credit);
    if (!best || monthly_usd < best.monthly_usd) {
      const formula = [['plan', p.base_usd] as [string, number], ...parts].filter(([, usd]) => usd > 0).map(([name, usd]) => `${name === 'hours' ? `${fixed(hours, 0)} hours` : name} $${fixed(usd, 2)}`).join(' + ');
      const hour = meters.reduce((sum, [, each, , usd]) => sum + each * usd, 0);
      best = { plan: p.name, monthly_usd, hour_usd: Math.round(hour * 1e4 + HALF_SLACK) / 1e4, vcpu: size.vcpu, memory_gb: size.memory_gb, formula: credit > 0 ? `${formula}, less $${fixed(credit, 2)} included` : formula };
    }
  }
  return best;
}

/** The rates for a request of this length. */
export const hostedRates = (p: HostedPrice, inputTokens: number): Pick<HostedPrice, 'input_per_1m_usd' | 'cached_input_per_1m_usd' | 'output_per_1m_usd'> => (p.long && inputTokens > p.long.above_tokens ? p.long : p);

/** Dollars for a month of 30 days on one host. Repeated input costs the full price where the host names no lower one. */
export function estimateHosted(p: HostedPrice, u: HostedUse): number {
  const input = (u.requests_per_day * 30 * u.input_tokens) / 1e6;
  const output = (u.requests_per_day * 30 * u.output_tokens) / 1e6;
  const repeated = (input * u.cache_pct) / 100;
  const r = hostedRates(p, u.input_tokens);
  return round2((input - repeated) * r.input_per_1m_usd + repeated * (r.cached_input_per_1m_usd ?? r.input_per_1m_usd) + output * r.output_per_1m_usd);
}

/** The cheapest plan for a month of web searches. Undefined when no plan takes so many. */
export function estimateSearch(a: SearchApi, u: { searches: number }): SearchEstimate | undefined {
  let best: SearchEstimate | undefined;
  for (const p of a.plans) {
    if (u.searches > (p.max_searches ?? Infinity) || (!p.extra && p.base_usd === 0 && u.searches > p.searches)) continue;
    let monthly_usd: number;
    let formula = '';
    if (p.extra) {
      const usage = round2((Math.max(u.searches - p.searches, 0) * p.extra.usd) / p.extra.searches);
      const credit = Math.min(usage, p.credit_usd);
      const parts: [string, number][] = [['plan', p.base_usd], ['searches', usage]];
      formula = parts.filter(([, usd]) => usd > 0).map(([name, usd]) => `${name} $${fixed(usd, 2)}`).join(' + ');
      if (credit > 0) formula += `, less $${fixed(credit, 2)} of free credit`;
      monthly_usd = round2(p.base_usd + usage - credit);
    } else {
      // Bought again as soon as the searches are used up, or when they end.
      const buys = u.searches === 0 ? 0 : Math.max(u.searches / p.searches, 1 / p.months);
      const short = (n: number) => fixed(n, 1).replace(/\.0$/, '');
      if (p.base_usd > 0 && buys > 0 && buys < 1) formula = `$${fixed(p.base_usd, 2)} every ${short(1 / buys)} months`;
      else if (p.base_usd > 0 && buys > 1) formula = `$${fixed(p.base_usd, 2)} bought ${short(buys)} times a month`;
      monthly_usd = round2(p.base_usd * buys);
    }
    // For the same money, the bigger plan leaves more searches.
    if (!best || monthly_usd < best.monthly_usd || (monthly_usd === best.monthly_usd && monthly_usd > 0)) best = { plan: p.name, monthly_usd, formula };
  }
  return best;
}

/** The cheapest plan for a month of background jobs. Undefined when the service cannot do such a job, or when no plan takes so many. */
export function estimateJobs(s: JobService, u: JobUse): JobEstimate | undefined {
  const each = u.steps <= 1 ? s.units_one : s.units_run === null ? null : s.units_run + s.units_step! * u.steps;
  if (each === null) return undefined;
  const units = u.jobs * each;
  const work = round2((u.jobs * Math.max(u.seconds, s.min_seconds) * (s.hour_usd ?? 0)) / 3600);
  let best: JobEstimate | undefined;
  for (const p of s.plans) {
    const over = Math.max(units - p.units, 0);
    // Neither more units nor more jobs than the plan includes, when it names no price for them.
    if ((over > 0 && p.prices.length === 0) || (p.jobs > 0 && u.jobs > p.jobs && p.job_usd_per_million === null)) continue;
    let from = 0;
    let usd = 0;
    for (const step of p.prices) {
      const to = Math.min(step.up_to ?? Infinity, over);
      usd += (Math.max(to - from, 0) * step.usd_per_million) / 1e6;
      from = Math.max(to, from);
    }
    if (over > from) continue;
    const counted = round2(usd);
    const jobs = round2((Math.max(u.jobs - p.jobs, 0) * (p.job_usd_per_million ?? 0)) / 1e6);
    const usage = counted + jobs + work;
    if (p.stops && usage > p.credit_usd) continue;
    const credit = Math.min(usage, p.credit_usd);
    const fee = round2(Math.max(Math.max(p.base_usd, (usage * p.fee_pct) / 100) - p.fee_credit_usd, 0));
    const monthly_usd = round2(usage - credit + fee);
    const parts: [string, number][] = [['plan', fee], [`${s.unit}s`, counted], [`${s.job_unit ?? 'job'}s`, jobs], ['running time', work]];
    let formula = parts.filter(([, part]) => part > 0).map(([name, part]) => `${name} $${fixed(part, 2)}`).join(' + ');
    if (credit > 0) formula += `, less $${fixed(credit, 2)} of credit`;
    if (!best || monthly_usd < best.monthly_usd) best = { plan: p.name, units, monthly_usd, formula };
  }
  return best;
}

/** What a support plan costs in a month with such a bill. */
export function estimateSupport(p: SupportPlan, u: SupportUse): SupportEstimate {
  const accounts = p.per_account ? Math.max(u.accounts, 1) : 1;
  const bill = u.bill_usd / accounts;
  let from = 0;
  let usd = 0;
  for (const step of p.rates) {
    const to = Math.min(step.up_to_usd ?? Infinity, bill);
    usd += (Math.max(to - from, 0) * step.pct) / 100;
    from = Math.max(to, from);
  }
  const share = round2(usd);
  return { monthly_usd: round2(Math.max(share, p.min_usd) * accounts), minimum: p.rates.length > 0 && share < p.min_usd };
}

const dayNumber = (date: string): number => Date.parse(date) / 86_400_000;

/** What an old major version costs on top of the normal bill. */
export function estimateOldVersion(r: OldVersionRegion, v: OldVersion, u: OldVersionUse): OldVersionEstimate {
  const size = u.vcpus * u.servers;
  const third = v.third === null ? null : r.third_usd;
  const from = Math.max(dayNumber(u.from), dayNumber(v.from));
  const until = Math.min(dayNumber(u.until), dayNumber(v.end) + 1);
  const rise = Math.min(Math.max(v.third === null ? until : dayNumber(v.third), from), Math.max(until, from));
  const dear = Math.max(until - rise, 0);
  return {
    first_usd: round2(r.first_usd * size * 730),
    third_usd: third === null ? null : round2(third * size * 730),
    total_usd: round2(((rise - from) * r.first_usd + dear * (third ?? 0)) * 24 * size),
  };
}

/**
 * A month of one Kubernetes cluster with its nodes and one load balancer, each of the cheapest type that fits.
 * Null when the host has no such tier or no node of this size.
 */
export function estimateKubernetes(h: KubernetesHost, u: KubernetesUse): KubernetesEstimate | null {
  const hours = h.hourly ? 730 : 1;
  let tier: { usd: number; name: string } | null = null;
  for (const t of h.tiers) {
    const extra = u.old ? t.old_usd : 0;
    if (extra === null || (u.safe && !t.safe)) continue;
    const usd = Math.max(t.usd * hours - t.credit_usd, 0) + extra * hours;
    if (!tier || usd < tier.usd) tier = { usd, name: t.name };
  }
  const disk = (n: KubernetesNode) => h.disks.findLast((d) => d.from_vcpus <= n.vcpus)?.usd ?? 0;
  const cheapest = (system: boolean): KubernetesNode | null => {
    let best: KubernetesNode | null = null;
    for (const n of h.nodes) {
      const fits = n.memory_gb >= u.memory_gb && n.vcpus >= u.vcpus && !(u.dedicated && n.shared) && (n.system || !system);
      if (fits && (!best || n.usd * hours + disk(n) < best.usd * hours + disk(best))) best = n;
    }
    return best;
  };
  const nodes = Math.max(u.nodes, h.system_nodes);
  const more = nodes - h.system_nodes;
  const [worker, system] = [cheapest(false), cheapest(true)];
  if (!tier || !worker || !system) return null;
  const cluster_usd = round2(tier.usd);
  const nodes_usd = round2((system.usd * h.system_nodes + worker.usd * more) * hours);
  const extras_usd = round2(disk(system) * h.system_nodes + disk(worker) * more + h.address_usd * hours * nodes);
  const balancer_usd = round2(h.balancer_usd * hours);
  return {
    monthly_usd: round2(cluster_usd + nodes_usd + extras_usd + balancer_usd),
    tier: tier.name,
    cluster_usd,
    nodes_usd,
    extras_usd,
    balancer_usd,
    nodes,
    node: more > 0 ? worker.name : null,
    system_node: h.system_nodes > 0 ? system.name : null,
  };
}

/**
 * A month of Redis at one host: the cheapest size that holds the data and its traffic, or the price of what is used.
 * Null when nothing fits.
 */
export function estimateRedis(h: RedisHost, u: RedisUse): RedisEstimate | null {
  const hours = h.hourly ? 730 : 1;
  // A million commands of 1 KB move 1 GB.
  const transfer = u.commands_m * u.command_kb;
  if (h.usage) {
    const p = h.usage;
    const perGb = u.standby ? p.pair_usd_per_gb : p.usd_per_gb;
    if (perGb === null || (p.max_gb !== null && u.data_gb > p.max_gb)) return null;
    const units = p.by_size ? u.commands_m * Math.max(u.command_kb, 1) : u.commands_m;
    const usd = Math.max(u.data_gb, p.min_gb) * perGb * hours + units * p.usd_per_million + Math.max(transfer - p.free_transfer_gb, 0) * p.usd_per_transfer_gb;
    return { monthly_usd: round2(Math.max(usd, p.min_usd)), plan: null, size_gb: null, holds_gb: null };
  }
  let best: RedisEstimate | null = null;
  for (const p of h.plans) {
    const usd = u.standby ? p.pair_usd : p.usd;
    const room = u.standby ? p.pair_data_gb : p.data_gb;
    if (usd === null || room === null || u.data_gb > room || (p.commands_m !== null && u.commands_m > p.commands_m) || (p.transfer_gb !== null && transfer > p.transfer_gb)) continue;
    const size = p.per_gb ? Math.max(Math.ceil(u.data_gb), p.memory_gb) : p.memory_gb;
    const monthly_usd = round2(usd * hours * (p.per_gb ? size : 1));
    if (!best || monthly_usd < best.monthly_usd) best = { monthly_usd, plan: p.name, size_gb: size, holds_gb: p.per_gb ? size : room };
  }
  return best;
}

/**
 * The best plan of a coding tool for a budget: the dearest one that each person can have for it, because it includes the most.
 * When none fits, the cheapest one. Undefined when the tool has no plan for so many people, or none with single sign-on.
 * A plan without any usage in it is only an answer when the tool has no other one.
 */
export const estimateCoding = (t: CodingTool, u: CodingUse): CodingEstimate | undefined => bestCoding(t, u, false) ?? bestCoding(t, u, true);

function bestCoding(t: CodingTool, u: CodingUse, usage_extra: boolean): CodingEstimate | undefined {
  const people = Math.max(u.people, 1);
  let best: CodingEstimate | undefined;
  for (const p of t.plans) {
    // One person buys a personal plan, unless single sign-on is a must.
    const sold = p.sold_to === 'both' || (p.sold_to === 'team') === (people > 1 || u.sso);
    if (p.usage_extra !== usage_extra || !sold || p.needs || people > (p.max_people ?? Infinity) || (u.sso && !p.sso)) continue;
    const seats = p.flat ? 1 : Math.max(people, p.min_people);
    const yearly = p.yearly_only || (u.yearly && p.yearly_usd !== null);
    const monthly_usd = round2((yearly ? p.yearly_usd! / 12 : p.monthly_usd) * seats);
    const per_person_usd = round2(monthly_usd / people);
    const e = { plan: p.id, seats, monthly_usd, per_person_usd, yearly, fits: per_person_usd <= u.budget_usd };
    if (!best || (e.fits && best.fits ? e.monthly_usd > best.monthly_usd : (e.fits && !best.fits) || (!e.fits && !best.fits && e.monthly_usd < best.monthly_usd))) best = e;
  }
  return best;
}

/** From the least exact to the most exact. */
export const TIMESTAMPS: Timestamps[] = ['none', 'segment', 'word'];

/** How exact the times are in what comes back. Null when the vendor's pages do not say. */
export const timesOf = (m: TranscriptionModel, translate: boolean): Timestamps | null => (translate && m.translation_usd_per_minute !== null ? m.translation_timestamps : m.timestamps);

/** Dollars for a month of audio. Undefined when the model lacks something that is asked for. */
export function estimateTranscription(m: TranscriptionModel, u: TranscriptionUse): number | undefined {
  if (m.mode !== u.mode || TIMESTAMPS.indexOf(timesOf(m, u.translate) ?? 'none') < TIMESTAMPS.indexOf(u.timestamps)) return undefined;
  const labels = u.speaker_labels ? m.speaker_labels_usd_per_minute : 0;
  const translation = u.translate ? m.translation_usd_per_minute : 0;
  if (labels === null || translation === null) return undefined;
  const minutes = u.hours * 60;
  const audio = stepped(minutes, m.minute_steps);
  return round2(audio + minutes * labels + minutes * translation + (audio > 0 ? m.plan_usd : 0));
}

/** The cheapest plan for one month of logs and errors. Undefined when no plan takes them. */
export function estimateLogs(rule: Pick<LogRule, 'plans'>, u: LogUse): LogEstimate | undefined {
  const gb = logGb(u);
  const priced = (units: number, steps: PriceStep[]) => round2(stepped(units, steps));
  let best: LogEstimate | undefined;
  for (const p of rule.plans) {
    const beyond = (units: number, steps: PriceStep[]) => steps.length > 0 && steps[steps.length - 1].up_to > 0 && units > steps[steps.length - 1].up_to;
    if (p.stops_at_included && (beyond(gb, p.gb_steps) || beyond(u.errors, p.error_steps))) continue;
    const events = (u.requests * u.events_per_request) / 1_000_000;
    const costs: [string, number][] = [
      ['plan', p.base_usd],
      ['logs received', priced(gb, p.gb_steps)],
      ['logs kept', priced((gb * p.kept_days) / 30, p.gb_month_steps)],
      ['events', round2(events * p.usd_per_1m_events)],
      ['errors', priced(u.errors, p.error_steps)],
    ];
    const monthly_usd = round2(costs.reduce((sum, [, usd]) => sum + usd, 0));
    if (!best || monthly_usd < best.monthly_usd) {
      best = { plan: p.name, monthly_usd, formula: costs.filter(([, usd]) => usd > 0).map(([name, usd]) => `${name} $${fixed(usd, 2)}`).join(' + ') };
    }
  }
  return best;
}

function priceStoragePlan(p: StoragePlan, u: StorageUse): StorageEstimate | undefined {
  const beyond = (used: number, most: number) => most > 0 && used > most;
  if (beyond(u.stored_gb, p.max_stored_gb) || beyond(u.egress_gb, p.max_egress_gb) || beyond(u.reads, p.max_reads)) return undefined;
  if (p.max_egress_x_stored > 0 && u.egress_gb > p.max_egress_x_stored * u.stored_gb) return undefined;
  const over = (used: number, included: number) => Math.max(0, used - included);
  const millions = (n: number) => (p.whole_units ? Math.ceil(n / 1e6) : n / 1e6);
  const cached = (n: number) => (n * p.cached_pct) / 100;
  const stored = over(u.stored_gb, p.included_stored_gb);
  const cdnGb = p.cached_usd_per_gb === null ? 0 : cached(u.egress_gb);
  const fromStorage = over(u.egress_gb - cdnGb, p.included_egress_gb + p.included_egress_x_stored * u.stored_gb);
  const fromCdn = over(cdnGb, p.included_cached_gb);
  const writes = over(u.writes, p.included_writes);
  const reads = over(u.reads - cached(u.reads), p.included_reads);
  if (p.stops_at_included && stored + fromStorage + fromCdn > 0) return undefined;
  const usage: [string, number][] = [
    ['storage', round2(steppedUsd(stored, p.stored_steps))],
    ['traffic', round2(steppedUsd(fromStorage, p.egress_steps) + fromCdn * (p.cached_usd_per_gb ?? 0))],
    ['requests', round2(
      millions(writes) * p.write_usd_per_1m + millions(reads) * p.read_usd_per_1m
        + millions(over(u.reads, p.included_cdn_requests)) * p.cdn_request_usd_per_1m,
    )],
  ];
  const used = usage.reduce((sum, [, amount]) => sum + amount, 0);
  const credit = Math.min(used, p.usage_credit_usd);
  const parts = p.base_usd > 0 ? [`$${fixed(p.base_usd, 2)} plan`] : [];
  parts.push(...usage.filter(([, amount]) => amount > 0).map(([name, amount]) => `${name} $${fixed(amount, 2)}`));
  let formula = parts.length === 0 ? 'within the free amounts' : parts.join(' + ');
  if (credit > 0) formula += ` - $${fixed(credit, 2)} usage credit`;
  let total = round2(p.base_usd + used - credit);
  if (total < p.minimum_usd) {
    total = p.minimum_usd;
    formula += `, raised to the $${fixed(total, 2)} minimum`;
  }
  return { plan: p.name, monthly_usd: total, formula };
}

/**
 * What one Copilot task costs before rounding. With a warm cache, new input is billed as a cache write
 * where that rate is listed: the next call reads it back.
 */
export function copilotTaskUsd(m: TokenRates, use: Pick<CopilotUse, 'calls' | 'input_tokens' | 'cached_pct' | 'output_tokens'>): number {
  const long = m.long_context_threshold_tokens !== null && use.input_tokens > m.long_context_threshold_tokens;
  const at = (standard: number, above: number | null) => (long ? (above ?? standard) : standard);
  const input = at(m.input_per_1m_usd, m.long_context_input_per_1m_usd);
  const write = long ? (m.long_context_cache_write_per_1m_usd ?? m.cache_write_per_1m_usd) : m.cache_write_per_1m_usd;
  const fresh = use.cached_pct > 0 ? (write ?? input) : input;
  const cached = use.cached_pct / 100;
  const perCall = use.input_tokens * ((1 - cached) * fresh + cached * at(m.cached_input_per_1m_usd, m.long_context_cached_input_per_1m_usd))
    + use.output_tokens * at(m.output_per_1m_usd, m.long_context_output_per_1m_usd);
  return (use.calls * perCall) / 1_000_000;
}

/** A Copilot plan for someone who uses this many credits a month: the plan, and every credit above the included ones. */
export function copilotBill(rules: CopilotRules, plan: CopilotPlan, credits: number): CopilotEstimate {
  const credits_extra = round2(Math.max(0, credits - plan.credits));
  return { credits_used: credits, credits_extra, monthly_usd: round2(plan.price_usd + credits_extra * rules.credit_usd) };
}

/** The credits of one person's month, tasks and code reviews together. */
export function copilotCredits(rules: CopilotRules, m: TokenRates, use: CopilotUse): number {
  const reviews = rules.reviews.reduce((sum, r) => sum + use[r.id] * r.average_usd, 0);
  return round2((use.tasks * copilotTaskUsd(m, use) + reviews) / rules.credit_usd);
}

/** One person's month on a Copilot plan. Undefined when the plan does not offer the model. */
export const estimateCopilot = (rules: CopilotRules, m: CopilotModel, plan: CopilotPlan, use: CopilotUse): CopilotEstimate | undefined =>
  (m.plans.includes(plan.id) ? copilotBill(rules, plan, copilotCredits(rules, m, use)) : undefined);

/** The cheapest plan for one month of sales, with at most one payout a month to a US bank account. */
export function estimatePayments(svc: PaymentService, use: PaymentUse): PaymentEstimate {
  const volume = use.sales * use.price_usd;
  const off = use.moving > 0 ? svc.moving_offer?.pct_off ?? 0 : 0;
  const abroad = round2(((volume * use.international_pct) / 100) * svc.international_pct / 100);
  const subscriptions = round2(((volume * use.subscription_pct) / 100) * svc.subscription_pct / 100);
  let best: PaymentEstimate | undefined;
  for (const p of svc.plans) {
    const pct = round2(p.pct - off);
    const rate = round2((volume * pct) / 100);
    const fees = round2(rate + abroad + subscriptions + use.sales * p.fixed_usd + p.monthly_usd);
    const sent = volume - fees;
    // A balance under the minimum waits, so one payout then covers several months.
    const months = sent > 0 ? Math.max(Math.ceil(svc.payout.min_balance_usd / sent), 1) : 1;
    const balance = sent * months;
    const small = balance < svc.payout.small_below_usd ? svc.payout.small_usd : 0;
    const one = Math.max(svc.payout.fixed_usd + (balance * svc.payout.pct) / 100, svc.payout.min_usd) + small;
    const payout = sent > 0 ? round2(one / months) : 0;
    const extras: [number, string][] = [[abroad, 'foreign cards'], [subscriptions, 'subscriptions'], [p.monthly_usd, 'plan'], [payout, months > 12 ? 'payout less than once a year' : months > 1 ? `payout every ${months} months` : 'payout']];
    const formula = [
      `${pct}% $${rate.toFixed(2)}`,
      `${use.sales} x $${p.fixed_usd.toFixed(2)}`,
      // A wait is worth knowing even when the payout is free.
      ...extras.filter(([usd, what]) => usd > 0 || what.startsWith('payout ')).map(([usd, what]) => `${what} $${usd.toFixed(2)}`),
    ].join(' + ');
    const monthly_usd = round2(fees + payout);
    if (!best || monthly_usd < best.monthly_usd) best = { plan: p.name, fees_usd: fees, payout_usd: payout, monthly_usd, formula };
  }
  return best!;
}

/**
 * The cheapest plan of this storage service for one month of use. `undefined` when the vendor's own
 * policy does not allow this much traffic for what is stored, or it publishes no price for this size.
 */
export function estimateStorage(svc: StorageService, usage: StorageUse): StorageEstimate | undefined {
  let best: StorageEstimate | undefined;
  for (const p of svc.plans) {
    const e = priceStoragePlan(p, usage);
    if (e && (!best || e.monthly_usd < best.monthly_usd)) best = e;
  }
  return best;
}
