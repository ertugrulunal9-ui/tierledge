import type {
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

function tierFits(t: Tier, inp: StackInput, cat: string, peakDay: number): boolean {
  if (inp.commercial && !t.commercial_allowed) return false;
  if (inp.need_soc2 && !t.soc2_included) return false;
  if (inp.seats > t.included_seats && t.per_seat_usd === 0) return false;
  if (t.max_mau > 0 && inp.mau > t.max_mau) return false;
  if (cat === 'database' && t.max_db_gb > 0 && inp.db_gb > t.max_db_gb && t.db_overage_per_gb_usd === 0) return false;
  if (cat === 'hosting' && t.overage_egress_per_gb_usd === 0 && t.included_egress_gb > 0 && inp.egress_gb > t.included_egress_gb) return false;
  if (cat === 'email') {
    if (t.max_emails_per_month > 0 && inp.emails_per_month > t.max_emails_per_month) return false;
    if (t.max_emails_per_day > 0 && peakDay > t.max_emails_per_day) return false;
  }
  return true;
}

export function estimateService(svc: Service, inp: StackInput): LayerEstimate {
  const peakDay = peakDailyEmails(inp.emails_per_month);
  const tier = svc.tiers.find((t) => tierFits(t, inp, svc.category, peakDay)) ?? svc.tiers[svc.tiers.length - 1];
  let total = tier.base_usd;
  const parts: string[] = [`${tier.name} $${tier.base_usd.toFixed(2)}`];

  const seatsOver = Math.max(0, inp.seats - tier.included_seats);
  if (seatsOver > 0 && tier.per_seat_usd > 0) {
    const add = seatsOver * tier.per_seat_usd;
    total += add;
    parts.push(`${seatsOver} extra seats x $${tier.per_seat_usd.toFixed(2)} = $${add.toFixed(2)}`);
  }
  const egressOver = tier.included_egress_gb > 0 ? Math.max(0, inp.egress_gb - tier.included_egress_gb) : 0;
  if (egressOver > 0 && tier.overage_egress_per_gb_usd > 0) {
    const add = egressOver * tier.overage_egress_per_gb_usd;
    total += add;
    parts.push(`${egressOver.toFixed(1)} GB egress x $${tier.overage_egress_per_gb_usd.toFixed(3)} = $${add.toFixed(2)}`);
  }
  const dbOver = svc.category === 'database' && tier.max_db_gb > 0 ? Math.max(0, inp.db_gb - tier.max_db_gb) : 0;
  if (dbOver > 0 && tier.db_overage_per_gb_usd > 0) {
    const add = dbOver * tier.db_overage_per_gb_usd;
    total += add;
    parts.push(`${dbOver.toFixed(1)} GB DB x $${tier.db_overage_per_gb_usd.toFixed(3)} = $${add.toFixed(2)}`);
  }
  const mauOver = tier.mau_overage_after > 0 ? Math.max(0, inp.mau - tier.mau_overage_after) : 0;
  if (mauOver > 0 && tier.mau_overage_usd > 0) {
    const add = mauOver * tier.mau_overage_usd;
    total += add;
    parts.push(`${mauOver} extra MAU x $${tier.mau_overage_usd.toFixed(5)} = $${add.toFixed(2)}`);
  }
  const emailsOver = svc.category === 'email' ? Math.max(0, inp.emails_per_month - tier.included_emails_per_month) : 0;
  if (emailsOver > 0 && tier.overage_email_per_1k_usd > 0) {
    const add = (emailsOver / 1000) * tier.overage_email_per_1k_usd;
    total += add;
    parts.push(`${(emailsOver / 1000).toFixed(1)}K emails x $${tier.overage_email_per_1k_usd.toFixed(2)} = $${add.toFixed(2)}`);
  }

  const first = svc.tiers[0];
  const cliffs: TriggeredCliff[] = svc.cliffs
    .filter((c) => {
      switch (c.trigger) {
        case 'commercial_disallowed': return inp.commercial && !first.commercial_allowed;
        case 'extra_seats': return inp.seats > first.included_seats && tier.id !== first.id;
        case 'egress_overage': return egressOver > 0 && tier.overage_egress_per_gb_usd > 0;
        case 'paid_tier_jump': return tier.id !== first.id && tier.base_usd > first.base_usd;
        case 'soc2_required': return inp.need_soc2 && !first.soc2_included;
        case 'always_on_floor': return tier.base_usd > 0;
        case 'mau_overage': return mauOver > 0 && tier.mau_overage_usd > 0;
        case 'daily_email_cap': return svc.category === 'email' && first.max_emails_per_day > 0 && peakDay > first.max_emails_per_day;
        default: return false;
      }
    })
    .map((c) => ({ service_id: svc.id, severity: c.severity, headline: c.headline, detail: c.detail, official_url: svc.official_url }));

  const rounded = round2(total);
  return {
    category: svc.category,
    service_id: svc.id,
    service_name: svc.name,
    selected_tier: tier.name,
    monthly_usd: rounded,
    formula: `${parts.join(' + ')} => $${rounded.toFixed(2)}/mo`,
    caveat: tier.caveat,
    field_note: svc.field_note,
    last_verified: svc.last_verified,
    official_url: svc.official_url,
    cliffs,
  };
}

export function estimateLlm(model: LlmModel, inp: StackInput): LayerEstimate {
  const monthlyReqs = inp.ai_requests_per_day * 30;
  const isLong = model.long_context_threshold_tokens !== null && inp.avg_input_tokens > model.long_context_threshold_tokens;
  const inRate = isLong ? (model.long_context_input_per_1m_usd ?? model.input_per_1m_usd) : model.input_per_1m_usd;
  const outRate = isLong ? (model.long_context_output_per_1m_usd ?? model.output_per_1m_usd) : model.output_per_1m_usd;
  const cacheFrac = Math.min(0.9, Math.max(0, inp.cache_hit_pct / 100));
  const inM = (monthlyReqs * inp.avg_input_tokens) / 1_000_000;
  const outM = (monthlyReqs * inp.avg_output_tokens) / 1_000_000;
  const cost = inM * (1 - cacheFrac) * inRate + inM * cacheFrac * model.cached_input_per_1m_usd + outM * outRate;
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
    monthly_usd: rounded,
    formula: `${inM.toFixed(2)}M in (${(cacheFrac * 100).toFixed(0)}% cached @ $${model.cached_input_per_1m_usd.toFixed(3)}, uncached @ $${inRate.toFixed(2)}) + ${outM.toFixed(2)}M out @ $${outRate.toFixed(2)} => $${rounded.toFixed(2)}/mo`,
    caveat: 'Modeled as 30 days x daily requests; retries not added.',
    field_note: model.field_note,
    last_verified: model.last_verified,
    official_url: model.official_url,
    cliffs,
  };
}

export function simulateStack(ds: Dataset, inp: StackInput, creditOffsetUsd = 1000, expiryMonths = 12): SimulationOutput {
  const findSvc = (id: string) => ds.services.find((s) => s.id === id);
  const layers: LayerEstimate[] = [];
  for (const id of [inp.hosting_id, inp.database_id, inp.auth_id, inp.email_id]) {
    const svc = findSvc(id);
    if (!svc) throw new Error(`unknown service: ${id}`);
    layers.push(estimateService(svc, inp));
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
      if (s) sTotal += estimateService(s, scaled).monthly_usd;
    }
    if (inp.llm_model_id !== 'none' && scaled.ai_requests_per_day > 0) {
      const m = ds.models.find((x) => x.id === inp.llm_model_id);
      if (m) sTotal += estimateLlm(m, scaled).monthly_usd;
    }
    return { mau, monthly_usd: round2(sTotal) };
  });

  let altTotal = total;
  const swaps: SwapPair[] = [];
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
    const svc = findSvc(l.service_id);
    if (svc?.cheaper_alternative_id) {
      const altSvc = findSvc(svc.cheaper_alternative_id);
      if (altSvc) {
        const altEst = estimateService(altSvc, inp);
        if (altEst.monthly_usd + 0.01 < l.monthly_usd) {
          const save = round2(l.monthly_usd - altEst.monthly_usd);
          altTotal = round2(altTotal - save);
          swaps.push({ category: l.category, from_id: l.service_id, to_id: altSvc.id, savings_usd: save });
        }
      }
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
