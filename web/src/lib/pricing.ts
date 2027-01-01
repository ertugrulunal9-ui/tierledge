import type {
  ActionsEstimate,
  ActionsPlan,
  ActionsRules,
  ActionsUse,
  AgentEstimate,
  AgentUse,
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
  Dataset,
  EmbeddingEstimate,
  EmbeddingModel,
  EmbeddingUse,
  ExpiryPoint,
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
  LayerEstimate,
  LlmModel,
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
  ProjectEstimate,
  ProjectPlan,
  ProjectRule,
  ProjectUse,
  Sandbox,
  SandboxEstimate,
  SandboxPlan,
  SandboxSize,
  SandboxUse,
  ScalingPoint,
  SearchApi,
  SearchEstimate,
  ServerEstimate,
  ServerList,
  ServerNeed,
  Service,
  SimulationOutput,
  SpeechModel,
  SpeechUse,
  SsoEstimate,
  SsoPlan,
  StackData,
  StackInput,
  StorageEstimate,
  StoragePlan,
  StorageService,
  StorageStep,
  StorageUse,
  SupportEstimate,
  SupportPlan,
  SupportUse,
  SwapPair,
  Tier,
  Timestamps,
  TokenRates,
  TranscriptionModel,
  TranscriptionUse,
  TriggeredCliff,
  VectorEstimate,
  VectorServer,
  VectorStore,
  VectorUnit,
  VectorUse,
} from './types';

/** Lifts a half that has no exact binary form (27.175) back to a half, so it rounds up as on an invoice. */
const HALF_SLACK = 1e-7;

export function round2(v: number): number {
  return Math.round(v * 100 + HALF_SLACK) / 100;
}

/** A number for a formula. The Rust engine rounds the same way, so both print the same text. */
function fixed(v: number, digits: number): string {
  const p = 10 ** digits;
  return (Math.round(v * p + HALF_SLACK) / p).toFixed(digits);
}

/** Like `fixed`, with a third and fourth decimal when they are not zero: $0.10, but $0.0375. */
const exact = (v: number): string => fixed(v, 4).replace(/0{1,2}$/, '');

export function peakDailyEmails(emailsPerMonth: number): number {
  return Math.ceil((emailsPerMonth / 30) * 2.5);
}

/** Traffic and users above what the tier includes, and what they cost before any usage credit. */
function meteredUsage(t: Tier, inp: StackInput) {
  const egressOver = t.included_egress_gb > 0 || t.overage_egress_per_gb_usd > 0 ? Math.max(0, inp.egress_gb - t.included_egress_gb) : 0;
  const mauOver = t.mau_overage_usd > 0 ? Math.max(0, inp.mau - t.mau_overage_after) : 0;
  return { egressOver, mauOver, egressUsd: egressOver * t.overage_egress_per_gb_usd, mauUsd: mauOver * t.mau_overage_usd };
}

/** The storage a database is billed for, rounded up to the size the vendor sells. */
function billedStorage(t: Tier, dbGb: number): number {
  if (t.db_step_gb === 0) return dbGb;
  if (t.max_db_gb === 0 && dbGb <= 1) return 1;
  return t.max_db_gb + Math.ceil(Math.max(0, dbGb - t.max_db_gb) / t.db_step_gb) * t.db_step_gb;
}

/** The monthly charge for a database server with the memory asked for, or undefined when the plan sells none that big. */
function dbServerExtra(t: Tier, memoryGb: number): number | undefined {
  return memoryGb <= t.db_memory_gb ? 0 : t.db_sizes.find((s) => s.memory_gb >= memoryGb)?.extra_usd;
}

/** Whether the service sells database servers by memory. The others bill rows and storage. */
export const soldByMemory = (svc: Service): boolean => svc.tiers.some((t) => t.db_memory_gb > 0);

function tierFits(t: Tier, inp: StackInput, cat: string, peakDay: number, sized: boolean): boolean {
  if (inp.commercial && (!t.commercial_allowed || t.testing_only)) return false;
  if (inp.need_soc2 && !t.soc2_included) return false;
  if (inp.seats > t.included_seats && t.per_seat_usd === 0) return false;
  if (t.max_mau > 0 && inp.mau > t.max_mau) return false;
  if (cat === 'database' && t.max_db_gb > 0 && inp.db_gb > t.max_db_gb && t.db_overage_per_gb_usd === 0) return false;
  if (cat === 'database' && t.db_cap_gb > 0 && inp.db_gb > t.db_cap_gb) return false;
  if (sized && dbServerExtra(t, inp.db_memory_gb) === undefined) return false;
  if ((cat === 'hosting' || cat === 'database') && t.overage_egress_per_gb_usd === 0 && t.included_egress_gb > 0 && inp.egress_gb > t.included_egress_gb) return false;
  if (t.usage_credit_is_cap) {
    const { egressUsd, mauUsd } = meteredUsage(t, inp);
    if (egressUsd + mauUsd > t.usage_credit_usd + 1e-9) return false;
  }
  if (cat === 'email') {
    if (t.max_emails_per_month > 0 && inp.emails_per_month > t.max_emails_per_month) return false;
    if (t.max_emails_per_day > 0 && peakDay > t.max_emails_per_day) return false;
  }
  return true;
}

/** Price for display; a reference price for a plan that does not qualify is never shown as a quote. */
export function priceLabel(est: LayerEstimate): string {
  return est.fits ? `$${est.monthly_usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/mo` : 'No plan fits';
}

interface TierCost {
  total: number;
  parts: string[];
  egressOver: number;
  mauOver: number;
}

/** Requests per user a month that the user numbers of request-billed tiers assume. */
export const REQUESTS_PER_USER = 100;

/** The metered part of a formula: users, or requests where the vendor bills those. */
function meteredUnits(over: number, usdPerUser: number, byRequest: boolean, label: string): string {
  return byRequest
    ? `${fixed((over * REQUESTS_PER_USER) / 1_000_000, 2)}M requests x $${fixed((usdPerUser * 1_000_000) / REQUESTS_PER_USER, 3)} per 1M`
    : `${over} ${label} x $${fixed(usdPerUser * 1000, 4)} per 1K`;
}

function priceTier(tier: Tier, inp: StackInput, cat: string, byRequest: boolean): TierCost {
  let total = tier.base_usd;
  const parts: string[] = [`${tier.name} $${fixed(tier.base_usd, 2)}`];

  const seatsOver = Math.max(0, inp.seats - tier.included_seats);
  if (seatsOver > 0 && tier.per_seat_usd > 0) {
    const add = seatsOver * tier.per_seat_usd;
    total += add;
    parts.push(`${countOf(seatsOver, 'extra seat')} x $${fixed(tier.per_seat_usd, 2)} = $${fixed(add, 2)}`);
  }
  const serverExtra = dbServerExtra(tier, inp.db_memory_gb) ?? 0;
  if (serverExtra > 0) {
    total += serverExtra;
    parts.push(`${inp.db_memory_gb} GB database server +$${fixed(serverExtra, 2)}`);
  }
  let { egressOver, mauOver, egressUsd, mauUsd } = meteredUsage(tier, inp);
  const credited = tier.usage_credit_usd > 0;
  if (credited && egressUsd + mauUsd > 0) {
    let add = Math.max(0, egressUsd + mauUsd - tier.usage_credit_usd);
    let packs = '';
    if (tier.usage_pack_usd > 0) {
      // A tenth of a cent of tolerance: credits convert to dollars with rounded rates.
      add = Math.max(0, Math.ceil((add - 0.001) / tier.usage_pack_usd)) * tier.usage_pack_usd;
      packs = `, in $${fixed(tier.usage_pack_usd, 0)} packs`;
    }
    total += add;
    const metered: string[] = [];
    if (egressUsd > 0) metered.push(`${fixed(egressOver, 1)} GB egress x $${fixed(tier.overage_egress_per_gb_usd, 3)}`);
    if (mauUsd > 0) metered.push(meteredUnits(mauOver, tier.mau_overage_usd, byRequest, 'MAU'));
    parts.push(`$${fixed(add, 2)} above the $${fixed(tier.usage_credit_usd, 2)} usage credit${packs} (${metered.join(' + ')} = $${fixed(egressUsd + mauUsd, 2)})`);
    if (add === 0) {
      // Paid from the credit, so nothing here is an overage.
      egressOver = 0;
      mauOver = 0;
    }
  }
  if (!credited && egressUsd > 0) {
    total += egressUsd;
    parts.push(`${fixed(egressOver, 1)} GB egress x $${fixed(tier.overage_egress_per_gb_usd, 3)} = $${fixed(egressUsd, 2)}`);
  }
  const dbOver = cat === 'database' ? Math.max(0, billedStorage(tier, inp.db_gb) - tier.max_db_gb) : 0;
  if (dbOver > 0 && tier.db_overage_per_gb_usd > 0) {
    const add = dbOver * tier.db_overage_per_gb_usd;
    total += add;
    parts.push(`${fixed(dbOver, 1)} GB DB x $${fixed(tier.db_overage_per_gb_usd, 3)} = $${fixed(add, 2)}`);
  }
  if (!credited && mauUsd > 0) {
    total += mauUsd;
    parts.push(`${meteredUnits(mauOver, tier.mau_overage_usd, byRequest, 'extra MAU')} = $${fixed(mauUsd, 2)}`);
  }
  const cpuOver = Math.max(0, inp.mau * REQUESTS_PER_USER * tier.cpu_ms_per_request - tier.included_cpu_ms) / 1e6;
  if (cpuOver > 0 && tier.cpu_usd_per_1m_ms > 0) {
    const add = cpuOver * tier.cpu_usd_per_1m_ms;
    total += add;
    if (add >= 0.005) parts.push(`${fixed(cpuOver, 1)}M CPU-ms x $${fixed(tier.cpu_usd_per_1m_ms, 2)} per 1M = $${fixed(add, 2)}`);
  }
  const sentOver = cat === 'email' ? Math.max(0, inp.emails_per_month - tier.included_emails_per_month) : 0;
  const block = Math.max(1, tier.overage_email_step);
  const emailsOver = Math.ceil(sentOver / block) * block;
  if (emailsOver > 0 && tier.overage_email_per_1k_usd > 0) {
    const add = (emailsOver / 1000) * tier.overage_email_per_1k_usd;
    total += add;
    parts.push(`${fixed(emailsOver / 1000, 1)}K emails x $${fixed(tier.overage_email_per_1k_usd, 2)} = $${fixed(add, 2)}`);
  }
  return { total, parts, egressOver, mauOver };
}

/** Requirements no tier of this service can meet, for the "no plan fits" warning. */
function unmetRequirements(svc: Service, inp: StackInput): string {
  const unmet: string[] = [];
  if (inp.commercial && !svc.tiers.some((t) => t.commercial_allowed)) unmet.push('commercial use');
  if (inp.need_soc2 && !svc.tiers.some((t) => t.soc2_included)) unmet.push('SOC2');
  if (unmet.length === 0) unmet.push('this usage level');
  return unmet.join(' and ');
}

/** The cheapest tier that meets every requirement, with what it costs. */
function bestTier(svc: Service, inp: StackInput): { tier: Tier; cost: TierCost } | undefined {
  const peakDay = peakDailyEmails(inp.emails_per_month);
  const sized = soldByMemory(svc);
  let best: { tier: Tier; cost: TierCost } | undefined;
  for (const t of svc.tiers) {
    if (!tierFits(t, inp, svc.category, peakDay, sized)) continue;
    const c = priceTier(t, inp, svc.category, svc.bills_requests);
    if (!best || c.total < best.cost.total) best = { tier: t, cost: c };
  }
  return best;
}

/**
 * Whether users and whether traffic put the stack on a bigger plan than it would need when idle.
 * Traffic counts as a reason only if it changes the plan without any users too. When either one
 * alone would have been enough, both are reasons.
 */
function jumpCauses(svc: Service, inp: StackInput, tier: Tier): { users: boolean; traffic: boolean } {
  const plan = (mau: number, egress_gb: number) => bestTier(svc, { ...inp, mau, egress_gb })?.tier;
  const idle = plan(0, 0);
  if (!idle || idle.id === tier.id || idle.base_usd > tier.base_usd) return { users: false, traffic: false };
  const changes = (other: Tier | undefined, from: Tier) => other !== undefined && other.id !== from.id;
  const noUsers = plan(0, inp.egress_gb);
  const usersNeeded = changes(noUsers, tier);
  const trafficNeeded = changes(plan(inp.mau, 0), tier);
  const either = !usersNeeded && !trafficNeeded;
  return { users: usersNeeded || either, traffic: (trafficNeeded && changes(noUsers, idle)) || either };
}

/**
 * Prices the cheapest tier that meets every requirement. If none does, prices the
 * top tier for reference and marks the estimate `fits: false`.
 */
export function estimateService(svc: Service, stack: StackInput): LayerEstimate {
  const byRequest = svc.bills_requests;
  // Request-billed tiers count users at a fixed number of requests each, so scale the users instead.
  const inp = byRequest ? { ...stack, mau: Math.round((stack.mau * stack.requests_per_user) / REQUESTS_PER_USER) } : stack;
  const peakDay = peakDailyEmails(inp.emails_per_month);
  const best = bestTier(svc, inp);
  const fits = best !== undefined;
  const tier = best?.tier ?? svc.tiers[svc.tiers.length - 1];
  const { total, parts, egressOver, mauOver } = best?.cost ?? priceTier(tier, inp, svc.category, byRequest);

  const first = svc.tiers[0];
  const moved = fits ? jumpCauses(svc, inp, tier) : { users: false, traffic: false };
  const cliffs: TriggeredCliff[] = svc.cliffs
    .filter((c) => {
      switch (c.trigger) {
        case 'commercial_disallowed': return inp.commercial && !first.commercial_allowed;
        case 'extra_seats': return inp.seats > first.included_seats && tier.id !== first.id;
        case 'egress_overage': return egressOver > 0 && tier.overage_egress_per_gb_usd > 0;
        case 'usage_overage': return egressOver > 0 || mauOver > 0;
        case 'free_user_limit': return first.max_mau > 0 && inp.mau > first.max_mau;
        case 'users_tier_jump': return moved.users;
        case 'traffic_tier_jump': return moved.traffic;
        case 'paid_tier_jump': return fits && tier.id !== first.id && tier.base_usd > first.base_usd;
        case 'soc2_required': return inp.need_soc2 && !first.soc2_included;
        case 'always_on_floor': return tier.base_usd > 0;
        case 'mau_overage': return mauOver > 0 && tier.mau_overage_usd > 0;
        case 'daily_email_cap': return svc.category === 'email' && first.max_emails_per_day > 0 && peakDay > first.max_emails_per_day;
        default: return false;
      }
    })
    .map((c) => ({ service_id: svc.id, severity: c.severity, headline: c.headline, detail: c.detail, official_url: svc.official_url }));

  if (!fits) {
    cliffs.unshift({
      service_id: svc.id,
      severity: 'critical',
      headline: `No tracked ${svc.name} plan covers ${unmetRequirements(svc, inp)}`,
      detail: `The amount shown is the ${tier.name} list price for reference only, not a plan that meets your requirements.`,
      official_url: svc.official_url,
    });
  }

  const rounded = round2(total);
  return {
    category: svc.category,
    service_id: svc.id,
    service_name: svc.name,
    selected_tier: tier.name,
    fits,
    monthly_usd: rounded,
    formula: `${parts.join(' + ')} => $${fixed(rounded, 2)}/mo`,
    caveat: tier.caveat,
    field_note: svc.field_note,
    last_verified: svc.last_verified,
    official_url: svc.official_url,
    cliffs,
  };
}

/**
 * Prices a service inside a stack. A service sold only as part of another vendor's plans (Supabase
 * Auth) also needs one of those plans; it is added here unless the database layer already pays for it.
 * A service in the same workspace as the host (Render Postgres, Cloudflare Email Service) shares the fee the host pays.
 */
export function estimateLayer(ds: Pick<Dataset, 'services'>, svc: Service, inp: StackInput): LayerEstimate {
  if (svc.shares_workspace_with_id !== null && svc.shares_workspace_with_id === inp.hosting_id) return estimateInHostWorkspace(ds, svc, inp);
  const est = estimateService(svc, inp);
  const host = svc.bundled_with_id !== inp.database_id ? ds.services.find((s) => s.id === svc.bundled_with_id) : undefined;
  if (!host) return est;
  // The host's own user quota and SOC2 rules pick the plan. The app's data stays elsewhere.
  const plan = estimateService(host, { ...inp, db_gb: 0, db_memory_gb: 0, egress_gb: 0 });
  if (plan.monthly_usd === 0) return est;
  const hostName = host.name.split(' (')[0];
  const planName = `${hostName} ${plan.selected_tier} plan`;
  const total = round2(est.monthly_usd + plan.monthly_usd);
  return {
    ...est,
    fits: est.fits && plan.fits,
    selected_tier: planName,
    monthly_usd: total,
    formula: `${planName} $${fixed(plan.monthly_usd, 2)} + ${est.formula.split(' => ')[0]} => $${fixed(total, 2)}/mo`,
    cliffs: [{
      service_id: svc.id,
      severity: 'warning',
      headline: `${svc.name} needs the ${planName} ($${fixed(plan.monthly_usd, 2)}/mo)`,
      detail: `${svc.name} is only sold as part of ${hostName}. If ${hostName} is also your database, you pay for the plan once.`,
      official_url: svc.official_url,
    }, ...est.cliffs],
  };
}

function estimateInHostWorkspace(ds: Pick<Dataset, 'services'>, svc: Service, inp: StackInput): LayerEstimate {
  // The host layer already counts the app's traffic, and queries stay on the private network.
  const est = estimateService(svc, { ...inp, egress_gb: 0 });
  const host = ds.services.find((s) => s.id === inp.hosting_id);
  if (!host) return est;
  // A host on its free plan does not pay the fee yet.
  const fee = Math.min(svc.tiers.find((t) => t.name === est.selected_tier)?.workspace_fee_usd ?? 0, estimateService(host, inp).monthly_usd);
  if (fee === 0) return est;
  const total = round2(est.monthly_usd - fee);
  return {
    ...est,
    monthly_usd: total,
    formula: `${est.formula.split(' => ')[0]} - $${fixed(fee, 2)} already paid with ${host.name} hosting => $${fixed(total, 2)}/mo`,
  };
}

/** Last day (YYYY-MM-DD) the current price applies when a new one starts on `effectiveDate`. */
export function lastDayBefore(effectiveDate: string): string {
  return new Date(Date.parse(effectiveDate) - 86_400_000).toISOString().slice(0, 10);
}

/** Switches models to vendor-announced prices that are in effect on `today` (YYYY-MM-DD, UTC). */
export function applyScheduledPrices<T extends Partial<Pick<Dataset, 'models' | 'older_models'>>>(ds: T, today: string): T {
  const onDate = (m: LlmModel): LlmModel => {
    let now = m;
    for (const key of ['scheduled_price', 'scheduled_cache_write'] as const) {
      const next = m[key];
      if (!next || next.effective_date > today) continue;
      const { effective_date: _, ...prices } = next;
      now = { ...now, ...prices, [key]: null };
    }
    return now;
  };
  return { ...ds, ...(ds.models && { models: ds.models.map(onDate) }), ...(ds.older_models && { older_models: ds.older_models.map(onDate) }) };
}

type LlmVolume = Pick<StackInput, 'ai_requests_per_day' | 'avg_input_tokens' | 'avg_output_tokens' | 'cache_hit_pct'>;

/** The rates that apply at this volume and the monthly cost before rounding to cents. */
export function llmCost(model: LlmModel, inp: LlmVolume) {
  const monthlyReqs = inp.ai_requests_per_day * 30;
  const isLong = model.long_context_threshold_tokens !== null && inp.avg_input_tokens > model.long_context_threshold_tokens;
  const inRate = isLong ? (model.long_context_input_per_1m_usd ?? model.input_per_1m_usd) : model.input_per_1m_usd;
  const outRate = isLong ? (model.long_context_output_per_1m_usd ?? model.output_per_1m_usd) : model.output_per_1m_usd;
  const cachedRate = isLong ? (model.long_context_cached_input_per_1m_usd ?? model.cached_input_per_1m_usd) : model.cached_input_per_1m_usd;
  const cacheFrac = Math.min(0.9, Math.max(0, inp.cache_hit_pct / 100));
  const inM = (monthlyReqs * inp.avg_input_tokens) / 1_000_000;
  const outM = (monthlyReqs * inp.avg_output_tokens) / 1_000_000;
  const cost = inM * (1 - cacheFrac) * inRate + inM * cacheFrac * cachedRate + outM * outRate;
  return { isLong, inRate, outRate, cachedRate, cacheFrac, inM, outM, cost };
}

export function estimateLlm(model: LlmModel, inp: LlmVolume): LayerEstimate {
  const { isLong, inRate, outRate, cachedRate, cacheFrac, inM, outM, cost } = llmCost(model, inp);
  const rounded = round2(cost);
  const most = model.long_context_threshold_tokens ?? 0;
  const cliffs: TriggeredCliff[] = isLong
    ? [{
        service_id: model.id,
        severity: 'critical',
        headline: `${model.name} costs more for prompts this long`,
        detail: `Avg input ${most % 1000 === 999 ? `reaches ${most + 1}` : `exceeds ${most}`} tokens; rates jumped to $${exact(inRate)}/$${exact(outRate)} per 1M.`,
        official_url: model.official_url,
      }]
    : [];
  return {
    category: 'llm',
    service_id: model.id,
    service_name: model.name,
    selected_tier: isLong ? 'Long Context' : 'Standard API',
    fits: true,
    monthly_usd: rounded,
    formula: `${exact(inM)}M in (${fixed(cacheFrac * 100, 0)}% cached @ $${exact(cachedRate)}, uncached @ $${exact(inRate)}) + ${exact(outM)}M out @ $${exact(outRate)} => $${fixed(rounded, 2)}/mo`,
    caveat: 'Modeled as 30 days x daily requests; retries not added.',
    field_note: model.field_note,
    last_verified: model.last_verified,
    official_url: model.official_url,
    cliffs,
  };
}

/** The tokens of an agent. Each call sends the first prompt again, with all that was written and read since. */
export function estimateAgent(model: LlmModel, u: AgentUse): AgentEstimate {
  const grows = u.result_tokens + u.output_tokens;
  const { min_tokens: least, tail_tokens: tail, keeps_replies: keepsReplies } = model.cache_rules ?? { min_tokens: 0, tail_tokens: 0, keeps_replies: false };
  let [usd, input_tokens, cached_tokens, prompt, long_context] = [0, 0, 0, 0, false];
  for (let step = 0; step < u.steps; step++) {
    const before = prompt;
    prompt = u.start_tokens + step * grows;
    const isLong = model.long_context_threshold_tokens !== null && prompt > model.long_context_threshold_tokens;
    const rate = (long: number | null, usual: number) => (isLong ? (long ?? usual) : usual);
    const inRate = rate(model.long_context_input_per_1m_usd, model.input_per_1m_usd);
    const writeRate = model.cache_write_per_1m_usd === null ? inRate : rate(model.long_context_cache_write_per_1m_usd, model.cache_write_per_1m_usd);
    const held = step === 0 ? 0 : grows < tail ? before - tail : before + (keepsReplies ? u.output_tokens : 0);
    const cached = u.cached && held > 0 && held >= least ? held : 0;
    const written = u.cached && prompt >= least ? Math.max(0, prompt - cached - tail) : 0;
    usd += cached * rate(model.long_context_cached_input_per_1m_usd, model.cached_input_per_1m_usd)
      + written * writeRate
      + (prompt - cached - written) * inRate
      + u.output_tokens * rate(model.long_context_output_per_1m_usd, model.output_per_1m_usd);
    input_tokens += prompt;
    cached_tokens += cached;
    long_context ||= isLong;
  }
  const task = usd / 1e6;
  return { monthly_usd: round2(task * u.tasks), task_usd: Math.round(task * 1e6 + HALF_SLACK) / 1e6, input_tokens, cached_tokens, longest_prompt: prompt, long_context };
}

const LAYER_FIELD = { hosting: 'hosting_id', database: 'database_id', auth: 'auth_id', email: 'email_id' } as const;

/** The stack with the service of one category replaced. */
const withService = (inp: StackInput, svc: Service): StackInput => ({ ...inp, [LAYER_FIELD[svc.category as keyof typeof LAYER_FIELD]]: svc.id });

/**
 * What the four service layers cost together. Some prices depend on another layer: Supabase Auth
 * comes with the Supabase plan, and Render Postgres shares a workspace fee with Render hosting.
 */
function servicesUsd(ds: StackData, inp: StackInput): number {
  return round2(Object.values(LAYER_FIELD).reduce((sum, field) => {
    const svc = ds.services.find((s) => s.id === inp[field]);
    return sum + (svc ? estimateLayer(ds, svc, inp).monthly_usd : 0);
  }, 0));
}

/** A swap that saves less than this a month is not worth a migration. */
export const MIN_SWAP_SAVING_USD = 1;
/** Moving to another database engine means rewriting queries, so it has to save more. */
export const MIN_ENGINE_SWAP_SAVING_USD = 5;

const sameEngine = (from: Service, to: Service): boolean => from.database_engine === to.database_engine;
const minSaving = (from: Service, to: Service): number => (sameEngine(from, to) ? MIN_SWAP_SAVING_USD : MIN_ENGINE_SWAP_SAVING_USD);

/** "1 connection", "2 connections". */
const countOf = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * Whether `to` can take over from `from` in the stack `moved`, whatever it costs. Static-only hosts
 * cannot replace a server runtime. When a server size is asked for, a database that does not sell
 * one is not a like-for-like swap.
 */
function canReplace(ds: StackData, from: Service, to: Service, moved: StackInput): boolean {
  return to.category === from.category && to.id !== from.id && !to.static_only
    && (to.category !== 'database' || moved.db_memory_gb <= 0 || soldByMemory(to))
    && estimateLayer(ds, to, moved).fits;
}

/**
 * The replacement that saves the most and meets the requirements. A database on the same engine
 * comes first, because moving to another one means rewriting queries.
 */
function cheaperService(ds: StackData, svc: Service, inp: StackInput): { svc: Service; saved: number } | undefined {
  const currentUsd = servicesUsd(ds, inp);
  const saving = (s: Service): { svc: Service; saved: number } | undefined => {
    const moved = withService(inp, s);
    const saved = round2(currentUsd - servicesUsd(ds, moved));
    return saved >= minSaving(svc, s) && canReplace(ds, svc, s, moved) ? { svc: s, saved } : undefined;
  };
  let best: { svc: Service; saved: number } | undefined;
  for (const s of ds.services) {
    const q = s.category === svc.category ? saving(s) : undefined;
    if (!q) continue;
    if (!best || (sameEngine(svc, s) === sameEngine(svc, best.svc) ? q.saved > best.saved : sameEngine(svc, s))) best = q;
  }
  return best;
}

/**
 * Services of the stack whose prices depend on each other: a host and its database in one workspace,
 * and an auth service sold inside a database plan with whichever database is used.
 */
function linkedServices(ds: StackData, inp: StackInput): Service[] {
  const [host, db, auth] = [inp.hosting_id, inp.database_id, inp.auth_id].map((id) => ds.services.find((s) => s.id === id));
  if (!host || !db || !auth) return [];
  const withHost = db.shares_workspace_with_id === host.id;
  const withAuth = Boolean(auth.bundled_with_id);
  return [...(withHost ? [host] : []), ...(withHost || withAuth ? [db] : []), ...(withAuth ? [auth] : [])];
}

/**
 * The swaps to suggest for linked services, with what each saves. Tries every combination, because one
 * by one can miss the cheapest result. Each extra move has to beat the best result with fewer.
 * `joint` says that the savings depend on each other: the first entry then carries all of it.
 */
function groupSwaps(ds: StackData, group: Service[], inp: StackInput): { swaps: { from: Service; to: Service; saved: number }[]; joint: boolean } {
  const currentUsd = servicesUsd(ds, inp);
  const apply = (to: Service[]) => to.reduce(withService, inp);
  const savedBy = (to: Service[]) => round2(currentUsd - servicesUsd(ds, apply(to)));
  const movesOf = (to: Service[]) => group.map((from, i) => ({ from, to: to[i] })).filter((m) => m.from.id !== m.to.id);
  let combos: Service[][] = [[]];
  for (const from of group) combos = combos.flatMap((c) => ds.services.filter((s) => s.category === from.category).map((s) => [...c, s]));
  // The best option by number of moves.
  type Option = { to: Service[]; saved: number; keeps: boolean };
  const best: (Option | undefined)[] = group.map(() => undefined);
  for (const to of combos) {
    const moves = movesOf(to);
    if (moves.length === 0) continue;
    const saved = savedBy(to);
    const least = Math.max(...moves.map((m) => minSaving(m.from, m.to)));
    if (saved < least || !moves.every((m) => canReplace(ds, m.from, m.to, apply(to)))) continue;
    const keeps = moves.every((m) => sameEngine(m.from, m.to));
    const x = best[moves.length - 1];
    if (!x || (keeps === x.keeps ? saved > x.saved : keeps)) best[moves.length - 1] = { to, saved, keeps };
  }
  const pick = best.reduce((fewer, more) => {
    if (!fewer || !more) return fewer ?? more;
    return (fewer.keeps === more.keeps ? more.saved >= round2(fewer.saved + MIN_SWAP_SAVING_USD) : more.keeps) ? more : fewer;
  }, undefined);
  if (!pick) return { swaps: [], joint: false };
  const to = [...pick.to];
  // What did not move may still have a swap of its own, such as to another database engine.
  group.forEach((from, i) => {
    if (to[i].id === from.id) to[i] = cheaperService(ds, from, apply(to))?.svc ?? to[i];
  });
  const moves = movesOf(to);
  const alone = moves.map((m) => savedBy([m.to]));
  const total = savedBy(to);
  const joint = moves.length > 1 && Math.abs(alone.reduce((a, b) => a + b, 0) - total) > 0.01;
  let left = total;
  const swaps = moves.map((m, i) => {
    const saved = i === moves.length - 1 || (joint && i === 0) ? left : joint ? 0 : alone[i];
    left = round2(left - saved);
    return { ...m, saved };
  });
  return { swaps, joint };
}

export function simulateStack(ds: StackData, inp: StackInput, creditOffsetUsd = 1000, expiryMonths = 12): SimulationOutput {
  const findSvc = (id: string) => ds.services.find((s) => s.id === id);
  const layers: LayerEstimate[] = [];
  for (const id of [inp.hosting_id, inp.database_id, inp.auth_id, inp.email_id]) {
    const svc = findSvc(id);
    if (!svc) throw new Error(`unknown service: ${id}`);
    layers.push(estimateLayer(ds, svc, inp));
  }
  if (inp.llm_model_id !== 'none' && inp.ai_requests_per_day > 0) {
    const m = ds.models.find((x) => x.id === inp.llm_model_id);
    if (!m) throw new Error(`unknown model: ${inp.llm_model_id}`);
    layers.push(estimateLlm(m, inp));
  }
  const total = round2(layers.reduce((acc, l) => acc + l.monthly_usd, 0));
  const cliffs = layers.flatMap((l) => l.cliffs);
  const baseMau = Math.max(1, inp.mau);
  const scalingCurve: ScalingPoint[] = [500, 2500, 10000, 50000, 100000].map((mau) => {
    const r = mau / baseMau;
    const scaled: StackInput = {
      ...inp,
      mau,
      db_gb: round2(Math.max(0.2, inp.db_gb * r)),
      egress_gb: round2(Math.max(1, inp.egress_gb * r)),
      emails_per_month: Math.max(100, Math.round(inp.emails_per_month * r)),
      ai_requests_per_day: Math.round(inp.ai_requests_per_day * r),
    };
    let sTotal = 0;
    for (const id of [inp.hosting_id, inp.database_id, inp.auth_id, inp.email_id]) {
      const s = findSvc(id);
      if (s) sTotal += estimateLayer(ds, s, scaled).monthly_usd;
    }
    if (inp.llm_model_id !== 'none' && scaled.ai_requests_per_day > 0) {
      const m = ds.models.find((x) => x.id === inp.llm_model_id);
      if (m) sTotal += estimateLlm(m, scaled).monthly_usd;
    }
    return { mau, monthly_usd: round2(sTotal) };
  });

  let altTotal = total;
  const swaps: SwapPair[] = [];
  // Each swap is priced on the stack the earlier ones leave, so together they reach `altTotal`.
  let swapped = inp;
  let grouped: string[] = [];
  for (const l of layers) {
    if (l.category === 'llm') {
      const m = ds.models.find((x) => x.id === l.service_id);
      if (m?.cheaper_alternative_id) {
        const altM = ds.models.find((x) => x.id === m.cheaper_alternative_id);
        if (altM) {
          const altEst = estimateLlm(altM, inp);
          const save = round2(l.monthly_usd - altEst.monthly_usd);
          if (save >= MIN_SWAP_SAVING_USD) {
            altTotal = round2(altTotal - save);
            swaps.push({ category: 'llm', from_id: l.service_id, to_id: altM.id, savings_usd: save, joint: false });
          }
        }
      }
      continue;
    }
    // Without a qualifying plan the price is a reference, not a baseline for savings.
    if (!l.fits || grouped.includes(l.service_id)) continue;
    if (grouped.length === 0) {
      const group = linkedServices(ds, swapped).filter((s) => layers.some((x) => x.service_id === s.id && x.fits));
      if (group.length > 1 && group[0].id === l.service_id) {
        const found = groupSwaps(ds, group, swapped);
        for (const { from, to, saved } of found.swaps) {
          altTotal = round2(altTotal - saved);
          swapped = withService(swapped, to);
          swaps.push({ category: from.category, from_id: from.id, to_id: to.id, savings_usd: saved, joint: found.joint });
        }
        grouped = group.map((s) => s.id);
        continue;
      }
    }
    const svc = findSvc(l.service_id);
    const alt = svc && cheaperService(ds, svc, swapped);
    if (alt) {
      altTotal = round2(altTotal - alt.saved);
      swapped = withService(swapped, alt.svc);
      swaps.push({ category: l.category, from_id: l.service_id, to_id: alt.svc.id, savings_usd: alt.saved, joint: false });
    }
  }
  let rem = Math.max(0, creditOffsetUsd);
  const expiryCliff24m: ExpiryPoint[] = [];
  for (let month = 1; month <= 24; month++) {
    const offset = month <= expiryMonths && rem > 0 ? round2(Math.min(rem, total)) : 0;
    rem = round2(rem - offset);
    expiryCliff24m.push({ month, billed_usd: round2(total - offset), offset_usd: offset });
  }
  return {
    layers,
    total_monthly_usd: total,
    total_annual_usd: round2(total * 12),
    cliffs,
    scaling_curve: scalingCurve,
    cheaper_alternative: {
      alt_monthly_usd: round2(altTotal),
      monthly_savings_usd: round2(total - altTotal),
      annual_savings_usd: round2((total - altTotal) * 12),
      swaps,
    },
    expiry_cliff_24m: expiryCliff24m,
  };
}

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
    const traffic = extra * (p.egress_usd_per_gb ?? 0);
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
  const cheapest = (system: boolean): KubernetesNode | null => {
    let best: KubernetesNode | null = null;
    for (const n of h.nodes) {
      const fits = n.memory_gb >= u.memory_gb && n.vcpus >= u.vcpus && !(u.dedicated && n.shared) && (n.system || !system);
      if (fits && (!best || n.usd < best.usd)) best = n;
    }
    return best;
  };
  const nodes = Math.max(u.nodes, h.system_nodes);
  const more = nodes - h.system_nodes;
  const [worker, system] = [cheapest(false), cheapest(true)];
  if (!tier || !worker || !system) return null;
  const cluster_usd = round2(tier.usd);
  const nodes_usd = round2((system.usd * h.system_nodes + worker.usd * more) * hours);
  const extras_usd = round2((h.disk_usd + h.address_usd * hours) * nodes);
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

/** An average month of 730 hours, as the vendors count it. */
const DAYS_PER_MONTH = 730 / 24;

/**
 * The part of the projects a plan takes. The paid plan next to a free one carries the traffic of all of them.
 */
interface ProjectShare { count: number; total: number; traffic: boolean }
interface ProjectCost { usd: number; parts: string[] }

const projectInput = (use: ProjectUse, mau: number, db_gb: number, egress_gb: number): StackInput => ({
  hosting_id: '', database_id: '', auth_id: '', email_id: '', llm_model_id: '',
  mau, seats: 1, db_gb, db_memory_gb: 0, requests_per_user: REQUESTS_PER_USER, egress_gb, emails_per_month: 0,
  ai_requests_per_day: 0, avg_input_tokens: 0, avg_output_tokens: 0, cache_hit_pct: 0, commercial: use.commercial > 0, need_soc2: false,
});

/**
 * Traffic above what is included. Undefined where an included amount without a rate is a limit;
 * a plan that names neither does not meter traffic.
 */
function projectTraffic(tier: Tier, included: number, egressGb: number): { over: number; usd: number } | undefined {
  const over = Math.max(0, egressGb - included);
  if (over > 0 && tier.included_egress_gb > 0 && tier.overage_egress_per_gb_usd === 0) return undefined;
  return { over, usd: over * tier.overage_egress_per_gb_usd };
}

const trafficPart = (tier: Tier, t: { over: number; usd: number }): string =>
  `${fixed(t.over, 1)} GB egress x $${exact(tier.overage_egress_per_gb_usd)} = $${fixed(t.usd, 2)}`;

/** One plan for its share of the projects. Undefined when they do not fit. */
function priceProjectPlan(svc: Service, tier: Tier, p: ProjectPlan, use: ProjectUse, share: ProjectShare): ProjectCost | undefined {
  const n = share.count;
  const hours = use.awake_hours * DAYS_PER_MONTH;
  // The traffic a visitor causes leaves the host. The app reads its database within the same cloud.
  const egressGb = share.traffic && svc.category === 'hosting' ? share.total * use.egress_gb : 0;
  // A paid plan counts the free projects next to it: they are in the same account.
  if (p.max_projects > 0 && (share.traffic ? share.total : n) > p.max_projects) return undefined;
  if (p.always_sleeps && use.awake_hours >= 24) return undefined;
  if ((p.hours_each > 0 && hours > p.hours_each) || (p.hours_total > 0 && n * hours > p.hours_total)) return undefined;
  if (p.max_total_db_gb > 0 && n * use.db_gb > p.max_total_db_gb) return undefined;
  const pooled = p.billing === 'pooled';
  // A plan that limits awake hours already limits what the users can do.
  const mau = pooled ? use.mau * n : p.hours_each > 0 ? 0 : use.mau;
  const inp = projectInput(use, mau, pooled ? n * use.db_gb : use.db_gb, pooled ? egressGb : 0);
  if (!tierFits(tier, inp, svc.category, 0, soldByMemory(svc))) return undefined;
  if (pooled) {
    const cost = priceTier(tier, inp, svc.category, svc.bills_requests);
    return { usd: cost.total, parts: cost.parts };
  }
  if (p.billing === 'hourly') {
    const used = [`${n} x ${fixed(hours, 0)} awake hours x $${fixed(p.hour_usd, 4)}`];
    if (p.storage_per_gb_usd > 0) used.push(`${fixed(n * use.db_gb, 1)} GB x $${fixed(p.storage_per_gb_usd, 2)}`);
    if (egressGb > 0 && p.egress_per_gb_usd > 0) used.push(`${fixed(egressGb, 1)} GB egress x $${exact(p.egress_per_gb_usd)}`);
    const usage = n * (hours * p.hour_usd + use.db_gb * p.storage_per_gb_usd) + egressGb * p.egress_per_gb_usd;
    if (p.credit_is_cap && usage > p.credit_usd + 1e-9) return undefined;
    const extra = Math.max(0, usage - p.credit_usd);
    const parts = p.credit_usd > 0
      ? [`${tier.name} $${p.fee_usd.toFixed(2)} + $${fixed(extra, 2)} above the $${p.credit_usd.toFixed(2)} usage credit (${used.join(' + ')} = $${fixed(usage, 2)})`]
      : used;
    return { usd: p.fee_usd + extra, parts };
  }
  const traffic = projectTraffic(tier, tier.included_egress_gb * (p.egress_shared ? 1 : share.total), egressGb);
  if (!traffic) return undefined;
  const each = priceTier(tier, inp, svc.category, svc.bills_requests).total - p.fee_usd;
  const parts: string[] = [];
  if (p.fee_usd > 0) parts.push(`${tier.name} $${fixed(p.fee_usd, 2)} once`);
  if (each > 0) parts.push(`${countOf(n, 'project')} x $${fixed(each, 2)}`);
  if (traffic.usd > 0) parts.push(trafficPart(tier, traffic));
  return { usd: p.fee_usd + n * each + traffic.usd, parts };
}

/** The cheapest servers that hold all projects. They can have different sizes. */
function priceProjectServers(svc: Service, sizes: { p: ProjectPlan; tier: Tier }[], use: ProjectUse): ProjectEstimate | undefined {
  const prices = sizes.map(({ p, tier }) => {
    const inp = projectInput(use, use.mau * Math.min(use.projects, p.max_projects), use.db_gb, 0);
    return tierFits(tier, inp, svc.category, 0, soldByMemory(svc)) ? priceTier(tier, inp, svc.category, svc.bills_requests).total : undefined;
  });
  // The cheapest way to hold 1, 2, 3 and more projects, each built on the smaller ones.
  const best: { usd: number; servers: number[] }[] = [{ usd: 0, servers: sizes.map(() => 0) }];
  for (let held = 1; held <= use.projects; held++) {
    let low: { usd: number; servers: number[] } | undefined;
    prices.forEach((usd, i) => {
      if (usd === undefined) return;
      const before = best[Math.max(0, held - sizes[i].p.max_projects)];
      if (!low || before.usd + usd < low.usd) low = { usd: before.usd + usd, servers: before.servers.map((n, k) => (k === i ? n + 1 : n)) };
    });
    if (!low) return undefined;
    best.push(low);
  }
  const { usd, servers } = best[use.projects];
  const used = sizes.map((_, i) => i).filter((i) => servers[i] > 0).reverse();
  const traffic = projectTraffic(sizes[used[0]].tier, used.reduce((sum, i) => sum + servers[i] * sizes[i].tier.included_egress_gb, 0), use.projects * use.egress_gb);
  if (!traffic) return undefined;
  const count = servers.reduce((sum, n) => sum + n, 0);
  const parts = used.map((i) => `${count === 1 ? '' : `${sizes[i].tier.name} `}${servers[i] > 1 ? `${servers[i]} x ` : ''}$${fixed(prices[i]!, 2)}`);
  if (traffic.usd > 0) parts.push(trafficPart(sizes[used[0]].tier, traffic));
  return { tier_ids: used.map((i) => sizes[i].tier.id), plan: count === 1 ? sizes[used[0]].tier.name : countOf(count, 'server'), monthly_usd: round2(usd + traffic.usd), formula: parts.join(' + ') };
}

/** The cheapest way to run several projects of the same size for one month. Undefined when no plan takes them. */
export function estimateProjects(svc: Service, rule: ProjectRule, use: ProjectUse): ProjectEstimate | undefined {
  const plans = rule.plans.map((p) => ({ p, tier: svc.tiers.find((t) => t.id === p.tier_id)! }));
  if (rule.plans.every((p) => p.billing === 'server')) return priceProjectServers(svc, plans, use);
  const total = use.projects;
  let best: ProjectEstimate | undefined;
  const offer = (tiers: Tier[], usd: number, parts: string[]) => {
    const monthly_usd = round2(usd);
    if (!best || monthly_usd < best.monthly_usd) best = { tier_ids: tiers.map((t) => t.id), plan: tiers.map((t) => t.name).join(' and '), monthly_usd, formula: parts.join(' + ') };
  };
  for (const { p, tier } of plans) {
    const cost = priceProjectPlan(svc, tier, p, use, { count: total, total, traffic: true });
    if (cost) offer([tier], cost.usd, cost.parts);
  }
  // As many projects as fit on the small plan, the others on a paid one. The ones that earn money are among the paid ones.
  for (const small of plans.filter((x) => x.p.beside_paid)) {
    let count = total - 1;
    let first: ProjectCost | undefined;
    while (count > 0 && !(first = priceProjectPlan(svc, small.tier, small.p, { ...use, commercial: 0 }, { count, total, traffic: false }))) count--;
    if (!first) continue;
    for (const { p, tier } of plans.filter((x) => !x.p.beside_paid)) {
      const cost = priceProjectPlan(svc, tier, p, use, { count: total - count, total, traffic: true });
      if (cost) offer([small.tier, tier], first.usd + cost.usd, [...(first.usd > 0 ? first.parts : [`${countOf(count, 'project')} free`]), ...cost.parts]);
    }
  }
  return best;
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
