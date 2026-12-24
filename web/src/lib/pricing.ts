import type {
  SsoEstimate, SsoPlan,
  Dataset,
  ExpiryPoint,
  LayerEstimate,
  LlmModel,
  ScalingPoint,
  Service,
  SimulationOutput,
  StackInput,
  SwapPair,
  Tier,
  TriggeredCliff,
} from './types';

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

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
  return dbGb <= 1 ? 1 : Math.ceil(dbGb / t.db_step_gb) * t.db_step_gb;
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
    ? `${((over * REQUESTS_PER_USER) / 1_000_000).toFixed(2)}M requests x $${((usdPerUser * 1_000_000) / REQUESTS_PER_USER).toFixed(3)} per 1M`
    : `${over} ${label} x $${(usdPerUser * 1000).toFixed(4)} per 1K`;
}

function priceTier(tier: Tier, inp: StackInput, cat: string, byRequest: boolean): TierCost {
  let total = tier.base_usd;
  const parts: string[] = [`${tier.name} $${tier.base_usd.toFixed(2)}`];

  const seatsOver = Math.max(0, inp.seats - tier.included_seats);
  if (seatsOver > 0 && tier.per_seat_usd > 0) {
    const add = seatsOver * tier.per_seat_usd;
    total += add;
    parts.push(`${seatsOver} extra seats x $${tier.per_seat_usd.toFixed(2)} = $${add.toFixed(2)}`);
  }
  const serverExtra = dbServerExtra(tier, inp.db_memory_gb) ?? 0;
  if (serverExtra > 0) {
    total += serverExtra;
    parts.push(`${inp.db_memory_gb} GB database server +$${serverExtra.toFixed(2)}`);
  }
  let { egressOver, mauOver, egressUsd, mauUsd } = meteredUsage(tier, inp);
  const credited = tier.usage_credit_usd > 0;
  if (credited && egressUsd + mauUsd > 0) {
    let add = Math.max(0, egressUsd + mauUsd - tier.usage_credit_usd);
    let packs = '';
    if (tier.usage_pack_usd > 0) {
      // A tenth of a cent of tolerance: credits convert to dollars with rounded rates.
      add = Math.max(0, Math.ceil((add - 0.001) / tier.usage_pack_usd)) * tier.usage_pack_usd;
      packs = `, in $${tier.usage_pack_usd.toFixed(0)} packs`;
    }
    total += add;
    const metered: string[] = [];
    if (egressUsd > 0) metered.push(`${egressOver.toFixed(1)} GB egress x $${tier.overage_egress_per_gb_usd.toFixed(3)}`);
    if (mauUsd > 0) metered.push(meteredUnits(mauOver, tier.mau_overage_usd, byRequest, 'MAU'));
    parts.push(`$${add.toFixed(2)} above the $${tier.usage_credit_usd.toFixed(2)} usage credit${packs} (${metered.join(' + ')} = $${(egressUsd + mauUsd).toFixed(2)})`);
    if (add === 0) {
      // Paid from the credit, so nothing here is an overage.
      egressOver = 0;
      mauOver = 0;
    }
  }
  if (!credited && egressUsd > 0) {
    total += egressUsd;
    parts.push(`${egressOver.toFixed(1)} GB egress x $${tier.overage_egress_per_gb_usd.toFixed(3)} = $${egressUsd.toFixed(2)}`);
  }
  const dbOver = cat === 'database' ? Math.max(0, billedStorage(tier, inp.db_gb) - tier.max_db_gb) : 0;
  if (dbOver > 0 && tier.db_overage_per_gb_usd > 0) {
    const add = dbOver * tier.db_overage_per_gb_usd;
    total += add;
    parts.push(`${dbOver.toFixed(1)} GB DB x $${tier.db_overage_per_gb_usd.toFixed(3)} = $${add.toFixed(2)}`);
  }
  if (!credited && mauUsd > 0) {
    total += mauUsd;
    parts.push(`${meteredUnits(mauOver, tier.mau_overage_usd, byRequest, 'extra MAU')} = $${mauUsd.toFixed(2)}`);
  }
  const emailsOver = cat === 'email' ? Math.max(0, inp.emails_per_month - tier.included_emails_per_month) : 0;
  if (emailsOver > 0 && tier.overage_email_per_1k_usd > 0) {
    const add = (emailsOver / 1000) * tier.overage_email_per_1k_usd;
    total += add;
    parts.push(`${(emailsOver / 1000).toFixed(1)}K emails x $${tier.overage_email_per_1k_usd.toFixed(2)} = $${add.toFixed(2)}`);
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
  // Whether the same stack without this usage would be on another plan that is not dearer.
  const jumped = (without: StackInput): boolean => {
    const other = fits ? bestTier(svc, without)?.tier : undefined;
    return other !== undefined && other.id !== tier.id && other.base_usd <= tier.base_usd;
  };
  // Traffic is only the reason when it changes the plan without any users too.
  const trafficAloneMoves = (): boolean => {
    const id = (egress_gb: number) => bestTier(svc, { ...inp, mau: 0, egress_gb })?.tier.id;
    return id(inp.egress_gb) !== id(0);
  };
  const cliffs: TriggeredCliff[] = svc.cliffs
    .filter((c) => {
      switch (c.trigger) {
        case 'commercial_disallowed': return inp.commercial && !first.commercial_allowed;
        case 'extra_seats': return inp.seats > first.included_seats && tier.id !== first.id;
        case 'egress_overage': return egressOver > 0 && tier.overage_egress_per_gb_usd > 0;
        case 'usage_overage': return egressOver > 0 || mauOver > 0;
        case 'free_user_limit': return first.max_mau > 0 && inp.mau > first.max_mau;
        case 'users_tier_jump': return jumped({ ...inp, mau: 0 });
        case 'traffic_tier_jump': return jumped({ ...inp, egress_gb: 0 }) && trafficAloneMoves();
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
    formula: `${parts.join(' + ')} => $${rounded.toFixed(2)}/mo`,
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
 * A database in the same workspace as the host (Render Postgres) shares the workspace fee the host pays.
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
    formula: `${planName} $${plan.monthly_usd.toFixed(2)} + ${est.formula.split(' => ')[0]} => $${total.toFixed(2)}/mo`,
    cliffs: [{
      service_id: svc.id,
      severity: 'warning',
      headline: `${svc.name} needs the ${planName} ($${plan.monthly_usd.toFixed(2)}/mo)`,
      detail: `${svc.name} is only sold as part of ${hostName}. If ${hostName} is also your database, you pay for the plan once.`,
      official_url: svc.official_url,
    }, ...est.cliffs],
  };
}

function estimateInHostWorkspace(ds: Pick<Dataset, 'services'>, svc: Service, inp: StackInput): LayerEstimate {
  // The host layer already counts the app's traffic, and queries stay on the private network.
  const est = estimateService(svc, { ...inp, egress_gb: 0 });
  const fee = svc.tiers.find((t) => t.name === est.selected_tier)?.workspace_fee_usd ?? 0;
  if (fee === 0) return est;
  const hostName = ds.services.find((s) => s.id === inp.hosting_id)?.name ?? '';
  const total = round2(est.monthly_usd - fee);
  return {
    ...est,
    monthly_usd: total,
    formula: `${est.formula.split(' => ')[0]} - $${fee.toFixed(2)} workspace fee paid with ${hostName} hosting => $${total.toFixed(2)}/mo`,
  };
}

/** Last day (YYYY-MM-DD) the current price applies when a new one starts on `effectiveDate`. */
export function lastDayBefore(effectiveDate: string): string {
  return new Date(Date.parse(effectiveDate) - 86_400_000).toISOString().slice(0, 10);
}

/** Switches models to vendor-announced prices that are in effect on `today` (YYYY-MM-DD, UTC). */
export function applyScheduledPrices(ds: Dataset, today: string): Dataset {
  return {
    ...ds,
    models: ds.models.map((m) => {
      if (!m.scheduled_price || m.scheduled_price.effective_date > today) return m;
      const { effective_date: _, ...prices } = m.scheduled_price;
      return { ...m, ...prices, scheduled_price: null };
    }),
  };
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
  const cliffs: TriggeredCliff[] = isLong
    ? [{
        service_id: model.id,
        severity: 'critical',
        headline: `${model.name} long-context rate cliff triggered`,
        detail: `Avg input exceeds ${model.long_context_threshold_tokens ?? 0} tokens; rates jumped to $${inRate.toFixed(2)}/$${outRate.toFixed(2)} per 1M.`,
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
    formula: `${inM.toFixed(2)}M in (${(cacheFrac * 100).toFixed(0)}% cached @ $${cachedRate.toFixed(3)}, uncached @ $${inRate.toFixed(2)}) + ${outM.toFixed(2)}M out @ $${outRate.toFixed(2)} => $${rounded.toFixed(2)}/mo`,
    caveat: 'Modeled as 30 days x daily requests; retries not added.',
    field_note: model.field_note,
    last_verified: model.last_verified,
    official_url: model.official_url,
    cliffs,
  };
}

const LAYER_FIELD = { hosting: 'hosting_id', database: 'database_id', auth: 'auth_id', email: 'email_id' } as const;

/** The stack with the service of one category replaced. */
const withService = (inp: StackInput, svc: Service): StackInput => ({ ...inp, [LAYER_FIELD[svc.category as keyof typeof LAYER_FIELD]]: svc.id });

/**
 * What the four service layers cost together. Some prices depend on another layer: Supabase Auth
 * comes with the Supabase plan, and Render Postgres shares a workspace fee with Render hosting.
 */
function servicesUsd(ds: Dataset, inp: StackInput): number {
  return round2(Object.values(LAYER_FIELD).reduce((sum, field) => {
    const svc = ds.services.find((s) => s.id === inp[field]);
    return sum + (svc ? estimateLayer(ds, svc, inp).monthly_usd : 0);
  }, 0));
}

/**
 * The curated alternative wins when it meets the requirements and makes the stack cheaper. Otherwise
 * falls back to the cheapest service in the category that does, so "no swap" really
 * means nothing tracked is cheaper. A database on the same engine comes first, because moving to
 * another one means rewriting queries. Static-only hosts cannot replace a server runtime.
 * When a server size is asked for, a database that does not sell one is not a like-for-like swap.
 */
function cheaperService(ds: Dataset, svc: Service, inp: StackInput): { svc: Service; saved: number } | undefined {
  const currentUsd = servicesUsd(ds, inp);
  const quote = (s: Service) => {
    if (svc.category === 'database' && inp.db_memory_gb > 0 && !soldByMemory(s)) return undefined;
    const moved = withService(inp, s);
    const saved = round2(currentUsd - servicesUsd(ds, moved));
    return estimateLayer(ds, s, moved).fits && saved > 0.01 ? { svc: s, saved } : undefined;
  };
  const curatedSvc = ds.services.find((s) => s.id === svc.cheaper_alternative_id);
  const curated = curatedSvc && quote(curatedSvc);
  if (curated) return curated;
  let best: { svc: Service; saved: number } | undefined;
  const sameEngine = (s: Service) => s.database_engine === svc.database_engine;
  for (const s of ds.services) {
    if (s.category !== svc.category || s.id === svc.id || s.static_only) continue;
    const q = quote(s);
    if (!q) continue;
    if (!best || (sameEngine(s) === sameEngine(best.svc) ? q.saved > best.saved : sameEngine(s))) best = q;
  }
  return best;
}

export function simulateStack(ds: Dataset, inp: StackInput, creditOffsetUsd = 1000, expiryMonths = 12): SimulationOutput {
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
  for (const l of layers) {
    if (l.category === 'llm') {
      const m = ds.models.find((x) => x.id === l.service_id);
      if (m?.cheaper_alternative_id) {
        const altM = ds.models.find((x) => x.id === m.cheaper_alternative_id);
        if (altM) {
          const altEst = estimateLlm(altM, inp);
          if (altEst.monthly_usd + 0.01 < l.monthly_usd) {
            const save = round2(l.monthly_usd - altEst.monthly_usd);
            altTotal = round2(altTotal - save);
            swaps.push({ category: 'llm', from_id: l.service_id, to_id: altM.id, savings_usd: save });
          }
        }
      }
      continue;
    }
    // Without a qualifying plan the price is a reference, not a baseline for savings.
    if (!l.fits) continue;
    const svc = findSvc(l.service_id);
    const alt = svc && cheaperService(ds, svc, swapped);
    if (alt) {
      altTotal = round2(altTotal - alt.saved);
      swapped = withService(swapped, alt.svc);
      swaps.push({ category: l.category, from_id: l.service_id, to_id: alt.svc.id, savings_usd: alt.saved });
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
  const parts = [`${p.name} $${p.base_usd.toFixed(2)}`];
  let priced = p.included_connections;
  for (const step of p.connection_steps) {
    const count = Math.max(0, Math.min(customers, step.up_to) - priced);
    if (count > 0) {
      total += count * step.usd;
      parts.push(`${count} connections x $${step.usd.toFixed(2)}`);
    }
    priced = Math.max(priced, step.up_to);
  }
  const usersOver = Math.max(0, users - p.included_users);
  if (usersOver > 0 && p.user_usd > 0) {
    total += usersOver * p.user_usd;
    parts.push(`${usersOver} users x $${p.user_usd.toFixed(3)}`);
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
