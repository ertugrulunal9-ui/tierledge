use crate::schema::{
    ActionsEstimate, ActionsPlan, ActionsRules, ActionsUse, AgentEstimate, AgentUse, AlternativeSummary, AppEstimate, AppHost, AppSize, AppUse, CodingBuyer, CodingEstimate, CodingTool,
    CodingUse, CopilotEstimate, CopilotModel, CopilotPlan, CopilotRules, CopilotUse, Dataset, EmbeddingEstimate, EmbeddingModel, EmbeddingUse, ExpiryPoint, HostedPrice, HostedUse,
    ImageModel, ImageUse, JobEstimate, JobService, JobUse, KubernetesEstimate, KubernetesHost, KubernetesNode, KubernetesUse, LayerEstimate, LlmModel, LogEstimate, LogRule, LogUse, OldVersion, OldVersionEstimate, OldVersionRegion, OldVersionUse, RedisEstimate, RedisHost, RedisUse, PaymentEstimate, PaymentService, PaymentUse, PriceStep, ProjectBilling,
    ProjectEstimate, ProjectPlan, ProjectRule, ProjectUse, REQUESTS_PER_USER, Sandbox, SandboxEstimate, SandboxSize, SandboxUse, ScalingPoint, SearchApi, SearchEstimate, SearchUse,
    ServerEstimate, ServerList, ServerNeed, Service, SimulationOutput, SpeechModel, SpeechUse, SsoEstimate, SsoPlan, StackInput, StorageEstimate, StoragePlan, StorageService, StorageStep,
    StorageUse, SupportEstimate, SupportPlan, SupportUse, SwapPair, Tier, Timestamps, TranscriptionModel, TranscriptionUse, TriggeredCliff, VectorEstimate, VectorServer, VectorStore, VectorUnit, VectorUse,
};

/// Lifts a half that has no exact binary form (27.175) back to a half, so it rounds up as on an invoice.
const HALF_SLACK: f64 = 1e-7;

pub fn round2(v: f64) -> f64 {
    (v * 100.0 + HALF_SLACK).round() / 100.0
}

/// A number for a formula. Rounds halves up, as the web engine does; `{:.2}` alone rounds them to even.
fn fixed(v: f64, digits: usize) -> String {
    let p = 10f64.powi(digits as i32);
    format!("{:.*}", digits, (v * p + HALF_SLACK).round() / p)
}

/// Like `fixed`, with a third and fourth decimal when they are not zero: $0.10, but $0.0375.
fn exact(v: f64) -> String {
    let s = fixed(v, 4);
    let cents = s.len() - 2;
    format!("{}{}", &s[..cents], s[cents..].trim_end_matches('0'))
}

pub fn peak_daily_emails(emails_per_month: u64) -> u64 {
    ((emails_per_month as f64 / 30.0) * 2.5).ceil() as u64
}

/// Traffic and users above what the tier includes, and what they cost before any usage credit.
struct Metered {
    egress_over: f64,
    mau_over: u64,
    egress_usd: f64,
    mau_usd: f64,
}

fn metered_usage(t: &Tier, inp: &StackInput) -> Metered {
    let egress_over = if t.included_egress_gb > 0.0 || t.overage_egress_per_gb_usd > 0.0 { (inp.egress_gb - t.included_egress_gb).max(0.0) } else { 0.0 };
    let mau_over = if t.mau_overage_usd > 0.0 { inp.mau.saturating_sub(t.mau_overage_after) } else { 0 };
    Metered { egress_over, mau_over, egress_usd: egress_over * t.overage_egress_per_gb_usd, mau_usd: mau_over as f64 * t.mau_overage_usd }
}

/// The storage a database is billed for, rounded up to the size the vendor sells.
fn billed_storage(t: &Tier, db_gb: f64) -> f64 {
    if t.db_step_gb == 0.0 {
        db_gb
    } else if t.max_db_gb == 0.0 && db_gb <= 1.0 {
        1.0
    } else {
        t.max_db_gb + ((db_gb - t.max_db_gb).max(0.0) / t.db_step_gb).ceil() * t.db_step_gb
    }
}

/// The monthly charge for a database server with the memory asked for, or `None` when the plan sells none that big.
fn db_server_extra(t: &Tier, memory_gb: f64) -> Option<f64> {
    if memory_gb <= t.db_memory_gb {
        return Some(0.0);
    }
    t.db_sizes.iter().find(|s| s.memory_gb >= memory_gb).map(|s| s.extra_usd)
}

/// `sized`: the service sells database servers by memory. The others bill rows and storage, so no size rules them out.
fn tier_fits(t: &Tier, inp: &StackInput, cat: &str, peak_day: u64, sized: bool) -> bool {
    if inp.commercial && (!t.commercial_allowed || t.testing_only) {
        return false;
    }
    if inp.need_soc2 && !t.soc2_included {
        return false;
    }
    if inp.seats > t.included_seats && t.per_seat_usd == 0.0 {
        return false;
    }
    if t.max_mau > 0 && inp.mau > t.max_mau {
        return false;
    }
    if cat == "database" && t.max_db_gb > 0.0 && inp.db_gb > t.max_db_gb && t.db_overage_per_gb_usd == 0.0 {
        return false;
    }
    if cat == "database" && t.db_cap_gb > 0.0 && inp.db_gb > t.db_cap_gb {
        return false;
    }
    if sized && db_server_extra(t, inp.db_memory_gb).is_none() {
        return false;
    }
    if matches!(cat, "hosting" | "database") && t.overage_egress_per_gb_usd == 0.0 && t.included_egress_gb > 0.0 && inp.egress_gb > t.included_egress_gb {
        return false;
    }
    if t.usage_credit_is_cap {
        let m = metered_usage(t, inp);
        if m.egress_usd + m.mau_usd > t.usage_credit_usd + 1e-9 {
            return false;
        }
    }
    if cat == "email" {
        if t.max_emails_per_month > 0 && inp.emails_per_month > t.max_emails_per_month {
            return false;
        }
        if t.max_emails_per_day > 0 && peak_day > t.max_emails_per_day {
            return false;
        }
    }
    true
}

struct TierCost {
    total: f64,
    parts: Vec<String>,
    egress_over: f64,
    mau_over: u64,
}

/// The metered part of a formula: users, or requests where the vendor bills those.
fn metered_units(over: u64, usd_per_user: f64, by_request: bool, label: &str) -> String {
    if by_request {
        let millions = (over * REQUESTS_PER_USER) as f64 / 1_000_000.0;
        format!("{}M requests x ${} per 1M", fixed(millions, 2), fixed(usd_per_user * 1_000_000.0 / REQUESTS_PER_USER as f64, 3))
    } else {
        format!("{} {} x ${} per 1K", over, label, fixed(usd_per_user * 1000.0, 4))
    }
}

fn price_tier(tier: &Tier, inp: &StackInput, cat: &str, by_request: bool) -> TierCost {
    let mut total = tier.base_usd;
    let mut parts = vec![format!("{} ${:.2}", tier.name, tier.base_usd)];
    let seats_over = inp.seats.saturating_sub(tier.included_seats);
    if seats_over > 0 && tier.per_seat_usd > 0.0 {
        let add = seats_over as f64 * tier.per_seat_usd;
        total += add;
        parts.push(format!("{} x ${:.2} = ${}", count_of(seats_over, "extra seat"), tier.per_seat_usd, fixed(add, 2)));
    }
    if let Some(add) = db_server_extra(tier, inp.db_memory_gb).filter(|add| *add > 0.0) {
        total += add;
        parts.push(format!("{} GB database server +${}", inp.db_memory_gb, fixed(add, 2)));
    }
    let Metered { mut egress_over, mut mau_over, egress_usd, mau_usd } = metered_usage(tier, inp);
    let credited = tier.usage_credit_usd > 0.0;
    if credited && egress_usd + mau_usd > 0.0 {
        let mut add = (egress_usd + mau_usd - tier.usage_credit_usd).max(0.0);
        let mut packs = String::new();
        if tier.usage_pack_usd > 0.0 {
            // A tenth of a cent of tolerance: credits convert to dollars with rounded rates.
            add = ((add - 0.001) / tier.usage_pack_usd).ceil().max(0.0) * tier.usage_pack_usd;
            packs = format!(", in ${:.0} packs", tier.usage_pack_usd);
        }
        total += add;
        let mut metered = Vec::new();
        if egress_usd > 0.0 {
            metered.push(format!("{} GB egress x ${}", fixed(egress_over, 1), fixed(tier.overage_egress_per_gb_usd, 3)));
        }
        if mau_usd > 0.0 {
            metered.push(metered_units(mau_over, tier.mau_overage_usd, by_request, "MAU"));
        }
        parts.push(format!(
            "${} above the ${:.2} usage credit{} ({} = ${})",
            fixed(add, 2), tier.usage_credit_usd, packs, metered.join(" + "), fixed(egress_usd + mau_usd, 2)
        ));
        if add == 0.0 {
            // Paid from the credit, so nothing here is an overage.
            egress_over = 0.0;
            mau_over = 0;
        }
    }
    if !credited && egress_usd > 0.0 {
        total += egress_usd;
        parts.push(format!("{} GB egress x ${} = ${}", fixed(egress_over, 1), fixed(tier.overage_egress_per_gb_usd, 3), fixed(egress_usd, 2)));
    }
    let db_over = if cat == "database" { (billed_storage(tier, inp.db_gb) - tier.max_db_gb).max(0.0) } else { 0.0 };
    if db_over > 0.0 && tier.db_overage_per_gb_usd > 0.0 {
        let add = db_over * tier.db_overage_per_gb_usd;
        total += add;
        parts.push(format!("{} GB DB x ${} = ${}", fixed(db_over, 1), fixed(tier.db_overage_per_gb_usd, 3), fixed(add, 2)));
    }
    if !credited && mau_usd > 0.0 {
        total += mau_usd;
        parts.push(format!("{} = ${}", metered_units(mau_over, tier.mau_overage_usd, by_request, "extra MAU"), fixed(mau_usd, 2)));
    }
    let cpu_over = (inp.mau as f64 * REQUESTS_PER_USER as f64 * tier.cpu_ms_per_request - tier.included_cpu_ms).max(0.0) / 1_000_000.0;
    if cpu_over > 0.0 && tier.cpu_usd_per_1m_ms > 0.0 {
        let add = cpu_over * tier.cpu_usd_per_1m_ms;
        total += add;
        if add >= 0.005 {
            parts.push(format!("{}M CPU-ms x ${} per 1M = ${}", fixed(cpu_over, 1), fixed(tier.cpu_usd_per_1m_ms, 2), fixed(add, 2)));
        }
    }
    let sent_over = if cat == "email" { inp.emails_per_month.saturating_sub(tier.included_emails_per_month) } else { 0 };
    let emails_over = sent_over.next_multiple_of(tier.overage_email_step.max(1));
    if emails_over > 0 && tier.overage_email_per_1k_usd > 0.0 {
        let add = (emails_over as f64 / 1000.0) * tier.overage_email_per_1k_usd;
        total += add;
        parts.push(format!("{}K emails x ${} = ${}", fixed(emails_over as f64 / 1000.0, 1), fixed(tier.overage_email_per_1k_usd, 2), fixed(add, 2)));
    }
    TierCost { total, parts, egress_over, mau_over }
}

/// Whether the service sells database servers by memory. The others bill rows and storage.
fn sold_by_memory(svc: &Service) -> bool {
    svc.tiers.iter().any(|t| t.db_memory_gb > 0.0)
}

/// Requirements no tier of this service can meet, for the "no plan fits" warning.
fn unmet_requirements(svc: &Service, inp: &StackInput) -> String {
    let mut unmet = Vec::new();
    if inp.commercial && !svc.tiers.iter().any(|t| t.commercial_allowed) {
        unmet.push("commercial use");
    }
    if inp.need_soc2 && !svc.tiers.iter().any(|t| t.soc2_included) {
        unmet.push("SOC2");
    }
    if unmet.is_empty() {
        unmet.push("this usage level");
    }
    unmet.join(" and ")
}

/// The cheapest tier that meets every requirement, with what it costs.
fn best_tier<'a>(svc: &'a Service, inp: &StackInput) -> Option<(&'a Tier, TierCost)> {
    let peak_day = peak_daily_emails(inp.emails_per_month);
    let sized = sold_by_memory(svc);
    let mut best: Option<(&Tier, TierCost)> = None;
    for t in svc.tiers.iter().filter(|t| tier_fits(t, inp, &svc.category, peak_day, sized)) {
        let cost = price_tier(t, inp, &svc.category, svc.bills_requests);
        if best.as_ref().is_none_or(|(_, b)| cost.total < b.total) {
            best = Some((t, cost));
        }
    }
    best
}

/// Whether users and whether traffic put the stack on a bigger plan than it would need when idle.
/// Traffic counts as a reason only if it changes the plan without any users too. When either one
/// alone would have been enough, both are reasons.
fn jump_causes(svc: &Service, inp: &StackInput, tier: &Tier) -> (bool, bool) {
    let plan = |mau: u64, egress_gb: f64| best_tier(svc, &StackInput { mau, egress_gb, ..inp.clone() }).map(|(t, _)| t);
    let Some(idle) = plan(0, 0.0).filter(|t| t.id != tier.id && t.base_usd <= tier.base_usd) else {
        return (false, false);
    };
    let changes = |other: Option<&Tier>, from: &Tier| other.is_some_and(|t| t.id != from.id);
    let (no_users, no_traffic) = (plan(0, inp.egress_gb), plan(inp.mau, 0.0));
    let (users_needed, traffic_needed) = (changes(no_users, tier), changes(no_traffic, tier));
    let either = !users_needed && !traffic_needed;
    (users_needed || either, (traffic_needed && changes(no_users, idle)) || either)
}

/// Prices the cheapest tier that meets every requirement. If none does, prices the
/// top tier for reference and marks the estimate `fits: false`.
pub fn estimate_service(svc: &Service, inp: &StackInput) -> LayerEstimate {
    let peak_day = peak_daily_emails(inp.emails_per_month);
    let by_request = svc.bills_requests;
    // Request-billed tiers count users at a fixed number of requests each, so scale the users instead.
    let scaled = by_request.then(|| StackInput { mau: (inp.mau as f64 * inp.requests_per_user as f64 / REQUESTS_PER_USER as f64).round() as u64, ..inp.clone() });
    let inp = scaled.as_ref().unwrap_or(inp);
    let best = best_tier(svc, inp);
    let fits = best.is_some();
    let (tier, cost) = best.unwrap_or_else(|| {
        let top = svc.tiers.last().expect("validated non-empty tiers");
        (top, price_tier(top, inp, &svc.category, by_request))
    });
    let TierCost { total, parts, egress_over, mau_over } = cost;
    let first = &svc.tiers[0];
    let (users_moved, traffic_moved) = if fits { jump_causes(svc, inp, tier) } else { (false, false) };
    let mut cliffs: Vec<TriggeredCliff> = svc.cliffs.iter().filter(|c| match c.trigger.as_str() {
        "commercial_disallowed" => inp.commercial && !first.commercial_allowed,
        "extra_seats" => inp.seats > first.included_seats && tier.id != first.id,
        "egress_overage" => egress_over > 0.0 && tier.overage_egress_per_gb_usd > 0.0,
        "usage_overage" => egress_over > 0.0 || mau_over > 0,
        "free_user_limit" => first.max_mau > 0 && inp.mau > first.max_mau,
        "users_tier_jump" => users_moved,
        "traffic_tier_jump" => traffic_moved,
        "paid_tier_jump" => fits && tier.id != first.id && tier.base_usd > first.base_usd,
        "soc2_required" => inp.need_soc2 && !first.soc2_included,
        "always_on_floor" => tier.base_usd > 0.0,
        "mau_overage" => mau_over > 0 && tier.mau_overage_usd > 0.0,
        "daily_email_cap" => svc.category == "email" && first.max_emails_per_day > 0 && peak_day > first.max_emails_per_day,
        _ => false,
    }).map(|c| TriggeredCliff {
        service_id: svc.id.clone(),
        severity: c.severity.clone(),
        headline: c.headline.clone(),
        detail: c.detail.clone(),
        official_url: svc.official_url.clone(),
    }).collect();
    if !fits {
        cliffs.insert(0, TriggeredCliff {
            service_id: svc.id.clone(),
            severity: "critical".into(),
            headline: format!("No tracked {} plan covers {}", svc.name, unmet_requirements(svc, inp)),
            detail: format!("The amount shown is the {} list price for reference only, not a plan that meets your requirements.", tier.name),
            official_url: svc.official_url.clone(),
        });
    }

    LayerEstimate {
        category: svc.category.clone(),
        service_id: svc.id.clone(),
        service_name: svc.name.clone(),
        selected_tier: tier.name.clone(),
        fits,
        monthly_usd: round2(total),
        formula: format!("{} => ${:.2}/mo", parts.join(" + "), round2(total)),
        caveat: tier.caveat.clone(),
        field_note: svc.field_note.clone(),
        last_verified: svc.last_verified.clone(),
        official_url: svc.official_url.clone(),
        cliffs,
    }
}

/// Prices a service inside a stack. A service sold only as part of another vendor's plans (Supabase
/// Auth) also needs one of those plans; it is added here unless the database layer already pays for it.
/// A service in the same workspace as the host (Render Postgres, Cloudflare Email Service) shares the fee the host pays.
pub fn estimate_layer(ds: &Dataset, svc: &Service, inp: &StackInput) -> LayerEstimate {
    if svc.shares_workspace_with_id.as_ref() == Some(&inp.hosting_id) {
        return estimate_in_host_workspace(ds, svc, inp);
    }
    let mut est = estimate_service(svc, inp);
    let host = svc.bundled_with_id.as_ref()
        .filter(|id| **id != inp.database_id)
        .and_then(|id| ds.services.iter().find(|s| s.id == *id));
    let Some(host) = host else { return est };
    // The host's own user quota and SOC2 rules pick the plan. The app's data stays elsewhere.
    let plan = estimate_service(host, &StackInput { db_gb: 0.0, db_memory_gb: 0.0, egress_gb: 0.0, ..inp.clone() });
    if plan.monthly_usd == 0.0 {
        return est;
    }
    let host_name = host.name.split(" (").next().unwrap_or(&host.name);
    let plan_name = format!("{} {} plan", host_name, plan.selected_tier);
    let total = round2(est.monthly_usd + plan.monthly_usd);
    let own_parts = est.formula.split(" => ").next().unwrap_or_default().to_string();
    est.formula = format!("{} ${:.2} + {} => ${:.2}/mo", plan_name, plan.monthly_usd, own_parts, total);
    est.cliffs.insert(0, TriggeredCliff {
        service_id: svc.id.clone(),
        severity: "warning".into(),
        headline: format!("{} needs the {} (${:.2}/mo)", svc.name, plan_name, plan.monthly_usd),
        detail: format!("{} is only sold as part of {}. If {} is also your database, you pay for the plan once.", svc.name, host_name, host_name),
        official_url: svc.official_url.clone(),
    });
    est.fits = est.fits && plan.fits;
    est.selected_tier = plan_name;
    est.monthly_usd = total;
    est
}

fn estimate_in_host_workspace(ds: &Dataset, svc: &Service, inp: &StackInput) -> LayerEstimate {
    // The host layer already counts the app's traffic, and queries stay on the private network.
    let mut est = estimate_service(svc, &StackInput { egress_gb: 0.0, ..inp.clone() });
    let Some(host) = ds.services.iter().find(|s| s.id == inp.hosting_id) else { return est };
    // A host on its free plan does not pay the fee yet.
    let fee = svc.tiers.iter().find(|t| t.name == est.selected_tier).map_or(0.0, |t| t.workspace_fee_usd).min(estimate_service(host, inp).monthly_usd);
    if fee == 0.0 {
        return est;
    }
    est.monthly_usd = round2(est.monthly_usd - fee);
    let own_parts = est.formula.split(" => ").next().unwrap_or_default().to_string();
    est.formula = format!("{} - ${:.2} already paid with {} hosting => ${:.2}/mo", own_parts, fee, host.name, est.monthly_usd);
    est
}

/// Switches models to vendor-announced prices that are in effect on `today` (YYYY-MM-DD, UTC).
pub fn apply_scheduled_prices(ds: &mut Dataset, today: &str) {
    for m in ds.models.iter_mut().chain(&mut ds.older_models) {
        if let Some(p) = m.scheduled_price.take_if(|p| p.effective_date.as_str() <= today) {
            m.input_per_1m_usd = p.input_per_1m_usd;
            m.output_per_1m_usd = p.output_per_1m_usd;
            m.cached_input_per_1m_usd = p.cached_input_per_1m_usd;
        }
        if let Some(w) = m.scheduled_cache_write.take_if(|w| w.effective_date.as_str() <= today) {
            m.cache_write_per_1m_usd = Some(w.cache_write_per_1m_usd);
            m.cache_write_ttl_minutes = Some(w.cache_write_ttl_minutes);
        }
    }
}

/// The tokens of an agent. Each call sends the first prompt again, with all that was written and read since.
pub fn estimate_agent(model: &LlmModel, u: AgentUse) -> AgentEstimate {
    let grows = u.result_tokens + u.output_tokens;
    let (least, tail, keeps_replies) = model.cache_rules.as_ref().map_or((0.0, 0.0, false), |r| (r.min_tokens as f64, r.tail_tokens as f64, r.keeps_replies));
    let (mut usd, mut input_tokens, mut cached_tokens, mut prompt, mut long_context) = (0.0, 0.0, 0.0, 0.0, false);
    for step in 0..u.steps {
        let before = prompt;
        prompt = u.start_tokens + step as f64 * grows;
        let is_long = model.long_context_threshold_tokens.is_some_and(|most| prompt > most as f64);
        let rate = |long: Option<f64>, usual: f64| if is_long { long.unwrap_or(usual) } else { usual };
        let in_rate = rate(model.long_context_input_per_1m_usd, model.input_per_1m_usd);
        let write_rate = model.cache_write_per_1m_usd.map_or(in_rate, |usual| rate(model.long_context_cache_write_per_1m_usd, usual));
        let held = if step == 0 {
            0.0
        } else if grows < tail {
            before - tail
        } else {
            before + if keeps_replies { u.output_tokens } else { 0.0 }
        };
        let cached = if u.cached && held > 0.0 && held >= least { held } else { 0.0 };
        let written = if u.cached && prompt >= least { (prompt - cached - tail).max(0.0) } else { 0.0 };
        usd += cached * rate(model.long_context_cached_input_per_1m_usd, model.cached_input_per_1m_usd)
            + written * write_rate
            + (prompt - cached - written) * in_rate
            + u.output_tokens * rate(model.long_context_output_per_1m_usd, model.output_per_1m_usd);
        input_tokens += prompt;
        cached_tokens += cached;
        long_context |= is_long;
    }
    let task = usd / 1e6;
    AgentEstimate { monthly_usd: round2(task * u.tasks), task_usd: (task * 1e6 + HALF_SLACK).round() / 1e6, input_tokens, cached_tokens, longest_prompt: prompt, long_context }
}

pub fn estimate_llm(model: &LlmModel, inp: &StackInput) -> LayerEstimate {
    let monthly_reqs = inp.ai_requests_per_day as f64 * 30.0;
    let is_long = model.long_context_threshold_tokens.map(|th| inp.avg_input_tokens > th).unwrap_or(false);
    let in_rate = if is_long { model.long_context_input_per_1m_usd.unwrap_or(model.input_per_1m_usd) } else { model.input_per_1m_usd };
    let out_rate = if is_long { model.long_context_output_per_1m_usd.unwrap_or(model.output_per_1m_usd) } else { model.output_per_1m_usd };
    let cached_rate = if is_long { model.long_context_cached_input_per_1m_usd.unwrap_or(model.cached_input_per_1m_usd) } else { model.cached_input_per_1m_usd };
    let cache_frac = (inp.cache_hit_pct / 100.0).clamp(0.0, 0.9);
    let in_m = (monthly_reqs * inp.avg_input_tokens as f64) / 1_000_000.0;
    let out_m = (monthly_reqs * inp.avg_output_tokens as f64) / 1_000_000.0;
    let cost = in_m * (1.0 - cache_frac) * in_rate + in_m * cache_frac * cached_rate + out_m * out_rate;
    let mut cliffs = Vec::new();
    if is_long {
        let most = model.long_context_threshold_tokens.unwrap_or(0);
        let crossed = if most % 1000 == 999 { format!("reaches {}", most + 1) } else { format!("exceeds {most}") };
        cliffs.push(TriggeredCliff {
            service_id: model.id.clone(),
            severity: "critical".into(),
            headline: format!("{} costs more for prompts this long", model.name),
            detail: format!("Avg input {} tokens; rates jumped to ${}/${} per 1M.", crossed, exact(in_rate), exact(out_rate)),
            official_url: model.official_url.clone(),
        });
    }
    LayerEstimate {
        category: "llm".into(),
        service_id: model.id.clone(),
        service_name: model.name.clone(),
        selected_tier: if is_long { "Long Context".into() } else { "Standard API".into() },
        fits: true,
        monthly_usd: round2(cost),
        formula: format!("{}M in ({}% cached @ ${}, uncached @ ${}) + {}M out @ ${} => ${:.2}/mo", exact(in_m), fixed(cache_frac * 100.0, 0), exact(cached_rate), exact(in_rate), exact(out_m), exact(out_rate), round2(cost)),
        caveat: "Modeled as 30 days x daily requests; retries not added.".into(),
        field_note: model.field_note.clone(),
        last_verified: model.last_verified.clone(),
        official_url: model.official_url.clone(),
        cliffs,
    }
}

/// The stack with the service of one category replaced.
fn with_service(inp: &StackInput, svc: &Service) -> StackInput {
    let mut moved = inp.clone();
    match svc.category.as_str() {
        "hosting" => moved.hosting_id = svc.id.clone(),
        "database" => moved.database_id = svc.id.clone(),
        "auth" => moved.auth_id = svc.id.clone(),
        _ => moved.email_id = svc.id.clone(),
    }
    moved
}

/// What the four service layers cost together. Some prices depend on another layer: Supabase Auth
/// comes with the Supabase plan, and Render Postgres shares a workspace fee with Render hosting.
fn services_usd(ds: &Dataset, inp: &StackInput) -> f64 {
    let ids = [&inp.hosting_id, &inp.database_id, &inp.auth_id, &inp.email_id];
    round2(ids.iter().filter_map(|id| ds.services.iter().find(|s| s.id == **id)).map(|s| estimate_layer(ds, s, inp).monthly_usd).sum())
}

/// A swap that saves less than this a month is not worth a migration.
const MIN_SWAP_SAVING_USD: f64 = 1.0;
/// Moving to another database engine means rewriting queries, so it has to save more.
const MIN_ENGINE_SWAP_SAVING_USD: f64 = 5.0;

fn same_engine(from: &Service, to: &Service) -> bool {
    from.database_engine == to.database_engine
}

fn min_saving(from: &Service, to: &Service) -> f64 {
    if same_engine(from, to) { MIN_SWAP_SAVING_USD } else { MIN_ENGINE_SWAP_SAVING_USD }
}

/// "1 connection", "2 connections".
fn count_of(n: impl std::fmt::Display, one: &str) -> String {
    let n = n.to_string();
    if n == "1" { format!("1 {one}") } else { format!("{n} {one}s") }
}

/// Whether `to` can take over from `from` in the stack `moved`, whatever it costs. Static-only hosts
/// cannot replace a server runtime. When a server size is asked for, a database that does not sell
/// one is not a like-for-like swap.
fn can_replace(ds: &Dataset, from: &Service, to: &Service, moved: &StackInput) -> bool {
    to.category == from.category && to.id != from.id && !to.static_only
        && (to.category != "database" || moved.db_memory_gb <= 0.0 || sold_by_memory(to))
        && estimate_layer(ds, to, moved).fits
}

/// The replacement that saves the most and meets the requirements. A database on the same engine
/// comes first, because moving to another one means rewriting queries.
fn cheaper_service<'a>(ds: &'a Dataset, svc: &Service, inp: &StackInput) -> Option<(&'a Service, f64)> {
    let current_usd = services_usd(ds, inp);
    let saving = |s: &Service| {
        let moved = with_service(inp, s);
        let saved = round2(current_usd - services_usd(ds, &moved));
        (saved >= min_saving(svc, s) && can_replace(ds, svc, s, &moved)).then_some(saved)
    };
    let mut best: Option<(&Service, f64)> = None;
    for s in ds.services.iter().filter(|s| s.category == svc.category) {
        if let Some(saved) = saving(s) {
            if best.is_none_or(|b| (same_engine(svc, s), saved) > (same_engine(svc, b.0), b.1)) {
                best = Some((s, saved));
            }
        }
    }
    best
}

/// Services of the stack whose prices depend on each other: a host and its database in one workspace,
/// and an auth service sold inside a database plan with whichever database is used.
fn linked_services<'a>(ds: &'a Dataset, inp: &StackInput) -> Vec<&'a Service> {
    let find = |id: &str| ds.services.iter().find(|s| s.id == id);
    let (Some(host), Some(db), Some(auth)) = (find(&inp.hosting_id), find(&inp.database_id), find(&inp.auth_id)) else {
        return Vec::new();
    };
    let with_host = db.shares_workspace_with_id.as_deref() == Some(host.id.as_str());
    let with_auth = auth.bundled_with_id.is_some();
    [(host, with_host), (db, with_host || with_auth), (auth, with_auth)].into_iter().filter(|x| x.1).map(|x| x.0).collect()
}

/// The swaps to suggest for linked services, with what each saves. Tries every combination, because one
/// by one can miss the cheapest result. Each extra move has to beat the best result with fewer.
/// The flag says that the savings depend on each other: the first entry then carries all of it.
fn group_swaps<'a>(ds: &'a Dataset, group: &[&'a Service], inp: &StackInput) -> (Vec<(&'a Service, &'a Service, f64)>, bool) {
    let current_usd = services_usd(ds, inp);
    let apply = |to: &[&Service]| to.iter().fold(inp.clone(), |stack, s| with_service(&stack, s));
    let saved_by = |to: &[&Service]| round2(current_usd - services_usd(ds, &apply(to)));
    let mut combos: Vec<Vec<&Service>> = vec![Vec::new()];
    for from in group {
        combos = combos.iter().flat_map(|c| ds.services.iter().filter(|s| s.category == from.category).map(|s| [c.as_slice(), &[s]].concat())).collect();
    }
    // The best option by number of moves: replacements, saving, and whether the database engine stays.
    let mut best: Vec<Option<(Vec<&Service>, f64, bool)>> = vec![None; group.len()];
    for to in combos {
        let moves: Vec<_> = group.iter().zip(&to).filter(|(from, to)| from.id != to.id).collect();
        if moves.is_empty() {
            continue;
        }
        let saved = saved_by(&to);
        let least = moves.iter().map(|(from, to)| min_saving(from, to)).fold(0.0, f64::max);
        if saved < least || !moves.iter().all(|(from, s)| can_replace(ds, from, s, &apply(&to))) {
            continue;
        }
        let keeps = moves.iter().all(|(from, to)| same_engine(from, to));
        let slot = &mut best[moves.len() - 1];
        if slot.as_ref().is_none_or(|x| (keeps, saved) > (x.2, x.1)) {
            *slot = Some((to, saved, keeps));
        }
    }
    let pick = best.into_iter().flatten().reduce(|fewer, more| {
        let wins = if fewer.2 == more.2 { more.1 >= round2(fewer.1 + MIN_SWAP_SAVING_USD) } else { more.2 };
        if wins { more } else { fewer }
    });
    let Some((mut to, ..)) = pick else {
        return (Vec::new(), false);
    };
    // What did not move may still have a swap of its own, such as to another database engine.
    for i in 0..group.len() {
        if to[i].id == group[i].id {
            to[i] = cheaper_service(ds, group[i], &apply(&to)).map_or(to[i], |x| x.0);
        }
    }
    let moves: Vec<(&Service, &Service)> = group.iter().copied().zip(to.iter().copied()).filter(|(from, to)| from.id != to.id).collect();
    let alone: Vec<f64> = moves.iter().map(|(_, to)| saved_by(&[to])).collect();
    let total = saved_by(&to);
    let joint = moves.len() > 1 && (alone.iter().sum::<f64>() - total).abs() > 0.01;
    let mut left = total;
    let swaps = moves.iter().enumerate().map(|(i, (from, to))| {
        let saved = if i + 1 == moves.len() || (joint && i == 0) { left } else if joint { 0.0 } else { alone[i] };
        left = round2(left - saved);
        (*from, *to, saved)
    }).collect();
    (swaps, joint)
}

pub fn simulate_stack(ds: &Dataset, inp: &StackInput, credit_offset_usd: f64, expiry_months: u32) -> Result<SimulationOutput, String> {
    let find_svc = |id: &str| ds.services.iter().find(|s| s.id == id).ok_or_else(|| format!("unknown service: {}", id));
    let mut layers = vec![
        estimate_layer(ds, find_svc(&inp.hosting_id)?, inp),
        estimate_layer(ds, find_svc(&inp.database_id)?, inp),
        estimate_layer(ds, find_svc(&inp.auth_id)?, inp),
        estimate_layer(ds, find_svc(&inp.email_id)?, inp),
    ];
    if inp.llm_model_id != "none" && inp.ai_requests_per_day > 0 {
        let m = ds.models.iter().find(|x| x.id == inp.llm_model_id).ok_or_else(|| format!("unknown model: {}", inp.llm_model_id))?;
        layers.push(estimate_llm(m, inp));
    }
    let total = round2(layers.iter().map(|l| l.monthly_usd).sum());
    let cliffs: Vec<TriggeredCliff> = layers.iter().flat_map(|l| l.cliffs.clone()).collect();
    let base_mau = inp.mau.max(1) as f64;
    let scaling_curve = [500_u64, 2_500, 10_000, 50_000, 100_000].into_iter().map(|mau| {
        let r = mau as f64 / base_mau;
        let scaled = StackInput {
            mau,
            db_gb: round2((inp.db_gb * r).max(0.2)),
            egress_gb: round2((inp.egress_gb * r).max(1.0)),
            emails_per_month: ((inp.emails_per_month as f64 * r).round() as u64).max(100),
            ai_requests_per_day: (inp.ai_requests_per_day as f64 * r).round() as u64,
            ..inp.clone()
        };
        let mut s_total = 0.0;
        for id in [&inp.hosting_id, &inp.database_id, &inp.auth_id, &inp.email_id] {
            if let Ok(s) = find_svc(id) { s_total += estimate_layer(ds, s, &scaled).monthly_usd; }
        }
        if inp.llm_model_id != "none" && scaled.ai_requests_per_day > 0 {
            if let Some(m) = ds.models.iter().find(|x| x.id == inp.llm_model_id) { s_total += estimate_llm(m, &scaled).monthly_usd; }
        }
        ScalingPoint { mau, monthly_usd: round2(s_total) }
    }).collect();

    let mut alt_total = total;
    let mut swaps = Vec::new();
    // Each swap is priced on the stack the earlier ones leave, so together they reach `alt_total`.
    let mut swapped = inp.clone();
    let mut grouped: Vec<String> = Vec::new();
    for l in &layers {
        if l.category == "llm" {
            if let Some(m) = ds.models.iter().find(|x| x.id == l.service_id) {
                if let Some(alt_id) = &m.cheaper_alternative_id {
                    if let Some(alt_m) = ds.models.iter().find(|x| x.id == *alt_id) {
                        let alt_est = estimate_llm(alt_m, inp);
                        let save = round2(l.monthly_usd - alt_est.monthly_usd);
                        if save >= MIN_SWAP_SAVING_USD {
                            alt_total = round2(alt_total - save);
                            swaps.push(SwapPair { category: "llm".into(), from_id: l.service_id.clone(), to_id: alt_m.id.clone(), savings_usd: save, joint: false });
                        }
                    }
                }
            }
            continue;
        }
        // Without a qualifying plan the price is a reference, not a baseline for savings.
        if !l.fits || grouped.contains(&l.service_id) {
            continue;
        }
        if grouped.is_empty() {
            let fits = |s: &&Service| layers.iter().any(|x| x.service_id == s.id && x.fits);
            let group: Vec<&Service> = linked_services(ds, &swapped).into_iter().filter(fits).collect();
            if group.len() > 1 && group[0].id == l.service_id {
                let (found, joint) = group_swaps(ds, &group, &swapped);
                for (from, to, save) in found {
                    alt_total = round2(alt_total - save);
                    swapped = with_service(&swapped, to);
                    swaps.push(SwapPair { category: from.category.clone(), from_id: from.id.clone(), to_id: to.id.clone(), savings_usd: save, joint });
                }
                grouped = group.iter().map(|s| s.id.clone()).collect();
                continue;
            }
        }
        if let Ok(svc) = find_svc(&l.service_id) {
            if let Some((alt, save)) = cheaper_service(ds, svc, &swapped) {
                alt_total = round2(alt_total - save);
                swapped = with_service(&swapped, alt);
                swaps.push(SwapPair { category: l.category.clone(), from_id: l.service_id.clone(), to_id: alt.id.clone(), savings_usd: save, joint: false });
            }
        }
    }
    let mut rem = credit_offset_usd.max(0.0);
    let expiry_cliff_24m = (1..=24).map(|month| {
        let offset = if month <= expiry_months && rem > 0.0 {
            let take = rem.min(total);
            rem = round2(rem - take);
            round2(take)
        } else { 0.0 };
        ExpiryPoint { month, billed_usd: round2(total - offset), offset_usd: offset }
    }).collect();

    Ok(SimulationOutput {
        layers,
        total_monthly_usd: total,
        total_annual_usd: round2(total * 12.0),
        cliffs,
        scaling_curve,
        cheaper_alternative: AlternativeSummary {
            alt_monthly_usd: round2(alt_total),
            monthly_savings_usd: round2(total - alt_total),
            annual_savings_usd: round2((total - alt_total) * 12.0),
            swaps,
        },
        expiry_cliff_24m,
    })
}

fn price_sso_plan(p: &SsoPlan, customers: u32, users: u64) -> Option<SsoEstimate> {
    if (p.max_users > 0 && users > p.max_users) || (p.max_connections > 0 && customers > p.max_connections) {
        return None;
    }
    let mut total = p.base_usd;
    let mut parts = vec![format!("{} ${:.2}", p.name, p.base_usd)];
    let mut priced = p.included_connections;
    for step in &p.connection_steps {
        let count = customers.min(step.up_to).saturating_sub(priced);
        if count > 0 {
            total += f64::from(count) * step.usd;
            parts.push(format!("{} x ${:.2}", count_of(count, "connection"), step.usd));
        }
        priced = priced.max(step.up_to);
    }
    let users_over = users.saturating_sub(p.included_users);
    if users_over > 0 && p.user_usd > 0.0 {
        total += users_over as f64 * p.user_usd;
        parts.push(format!("{} x ${:.3}", count_of(users_over, "user"), p.user_usd));
    }
    Some(SsoEstimate { plan: p.name.clone(), monthly_usd: round2(total), formula: parts.join(" + ") })
}

/// The cheapest published plan for this many business customers, each with its own identity
/// provider and this many users. `None` when the vendor publishes no price for it.
pub fn estimate_sso(svc: &Service, customers: u32, users_per_customer: u64) -> Option<SsoEstimate> {
    let users = u64::from(customers) * users_per_customer;
    let mut best: Option<SsoEstimate> = None;
    for e in svc.sso.iter().flat_map(|x| &x.plans).filter_map(|p| price_sso_plan(p, customers, users)) {
        if best.as_ref().is_none_or(|b| e.monthly_usd < b.monthly_usd) {
            best = Some(e);
        }
    }
    best
}

/// An average month of 730 hours, as the vendors count it.
const DAYS_PER_MONTH: f64 = 730.0 / 24.0;

/// The part of the projects a plan takes. `rest` is true for the paid plan next to a free one:
/// it carries the traffic of all of them.
#[derive(Clone, Copy)]
struct ProjectShare {
    count: u32,
    total: u32,
    traffic: bool,
}

fn project_input(u: ProjectUse, mau: u64, db_gb: f64, egress_gb: f64) -> StackInput {
    StackInput {
        hosting_id: String::new(),
        database_id: String::new(),
        auth_id: String::new(),
        email_id: String::new(),
        llm_model_id: String::new(),
        mau,
        seats: 1,
        db_gb,
        db_memory_gb: 0.0,
        requests_per_user: REQUESTS_PER_USER,
        egress_gb,
        emails_per_month: 0,
        ai_requests_per_day: 0,
        avg_input_tokens: 0,
        avg_output_tokens: 0,
        cache_hit_pct: 0.0,
        commercial: u.commercial,
        need_soc2: false,
    }
}

/// Traffic above what is included. None where an included amount without a rate is a limit;
/// a plan that names neither does not meter traffic.
fn project_traffic(tier: &Tier, included: f64, egress_gb: f64) -> Option<(f64, f64)> {
    let over = (egress_gb - included).max(0.0);
    if over > 0.0 && tier.included_egress_gb > 0.0 && tier.overage_egress_per_gb_usd == 0.0 {
        return None;
    }
    Some((over, over * tier.overage_egress_per_gb_usd))
}

fn traffic_part(tier: &Tier, over: f64, traffic: f64) -> String {
    format!("{} GB egress x ${} = ${}", fixed(over, 1), exact(tier.overage_egress_per_gb_usd), fixed(traffic, 2))
}

/// One plan for its share of the projects. None when they do not fit.
fn price_project_plan(svc: &Service, tier: &Tier, p: &ProjectPlan, u: ProjectUse, share: ProjectShare) -> Option<(f64, Vec<String>)> {
    let n = f64::from(share.count);
    let hours = u.awake_hours * DAYS_PER_MONTH;
    // The traffic a visitor causes leaves the host. The app reads its database within the same cloud.
    let egress_gb = if share.traffic && svc.category == "hosting" { f64::from(share.total) * u.egress_gb } else { 0.0 };
    // A paid plan counts the free projects next to it: they are in the same account.
    let held = if share.traffic { share.total } else { share.count };
    let full = p.max_projects > 0 && held > p.max_projects;
    let sleeps = p.always_sleeps && u.awake_hours >= 24.0;
    let awake = (p.hours_each > 0.0 && hours > p.hours_each) || (p.hours_total > 0.0 && n * hours > p.hours_total);
    if full || sleeps || awake || (p.max_total_db_gb > 0.0 && n * u.db_gb > p.max_total_db_gb) {
        return None;
    }
    let pooled = p.billing == ProjectBilling::Pooled;
    // A plan that limits awake hours already limits what the users can do.
    let mau = if pooled { u.mau * u64::from(share.count) } else if p.hours_each > 0.0 { 0 } else { u.mau };
    let inp = project_input(u, mau, if pooled { n * u.db_gb } else { u.db_gb }, if pooled { egress_gb } else { 0.0 });
    if !tier_fits(tier, &inp, &svc.category, 0, sold_by_memory(svc)) {
        return None;
    }
    if pooled {
        let cost = price_tier(tier, &inp, &svc.category, svc.bills_requests);
        return Some((cost.total, cost.parts));
    }
    if p.billing == ProjectBilling::Hourly {
        let mut used = vec![format!("{} x {} awake hours x ${}", share.count, fixed(hours, 0), fixed(p.hour_usd, 4))];
        if p.storage_per_gb_usd > 0.0 {
            used.push(format!("{} GB x ${}", fixed(n * u.db_gb, 1), fixed(p.storage_per_gb_usd, 2)));
        }
        if egress_gb > 0.0 && p.egress_per_gb_usd > 0.0 {
            used.push(format!("{} GB egress x ${}", fixed(egress_gb, 1), exact(p.egress_per_gb_usd)));
        }
        let usage = n * (hours * p.hour_usd + u.db_gb * p.storage_per_gb_usd) + egress_gb * p.egress_per_gb_usd;
        if p.credit_is_cap && usage > p.credit_usd + 1e-9 {
            return None;
        }
        let extra = (usage - p.credit_usd).max(0.0);
        let parts = if p.credit_usd > 0.0 {
            vec![format!("{} ${:.2} + ${} above the ${:.2} usage credit ({} = ${})", tier.name, p.fee_usd, fixed(extra, 2), p.credit_usd, used.join(" + "), fixed(usage, 2))]
        } else {
            used
        };
        return Some((p.fee_usd + extra, parts));
    }
    let included = tier.included_egress_gb * if p.egress_shared { 1.0 } else { f64::from(share.total) };
    let (over, traffic) = project_traffic(tier, included, egress_gb)?;
    let each = price_tier(tier, &inp, &svc.category, svc.bills_requests).total - p.fee_usd;
    let mut parts = Vec::new();
    if p.fee_usd > 0.0 {
        parts.push(format!("{} ${} once", tier.name, fixed(p.fee_usd, 2)));
    }
    if each > 0.0 {
        parts.push(format!("{} x ${}", count_of(share.count, "project"), fixed(each, 2)));
    }
    if traffic > 0.0 {
        parts.push(traffic_part(tier, over, traffic));
    }
    Some((p.fee_usd + n * each + traffic, parts))
}

/// The cheapest servers that hold all projects. They can have different sizes.
fn price_project_servers(svc: &Service, sizes: &[(&ProjectPlan, &Tier)], u: ProjectUse) -> Option<ProjectEstimate> {
    let fitting: Vec<(usize, f64)> = sizes
        .iter()
        .enumerate()
        .filter_map(|(i, (p, tier))| {
            let inp = project_input(u, u.mau * u64::from(u.projects.min(p.max_projects)), u.db_gb, 0.0);
            tier_fits(tier, &inp, &svc.category, 0, sold_by_memory(svc)).then(|| (i, price_tier(tier, &inp, &svc.category, svc.bills_requests).total))
        })
        .collect();
    // The cheapest way to hold 1, 2, 3 and more projects, each built on the smaller ones.
    let mut best: Vec<(f64, Vec<u32>)> = vec![(0.0, vec![0; sizes.len()])];
    for held in 1..=u.projects {
        let mut low: Option<(f64, Vec<u32>)> = None;
        for &(i, usd) in &fitting {
            let (before, servers) = &best[held.saturating_sub(sizes[i].0.max_projects) as usize];
            if low.as_ref().is_none_or(|(cost, _)| before + usd < *cost) {
                let mut servers = servers.clone();
                servers[i] += 1;
                low = Some((before + usd, servers));
            }
        }
        best.push(low?);
    }
    let (cost, servers) = best.pop()?;
    let used: Vec<usize> = (0..sizes.len()).rev().filter(|&i| servers[i] > 0).collect();
    let included = used.iter().map(|&i| f64::from(servers[i]) * sizes[i].1.included_egress_gb).sum();
    let (over, traffic) = project_traffic(sizes[used[0]].1, included, f64::from(u.projects) * u.egress_gb)?;
    let price = |i: usize| fitting.iter().find(|(j, _)| *j == i).map_or(0.0, |(_, usd)| *usd);
    let count: u32 = servers.iter().sum();
    let mut parts: Vec<String> = used
        .iter()
        .map(|&i| match (count, servers[i]) {
            (1, _) => format!("${}", fixed(price(i), 2)),
            (_, 1) => format!("{} ${}", sizes[i].1.name, fixed(price(i), 2)),
            (_, n) => format!("{} {} x ${}", sizes[i].1.name, n, fixed(price(i), 2)),
        })
        .collect();
    if traffic > 0.0 {
        parts.push(traffic_part(sizes[used[0]].1, over, traffic));
    }
    Some(ProjectEstimate {
        tier_ids: used.iter().map(|&i| sizes[i].1.id.clone()).collect(),
        plan: if count == 1 { sizes[used[0]].1.name.clone() } else { count_of(count, "server") },
        monthly_usd: round2(cost + traffic),
        formula: parts.join(" + "),
    })
}

/// The cheapest way to run several projects of the same size for one month. None when no plan takes them.
pub fn estimate_projects(svc: &Service, rule: &ProjectRule, u: ProjectUse) -> Option<ProjectEstimate> {
    let plans: Vec<(&ProjectPlan, &Tier)> = rule.plans.iter().filter_map(|p| svc.tiers.iter().find(|t| t.id == p.tier_id).map(|t| (p, t))).collect();
    if rule.plans.iter().all(|p| p.billing == ProjectBilling::Server) {
        return price_project_servers(svc, &plans, u);
    }
    let mut best: Option<ProjectEstimate> = None;
    let mut offer = |tiers: &[&Tier], usd: f64, parts: Vec<String>| {
        let monthly_usd = round2(usd);
        if best.as_ref().is_none_or(|b| monthly_usd < b.monthly_usd) {
            best = Some(ProjectEstimate {
                tier_ids: tiers.iter().map(|t| t.id.clone()).collect(),
                plan: tiers.iter().map(|t| t.name.as_str()).collect::<Vec<_>>().join(" and "),
                monthly_usd,
                formula: parts.join(" + "),
            });
        }
    };
    for (p, tier) in &plans {
        if let Some((usd, parts)) = price_project_plan(svc, tier, p, u, ProjectShare { count: u.projects, total: u.projects, traffic: true }) {
            offer(&[*tier], usd, parts);
        }
    }
    // As many projects as fit on the small plan, the others on a paid one. The ones that earn money are among the paid ones.
    let hobby = ProjectUse { commercial: false, ..u };
    for (small, small_tier) in plans.iter().filter(|(p, _)| p.beside_paid) {
        let first = (1..u.projects).rev().find_map(|count| {
            price_project_plan(svc, small_tier, small, hobby, ProjectShare { count, total: u.projects, traffic: false }).map(|(usd, parts)| (count, usd, parts))
        });
        let Some((count, small_usd, small_parts)) = first else { continue };
        for (p, tier) in plans.iter().filter(|(p, _)| !p.beside_paid) {
            if let Some((usd, parts)) = price_project_plan(svc, tier, p, u, ProjectShare { count: u.projects - count, total: u.projects, traffic: true }) {
                let start = if small_usd > 0.0 { small_parts.clone() } else { vec![format!("{} free", count_of(count, "project"))] };
                offer(&[*small_tier, *tier], small_usd + usd, [start, parts].concat());
            }
        }
    }
    best
}

/// What one Copilot task costs before rounding. With a warm cache, new input is billed as a cache write
/// where GitHub lists that rate: the next call reads it back.
pub fn copilot_task_usd(m: &CopilotModel, u: CopilotUse) -> f64 {
    let long = m.long_context_threshold_tokens.is_some_and(|t| u.input_tokens > t);
    let at = |standard: f64, above: Option<f64>| if long { above.unwrap_or(standard) } else { standard };
    let input = at(m.input_per_1m_usd, m.long_context_input_per_1m_usd);
    let write = if long { m.long_context_cache_write_per_1m_usd.or(m.cache_write_per_1m_usd) } else { m.cache_write_per_1m_usd };
    let fresh = if u.cached_pct > 0.0 { write.unwrap_or(input) } else { input };
    let cached = u.cached_pct / 100.0;
    let per_call = u.input_tokens as f64 * ((1.0 - cached) * fresh + cached * at(m.cached_input_per_1m_usd, m.long_context_cached_input_per_1m_usd))
        + u.output_tokens as f64 * at(m.output_per_1m_usd, m.long_context_output_per_1m_usd);
    f64::from(u.calls) * per_call / 1_000_000.0
}

/// One person's month on a Copilot plan: the plan, and every credit above the included ones.
/// `None` when the plan does not offer the model.
pub fn estimate_copilot(rules: &CopilotRules, m: &CopilotModel, plan: &CopilotPlan, u: CopilotUse) -> Option<CopilotEstimate> {
    if !m.plans.contains(&plan.id) {
        return None;
    }
    let reviews: f64 = rules.reviews.iter().zip([u.lite, u.balanced, u.max]).map(|(r, n)| f64::from(n) * r.average_usd).sum();
    let credits_used = round2((f64::from(u.tasks) * copilot_task_usd(m, u) + reviews) / rules.credit_usd);
    let credits_extra = round2((credits_used - plan.credits).max(0.0));
    Some(CopilotEstimate { credits_used, credits_extra, monthly_usd: round2(plan.price_usd + credits_extra * rules.credit_usd) })
}

/// The cheapest plan for one month of sales, with at most one payout a month to a US bank account.
pub fn estimate_payments(svc: &PaymentService, u: PaymentUse) -> PaymentEstimate {
    let volume = f64::from(u.sales) * u.price_usd;
    let off = if u.from_lemon_squeezy { svc.moving_offer.as_ref().map_or(0.0, |o| o.pct_off) } else { 0.0 };
    let abroad = round2(volume * u.international_pct / 100.0 * svc.international_pct / 100.0);
    let subscriptions = round2(volume * u.subscription_pct / 100.0 * svc.subscription_pct / 100.0);
    let mut best: Option<PaymentEstimate> = None;
    for p in &svc.plans {
        let pct = round2(p.pct - off);
        let rate = round2(volume * pct / 100.0);
        let fees = round2(rate + abroad + subscriptions + f64::from(u.sales) * p.fixed_usd + p.monthly_usd);
        let sent = volume - fees;
        // A balance under the minimum waits, so one payout then covers several months.
        let months = if sent > 0.0 { (svc.payout.min_balance_usd / sent).ceil().max(1.0) } else { 1.0 };
        let balance = sent * months;
        let small = if balance < svc.payout.small_below_usd { svc.payout.small_usd } else { 0.0 };
        let one = (svc.payout.fixed_usd + balance * svc.payout.pct / 100.0).max(svc.payout.min_usd) + small;
        let payout = if sent > 0.0 { round2(one / months) } else { 0.0 };
        let payout_label = match months {
            m if m > 12.0 => "payout less than once a year".to_string(),
            m if m > 1.0 => format!("payout every {} months", m),
            _ => "payout".to_string(),
        };
        let mut parts = vec![format!("{}% ${:.2}", pct, rate), format!("{} x ${:.2}", u.sales, p.fixed_usd)];
        for (usd, what) in [(abroad, "foreign cards"), (subscriptions, "subscriptions"), (p.monthly_usd, "plan"), (payout, payout_label.as_str())] {
            // A wait is worth knowing even when the payout is free.
            if usd > 0.0 || what.starts_with("payout ") {
                parts.push(format!("{} ${:.2}", what, usd));
            }
        }
        let monthly_usd = round2(fees + payout);
        if best.as_ref().is_none_or(|b| monthly_usd < b.monthly_usd) {
            best = Some(PaymentEstimate { plan: p.name.clone(), fees_usd: fees, payout_usd: payout, monthly_usd, formula: parts.join(" + ") });
        }
    }
    best.expect("a payment service has a plan")
}

/// Each step is where it ends (0 for no end) and the price of a unit in it.
fn stepped(units: f64, steps: impl Iterator<Item = (u64, f64)>) -> f64 {
    let mut total = 0.0;
    let mut priced = 0.0;
    for (up_to, usd) in steps {
        let end = if up_to == 0 { units } else { units.min(up_to as f64) };
        if end > priced {
            total += (end - priced) * usd;
            priced = end;
        }
    }
    total
}

fn stepped_usd(gb: f64, steps: &[StorageStep]) -> f64 {
    stepped(gb, steps.iter().map(|s| (s.up_to_gb, s.usd_per_gb)))
}

/// A month of GitHub Actions in private repositories. None when the plan has no larger runners and a job needs one.
/// Every job is rounded up to a whole minute, as GitHub does it. Artifacts are the steady amount: a month of uploads
/// times the days they are kept, divided by 30.
pub fn estimate_actions(rules: &ActionsRules, plan: &ActionsPlan, u: &ActionsUse) -> Option<ActionsEstimate> {
    let mut billed_minutes = 0_u64;
    let mut compute = 0.0;
    for job in u.jobs.iter().filter(|j| j.per_run > 0) {
        let runner = rules.runners.iter().find(|r| r.id == job.runner)?;
        if runner.larger && !plan.larger_runners {
            return None;
        }
        let minutes = u64::from(u.runs) * u64::from(job.per_run) * u64::from(job.seconds.div_ceil(60));
        billed_minutes += minutes;
        compute += minutes as f64 * runner.usd_per_minute;
    }
    let storage_mb = (f64::from(u.runs) * u.artifact_mb * f64::from(u.kept_days) / 30.0).round();
    let compute_usd = round2(compute);
    let compute_extra_usd = round2((compute_usd - plan.included_usd).max(0.0));
    let storage_extra_usd = round2((storage_mb - f64::from(plan.storage_mb)).max(0.0) / 1024.0 * rules.storage_usd_per_gb_month);
    Some(ActionsEstimate { billed_minutes, compute_usd, compute_extra_usd, storage_mb, storage_extra_usd, monthly_usd: round2(compute_extra_usd + storage_extra_usd) })
}

/// Dollars for a month of text read aloud. `None` when the model does not do what is asked for.
pub fn estimate_speech(m: &SpeechModel, u: SpeechUse) -> Option<f64> {
    if (u.openai_request && !m.openai_request) || (u.other_language && m.english_only != Some(false)) {
        return None;
    }
    let text = stepped(u.characters, m.million_character_steps.iter().map(|s| (s.up_to, s.usd))) / 1e6;
    let usage = text + u.characters / u.characters_per_minute * m.usd_per_audio_minute;
    Some(round2(usage + if usage > 0.0 { m.plan_usd } else { 0.0 }))
}

/// Dollars for a month of pictures. `None` when the model does not make that size. Free pictures are spread evenly over 30 days.
pub fn estimate_images(m: &ImageModel, u: ImageUse) -> Option<f64> {
    let price = match u.size_k {
        1 => m.usd_1k,
        2 => m.usd_2k,
        4 => m.usd_4k,
        _ => None,
    }?;
    let paid = (u.images - (m.free_usd_per_day / price).floor() * 30.0).max(0.0);
    let discount = if u.batch { m.batch_discount_pct.unwrap_or(0.0) } else { 0.0 };
    Some(round2(paid * price * (1.0 - discount / 100.0) + if paid > 0.0 { m.plan_usd } else { 0.0 }))
}

/// Dollars for turning a collection into vectors, and for each month after that. The first load happens on one day, so one
/// day of free tokens counts for it. The free tokens of a month are spread evenly over 30 days.
pub fn estimate_embeddings(m: &EmbeddingModel, u: EmbeddingUse) -> EmbeddingEstimate {
    let bill = |tokens: f64, free_days: f64, discount: f64| {
        let paid = (tokens / 1e6 - m.free_usd_per_day * free_days / m.usd_per_1m_tokens).max(0.0);
        round2(paid * m.usd_per_1m_tokens * (1.0 - discount / 100.0) + if paid > 0.0 { m.plan_usd } else { 0.0 })
    };
    let now = bill(u.tokens_once - m.free_tokens_once, 1.0, 0.0);
    let once_usd = match m.batch_discount_pct {
        Some(discount) if u.batch => now.min(bill(u.tokens_once, 1.0, discount)),
        _ => now,
    };
    EmbeddingEstimate { once_usd, monthly_usd: bill(u.tokens_per_month, 30.0, 0.0) }
}

/// Dollars for a month of 30 days on one host. Repeated input costs the full price where the host names no lower one.
pub fn estimate_hosted(p: &HostedPrice, u: HostedUse) -> f64 {
    let input = u.requests_per_day * 30.0 * u.input_tokens / 1e6;
    let output = u.requests_per_day * 30.0 * u.output_tokens / 1e6;
    let repeated = input * u.cache_pct / 100.0;
    let (new_usd, repeated_usd, output_usd) = match &p.long {
        Some(l) if u.input_tokens > l.above_tokens as f64 => (l.input_per_1m_usd, l.cached_input_per_1m_usd, l.output_per_1m_usd),
        _ => (p.input_per_1m_usd, p.cached_input_per_1m_usd, p.output_per_1m_usd),
    };
    round2((input - repeated) * new_usd + repeated * repeated_usd.unwrap_or(new_usd) + output * output_usd)
}

/// Results that each search returns.
const RESULTS_PER_SEARCH: f64 = 10.0;

/// The cheapest plan for a collection of vectors and one month of searches. `None` when no plan takes them.
pub fn estimate_vectors(store: &VectorStore, u: VectorUse) -> Option<VectorEstimate> {
    let dimensions = f64::from(u.dimensions);
    let gb = if store.binary_gb { 1_073_741_824.0 } else { 1e9 };
    let bytes = dimensions * 4.0 + u.text_bytes;
    let size = u.vectors * bytes / gb;
    let steps = store.scan.steps.iter().map(|s| (s.up_to, s.share));
    let searched = if store.scan.without_text { dimensions * 4.0 } else { bytes };
    let seen = if store.scan.steps_in_vectors { stepped(u.vectors, steps) * searched / gb } else { stepped((u.vectors * searched / gb).max(store.scan.minimum_gb), steps) };
    let amount = |unit: VectorUnit| match unit {
        VectorUnit::StoredGb => ("storage", size),
        VectorUnit::TextGb => ("text", u.vectors * u.text_bytes / gb),
        VectorUnit::StoredNumbers => ("storage", u.vectors * dimensions / 1e6),
        VectorUnit::SearchedNumbers => ("searches", if u.searches > 0.0 { (u.vectors + u.searches) * dimensions / 1e6 } else { 0.0 }),
        VectorUnit::ScannedGb => ("searches", u.searches * seen),
        VectorUnit::Searches => ("searches", u.searches),
        VectorUnit::Requests => ("requests", u.searches + u.new_vectors),
        VectorUnit::WrittenGb => ("new vectors", u.new_vectors * bytes / gb),
        VectorUnit::ReturnedGb => ("results", u.searches * RESULTS_PER_SEARCH * u.text_bytes / gb),
    };
    let mut best: Option<VectorEstimate> = None;
    for p in &store.plans {
        if p.max_dimensions.is_some_and(|most| u.dimensions > most) || p.max_vectors.is_some_and(|most| u.vectors > most as f64) {
            continue;
        }
        if p.meters.iter().any(|m| m.limit.is_some_and(|most| amount(m.unit).1 > most)) {
            continue;
        }
        let mut parts = vec![("plan".to_string(), p.base_usd)];
        let mut plan = p.name.clone();
        if !p.servers.is_empty() {
            let holds = |s: &VectorServer| s.holds.iter().find(|h| h.dimensions >= u.dimensions).is_some_and(|h| u.vectors <= h.vectors as f64);
            let Some(server) = p.servers.iter().find(|s| holds(s)) else { continue };
            parts.push((format!("{} server", server.name), server.extra_usd));
            plan = format!("{}, {} server", plan, server.name);
        }
        let mut used: Vec<(&str, f64)> = Vec::new();
        for m in &p.meters {
            let (what, units) = amount(m.unit);
            let usd = stepped(units, m.steps.iter().map(|s| (s.up_to, s.usd)));
            match used.iter_mut().find(|(name, _)| *name == what) {
                Some(part) => part.1 += usd,
                None => used.push((what, usd)),
            }
        }
        if p.minimum_usd > used.iter().map(|(_, usd)| round2(*usd)).sum() {
            parts.push(("minimum".to_string(), p.minimum_usd));
        } else {
            parts.extend(used.iter().map(|(what, usd)| (what.to_string(), round2(*usd))));
        }
        let monthly_usd = round2(parts.iter().map(|(_, usd)| usd).sum());
        if best.as_ref().is_none_or(|b| monthly_usd < b.monthly_usd) {
            let formula = parts.iter().filter(|(_, usd)| *usd > 0.0).map(|(name, usd)| format!("{} ${}", name, fixed(*usd, 2))).collect::<Vec<_>>().join(" + ");
            best = Some(VectorEstimate { plan, monthly_usd, formula });
        }
    }
    best
}

/// The cheapest server for this need, traffic included. What is sold out counts only when nothing else fits.
/// `None` when the vendor has no such server there, or sells no traffic above its limit.
pub fn estimate_server(l: &ServerList, n: &ServerNeed) -> Option<ServerEstimate> {
    let unit = match l.traffic_unit.as_str() {
        "TB" => 1000.0,
        "GiB" => 1.073741824,
        _ => 1.0,
    };
    let (out, inbound) = (n.out_gb / unit, if l.inbound_counts { n.in_gb / unit } else { 0.0 });
    let mut best: Option<ServerEstimate> = None;
    for s in &l.servers {
        if s.memory_gb < n.memory_gb || s.vcpus < n.vcpus || s.disk_gb < n.disk_gb || (n.dedicated && !s.dedicated) {
            continue;
        }
        for p in &s.prices {
            let Some(region) = l.regions.iter().find(|r| r.id == p.region && (n.area.is_empty() || r.areas.contains(&n.area))) else { continue };
            let extra = p.included_traffic.map_or(0.0, |included| (out + inbound - included - l.free_traffic).max(0.0).min(out));
            if extra > 0.0 && region.extra_traffic_usd.is_none() {
                continue;
            }
            let traffic_usd = round2(extra * region.extra_traffic_usd.unwrap_or(0.0));
            let monthly_usd = round2(p.usd + traffic_usd);
            let sold_out = p.sold_out || !s.available;
            if best.as_ref().is_none_or(|b| (sold_out, monthly_usd) < (b.sold_out, b.monthly_usd)) {
                best = Some(ServerEstimate { server: s.name.clone(), region: region.id.clone(), monthly_usd, traffic_usd, sold_out });
            }
        }
    }
    best
}

/// The cheapest plan for a month of containers or servers that never sleep. `None` when no plan takes them.
pub fn estimate_app(h: &AppHost, u: AppUse) -> Option<AppEstimate> {
    let n = f64::from(u.containers);
    let times = |usd: f64| if u.containers > 1 { format!("{} x ${}", u.containers, fixed(usd, 2)) } else { format!("${}", fixed(usd, 2)) };
    let mut best: Option<AppEstimate> = None;
    for p in &h.plans {
        let over = |most: Option<u32>, n: u32| most.is_some_and(|most| n > most);
        if over(p.max_people, u.people) || over(p.max_containers, u.containers) || (u.soc2 && !p.soc2) || p.max_memory_gb.is_some_and(|most| u.memory_gb > most) {
            continue;
        }
        let mut size: Option<&AppSize> = None;
        for s in h.sizes.iter().filter(|s| s.memory_gb >= u.memory_gb + h.system_gb && !over(s.max_containers, u.containers)) {
            if size.is_none_or(|b| s.usd < b.usd) {
                size = Some(s);
            }
        }
        let (compute, text) = match (size, &h.metered) {
            (Some(s), _) => (n * s.usd, times(s.usd)),
            (None, Some(m)) => {
                let each = u.memory_gb * m.memory_usd_per_gb + u.cpu * m.cpu_usd;
                (n * each, format!("{} for memory and CPU", times(each)))
            }
            (None, None) => continue,
        };
        let extra = (u.egress_gb - p.included_gb - n * size.map_or(0.0, |s| s.included_gb)).max(0.0);
        let traffic = match p.egress_usd_per_gb {
            Some(_) if !p.egress_steps.is_empty() => stepped_usd(extra, &p.egress_steps),
            Some(usd) => extra * usd,
            None if extra > 0.0 => continue,
            None => 0.0,
        };
        let usage = compute + traffic;
        if p.hard_stop && usage > p.credit_usd + 1e-9 {
            continue;
        }
        let credit = usage.min(p.credit_usd);
        let monthly_usd = round2(p.fee_usd + usage - credit);
        if best.as_ref().is_none_or(|b| monthly_usd < b.monthly_usd) {
            let mut parts = vec![];
            if p.fee_usd > 0.0 {
                parts.push(format!("{} plan ${}", p.name, fixed(p.fee_usd, 2)));
            }
            parts.push(text);
            if traffic > 0.0 {
                parts.push(format!("${} for {} GB of traffic", fixed(traffic, 2), fixed(extra, 0)));
            }
            let mut formula = parts.join(" + ");
            if credit > 0.0 {
                formula.push_str(&format!(", less ${} included", fixed(credit, 2)));
            }
            best = Some(AppEstimate {
                plan: p.name.clone(),
                size: size.map_or(String::new(), |s| s.name.clone()),
                memory_gb: size.map_or(u.memory_gb, |s| s.memory_gb),
                cpu: size.map_or(String::new(), |s| s.cpu.clone()),
                monthly_usd,
                formula,
            });
        }
    }
    best
}

/// Files that each sandbox keeps on its disk while it runs.
const SANDBOX_DISK_GB: f64 = 5.0;

const MINUTES_PER_MONTH: f64 = 730.0 * 60.0;

/// The cheapest plan for a month of sandboxes. `None` when no plan takes them.
pub fn estimate_sandbox(b: &Sandbox, u: SandboxUse) -> Option<SandboxEstimate> {
    // A full month needs some of them side by side.
    let open = u.open.max((u.sessions * u.minutes / MINUTES_PER_MONTH).ceil());
    let over = |most: Option<f64>, n: f64| most.is_some_and(|most| n > most);
    let mut best: Option<SandboxEstimate> = None;
    for p in &b.plans {
        let any = [SandboxSize { vcpu: Some(u.vcpu), memory_gb: u.memory_gb, usd_per_hour: None, cpu_usd_per_hour: None }];
        let sizes = if p.sizes.is_empty() { &any[..] } else { &p.sizes[..] };
        let Some(size) = sizes.iter().find(|s| s.vcpu.is_none_or(|v| v >= u.vcpu) && s.memory_gb >= u.memory_gb) else { continue };
        let vcpu = size.vcpu.unwrap_or(u.vcpu);
        if over(p.max_vcpu, vcpu) || over(p.max_memory_gb, size.memory_gb) || over(p.max_minutes, u.minutes) || over(p.max_open, open) || over(p.pool_vcpu, open * vcpu) || over(p.pool_memory_gb, open * size.memory_gb) {
            continue;
        }
        let kept = (b.cpu.kept_share * vcpu).max(b.cpu.kept_min).min(vcpu);
        let cpu = kept + (u.vcpu - kept).max(0.0) * u.cpu_pct / 100.0;
        let memory = (b.memory.kept_share * size.memory_gb).max(b.memory.kept_min).max(u.memory_gb * u.memory_pct / 100.0).min(size.memory_gb);
        let disk = (SANDBOX_DISK_GB - b.disk.free_gb).max(0.0);
        // What an hour uses, what the plan includes in a month, and the price of one unit.
        let meters = match size.usd_per_hour {
            Some(usd) => vec![("hours", 1.0, p.included.hours, usd)],
            None => vec![
                ("CPU", cpu, p.included.cpu_hours, size.cpu_usd_per_hour.unwrap_or(b.cpu.usd_per_hour / b.cpu.vcpus)),
                ("memory", memory, p.included.memory_gb_hours, b.memory.usd_per_hour),
                ("disk", disk, p.included.disk_gb_hours, b.disk.usd_per_gb / b.disk.hours),
            ],
        };
        let hours = u.sessions * u.minutes.max(p.min_minutes) / 60.0;
        let mut parts: Vec<(&str, f64)> = meters.iter().map(|(name, each, included, usd)| (*name, (hours * each - included).max(0.0) * usd)).collect();
        parts.push(("starts", (u.sessions - p.included.starts).max(0.0) * b.start_usd));
        // A plan that stops has no room for a tenth of a cent either.
        if p.hard_stop && parts.iter().map(|(_, usd)| usd).sum::<f64>() > p.credit_usd + 1e-9 {
            continue;
        }
        for part in &mut parts {
            part.1 = round2(part.1);
        }
        let usage = round2(parts.iter().map(|(_, usd)| usd).sum());
        let credit = usage.min(p.credit_usd);
        let monthly_usd = round2(p.base_usd + usage - credit);
        if best.as_ref().is_none_or(|b| monthly_usd < b.monthly_usd) {
            parts.insert(0, ("plan", p.base_usd));
            let label = |name: &str| if name == "hours" { format!("{} hours", fixed(hours, 0)) } else { name.to_string() };
            let mut formula = parts.iter().filter(|(_, usd)| *usd > 0.0).map(|(name, usd)| format!("{} ${}", label(name), fixed(*usd, 2))).collect::<Vec<_>>().join(" + ");
            if credit > 0.0 {
                formula.push_str(&format!(", less ${} included", fixed(credit, 2)));
            }
            let hour = meters.iter().map(|(_, each, _, usd)| each * usd).sum::<f64>();
            best = Some(SandboxEstimate { plan: p.name.clone(), monthly_usd, hour_usd: (hour * 1e4 + HALF_SLACK).round() / 1e4, vcpu: size.vcpu, memory_gb: size.memory_gb, formula });
        }
    }
    best
}

/// The cheapest plan for a month of web searches. `None` when no plan takes so many.
pub fn estimate_search(a: &SearchApi, u: SearchUse) -> Option<SearchEstimate> {
    let mut best: Option<SearchEstimate> = None;
    for p in &a.plans {
        if p.max_searches.is_some_and(|most| u.searches > most) || (p.extra.is_none() && p.base_usd == 0.0 && u.searches > p.searches) {
            continue;
        }
        let (monthly_usd, formula) = match &p.extra {
            Some(x) => {
                let usage = round2((u.searches - p.searches).max(0.0) * x.usd / x.searches);
                let credit = usage.min(p.credit_usd);
                let parts = [("plan", p.base_usd), ("searches", usage)];
                let mut formula = parts.iter().filter(|(_, usd)| *usd > 0.0).map(|(name, usd)| format!("{} ${}", name, fixed(*usd, 2))).collect::<Vec<_>>().join(" + ");
                if credit > 0.0 {
                    formula.push_str(&format!(", less ${} of free credit", fixed(credit, 2)));
                }
                (round2(p.base_usd + usage - credit), formula)
            }
            // Bought again as soon as the searches are used up, or when they end.
            None => {
                let buys = if u.searches == 0.0 { 0.0 } else { (u.searches / p.searches).max(1.0 / p.months) };
                let short = |n: f64| fixed(n, 1).trim_end_matches(".0").to_string();
                let formula = if p.base_usd == 0.0 || buys == 0.0 || buys == 1.0 {
                    String::new()
                } else if buys < 1.0 {
                    format!("${} every {} months", fixed(p.base_usd, 2), short(1.0 / buys))
                } else {
                    format!("${} bought {} times a month", fixed(p.base_usd, 2), short(buys))
                };
                (round2(p.base_usd * buys), formula)
            }
        };
        // For the same money, the bigger plan leaves more searches.
        if best.as_ref().is_none_or(|b| monthly_usd < b.monthly_usd || (monthly_usd == b.monthly_usd && monthly_usd > 0.0)) {
            best = Some(SearchEstimate { plan: p.name.clone(), monthly_usd, formula });
        }
    }
    best
}

/// Dollars for a month of audio. `None` when the model lacks something that is asked for.
pub fn estimate_transcription(m: &TranscriptionModel, u: TranscriptionUse) -> Option<f64> {
    let times = if u.translate && m.translation_usd_per_minute.is_some() { m.translation_timestamps } else { m.timestamps };
    if m.mode != u.mode || times.unwrap_or(Timestamps::None) < u.timestamps {
        return None;
    }
    let labels = if u.speaker_labels { m.speaker_labels_usd_per_minute? } else { 0.0 };
    let translation = if u.translate { m.translation_usd_per_minute? } else { 0.0 };
    let minutes = u.hours * 60.0;
    let audio = stepped(minutes, m.minute_steps.iter().map(|s| (s.up_to, s.usd)));
    Some(round2(audio + minutes * labels + minutes * translation + if audio > 0.0 { m.plan_usd } else { 0.0 }))
}

/// The cheapest plan for one month of logs and errors. `None` when no plan takes them.
pub fn estimate_logs(rule: &LogRule, u: LogUse) -> Option<LogEstimate> {
    let gb = u.requests as f64 * u.kb_per_request / 1_000_000.0;
    let priced = |units: f64, steps: &[PriceStep]| round2(stepped(units, steps.iter().map(|s| (s.up_to, s.usd))));
    let mut best: Option<LogEstimate> = None;
    for p in &rule.plans {
        let beyond = |units: f64, steps: &[PriceStep]| steps.last().is_some_and(|s| s.up_to > 0 && units > s.up_to as f64);
        if p.stops_at_included && (beyond(gb, &p.gb_steps) || beyond(u.errors as f64, &p.error_steps)) {
            continue;
        }
        let events = u.requests as f64 * f64::from(u.events_per_request) / 1_000_000.0;
        let costs = [
            ("plan", p.base_usd),
            ("logs received", priced(gb, &p.gb_steps)),
            ("logs kept", priced(gb * p.kept_days / 30.0, &p.gb_month_steps)),
            ("events", round2(events * p.usd_per_1m_events)),
            ("errors", priced(u.errors as f64, &p.error_steps)),
        ];
        let monthly_usd = round2(costs.iter().map(|(_, usd)| usd).sum());
        if best.as_ref().is_none_or(|b| monthly_usd < b.monthly_usd) {
            let parts: Vec<String> = costs.iter().filter(|(_, usd)| *usd > 0.0).map(|(name, usd)| format!("{} ${}", name, fixed(*usd, 2))).collect();
            best = Some(LogEstimate { plan: p.name.clone(), monthly_usd, formula: parts.join(" + ") });
        }
    }
    best
}

fn price_storage_plan(p: &StoragePlan, u: StorageUse) -> Option<StorageEstimate> {
    let beyond = |used: u64, most: u64| most > 0 && used > most;
    if beyond(u.stored_gb, p.max_stored_gb) || beyond(u.egress_gb, p.max_egress_gb) || beyond(u.reads, p.max_reads) {
        return None;
    }
    if p.max_egress_x_stored > 0 && u.egress_gb > p.max_egress_x_stored * u.stored_gb {
        return None;
    }
    let over = |used: f64, included: u64| (used - included as f64).max(0.0);
    let millions = |n: f64| if p.whole_units { (n / 1e6).ceil() } else { n / 1e6 };
    let cached = |n: u64| n as f64 * f64::from(p.cached_pct) / 100.0;
    let stored = over(u.stored_gb as f64, p.included_stored_gb);
    let cdn_gb = if p.cached_usd_per_gb.is_some() { cached(u.egress_gb) } else { 0.0 };
    let from_storage = over(u.egress_gb as f64 - cdn_gb, p.included_egress_gb + p.included_egress_x_stored * u.stored_gb);
    let from_cdn = over(cdn_gb, p.included_cached_gb);
    let writes = over(u.writes as f64, p.included_writes);
    let reads = over(u.reads as f64 - cached(u.reads), p.included_reads);
    if p.stops_at_included && stored + from_storage + from_cdn > 0.0 {
        return None;
    }
    let usage = [
        ("storage", round2(stepped_usd(stored, &p.stored_steps))),
        ("traffic", round2(stepped_usd(from_storage, &p.egress_steps) + from_cdn * p.cached_usd_per_gb.unwrap_or(0.0))),
        ("requests", round2(
            millions(writes) * p.write_usd_per_1m + millions(reads) * p.read_usd_per_1m
                + millions(over(u.reads as f64, p.included_cdn_requests)) * p.cdn_request_usd_per_1m,
        )),
    ];
    let used: f64 = usage.iter().map(|x| x.1).sum();
    let credit = used.min(p.usage_credit_usd);
    let mut parts: Vec<String> = Vec::new();
    if p.base_usd > 0.0 {
        parts.push(format!("${:.2} plan", p.base_usd));
    }
    parts.extend(usage.iter().filter(|x| x.1 > 0.0).map(|(name, usd)| format!("{name} ${usd:.2}")));
    let mut formula = if parts.is_empty() { "within the free amounts".to_string() } else { parts.join(" + ") };
    if credit > 0.0 {
        formula.push_str(&format!(" - ${credit:.2} usage credit"));
    }
    let mut total = round2(p.base_usd + used - credit);
    if total < p.minimum_usd {
        total = p.minimum_usd;
        formula.push_str(&format!(", raised to the ${total:.2} minimum"));
    }
    Some(StorageEstimate { plan: p.name.clone(), monthly_usd: total, formula })
}

/// The cheapest plan of this storage service for one month of use. `None` when the vendor's own
/// policy does not allow this much traffic for what is stored, or it publishes no price for this size.
pub fn estimate_storage(svc: &StorageService, usage: StorageUse) -> Option<StorageEstimate> {
    let mut best: Option<StorageEstimate> = None;
    for e in svc.plans.iter().filter_map(|p| price_storage_plan(p, usage)) {
        if best.as_ref().is_none_or(|b| e.monthly_usd < b.monthly_usd) {
            best = Some(e);
        }
    }
    best
}

/// The cheapest plan for a month of background jobs. `None` when the service cannot do such a job, or when no plan takes so many.
pub fn estimate_jobs(s: &JobService, u: JobUse) -> Option<JobEstimate> {
    let each = if u.steps <= 1.0 { s.units_one? } else { s.units_run? + s.units_step? * u.steps };
    let units = u.jobs * each;
    let work = round2(u.jobs * u.seconds.max(s.min_seconds) * s.hour_usd.unwrap_or(0.0) / 3600.0);
    let mut best: Option<JobEstimate> = None;
    for p in &s.plans {
        let over = (units - p.units).max(0.0);
        // Neither more units nor more jobs than the plan includes, when it names no price for them.
        if (over > 0.0 && p.prices.is_empty()) || (p.jobs > 0.0 && u.jobs > p.jobs && p.job_usd_per_million.is_none()) {
            continue;
        }
        let mut from = 0.0;
        let mut usd = 0.0;
        for step in &p.prices {
            let to = step.up_to.unwrap_or(f64::INFINITY).min(over);
            usd += (to - from).max(0.0) * step.usd_per_million / 1e6;
            from = to.max(from);
        }
        if over > from {
            continue;
        }
        let counted = round2(usd);
        let jobs = round2((u.jobs - p.jobs).max(0.0) * p.job_usd_per_million.unwrap_or(0.0) / 1e6);
        let usage = counted + jobs + work;
        if p.stops && usage > p.credit_usd {
            continue;
        }
        let credit = usage.min(p.credit_usd);
        let fee = round2((p.base_usd.max(usage * p.fee_pct / 100.0) - p.fee_credit_usd).max(0.0));
        let monthly_usd = round2(usage - credit + fee);
        let unit = format!("{}s", s.unit);
        let job_unit = format!("{}s", s.job_unit.as_deref().unwrap_or("job"));
        let parts = [("plan", fee), (unit.as_str(), counted), (job_unit.as_str(), jobs), ("running time", work)];
        let mut formula = parts.iter().filter(|(_, usd)| *usd > 0.0).map(|(name, usd)| format!("{} ${}", name, fixed(*usd, 2))).collect::<Vec<_>>().join(" + ");
        if credit > 0.0 {
            formula.push_str(&format!(", less ${} of credit", fixed(credit, 2)));
        }
        if best.as_ref().is_none_or(|b| monthly_usd < b.monthly_usd) {
            best = Some(JobEstimate { plan: p.name.clone(), units, monthly_usd, formula });
        }
    }
    best
}

/// What a support plan costs in a month with such a bill.
pub fn estimate_support(p: &SupportPlan, u: SupportUse) -> SupportEstimate {
    let accounts = if p.per_account { u.accounts.max(1.0) } else { 1.0 };
    let bill = u.bill_usd / accounts;
    let mut from = 0.0;
    let mut usd = 0.0;
    for step in &p.rates {
        let to = step.up_to_usd.unwrap_or(f64::INFINITY).min(bill);
        usd += (to - from).max(0.0) * step.pct / 100.0;
        from = to.max(from);
    }
    let share = round2(usd);
    SupportEstimate { monthly_usd: round2(share.max(p.min_usd) * accounts), minimum: !p.rates.is_empty() && share < p.min_usd }
}

/// The days since 1 January 1970 of a date such as "2027-03-01".
fn day_number(date: &str) -> f64 {
    let part = |range: std::ops::Range<usize>| date.get(range).and_then(|s| s.parse::<i64>().ok()).unwrap_or(0);
    let (year, month, day) = (part(0..4), part(5..7), part(8..10));
    // Years that start in March have the leap day at their end.
    let (y, m) = if month > 2 { (year, month - 3) } else { (year - 1, month + 9) };
    let era = y.div_euclid(400);
    let of_era = y.rem_euclid(400);
    (era * 146_097 + of_era * 365 + of_era / 4 - of_era / 100 + (153 * m + 2) / 5 + day - 1 - 719_468) as f64
}

/// What an old major version costs on top of the normal bill.
pub fn estimate_old_version(r: &OldVersionRegion, v: &OldVersion, u: &OldVersionUse) -> OldVersionEstimate {
    let size = u.vcpus * u.servers;
    let third = v.third.as_ref().and(r.third_usd);
    let (from, until) = (day_number(&u.from).max(day_number(&v.from)), day_number(&u.until).min(day_number(&v.end) + 1.0));
    let rise = v.third.as_deref().map_or(until, day_number).clamp(from, until.max(from));
    let dear = (until - rise).max(0.0);
    OldVersionEstimate {
        first_usd: round2(r.first_usd * size * 730.0),
        third_usd: third.map(|usd| round2(usd * size * 730.0)),
        total_usd: round2(((rise - from) * r.first_usd + dear * third.unwrap_or(0.0)) * 24.0 * size),
    }
}

/// A month of one Kubernetes cluster with its nodes and one load balancer, each of the cheapest type that fits.
/// `None` when the host has no such tier or no node of this size.
pub fn estimate_kubernetes(h: &KubernetesHost, u: KubernetesUse) -> Option<KubernetesEstimate> {
    let hours = if h.hourly { 730.0 } else { 1.0 };
    let mut tier: Option<(f64, &str)> = None;
    for t in &h.tiers {
        let extra = if u.old { t.old_usd } else { Some(0.0) };
        let Some(extra) = extra else { continue };
        if u.safe && !t.safe {
            continue;
        }
        let usd = (t.usd * hours - t.credit_usd).max(0.0) + extra * hours;
        if tier.is_none_or(|(best, _)| usd < best) {
            tier = Some((usd, &t.name));
        }
    }
    let (fee, tier) = tier?;
    let disk = |n: &KubernetesNode| h.disks.iter().rev().find(|d| d.from_vcpus <= n.vcpus).map_or(0.0, |d| d.usd);
    let cheapest = |system: bool| {
        let mut best: Option<&KubernetesNode> = None;
        for n in &h.nodes {
            let fits = n.memory_gb >= u.memory_gb && n.vcpus >= u.vcpus && !(u.dedicated && n.shared) && (n.system || !system);
            if fits && best.is_none_or(|b| n.usd * hours + disk(n) < b.usd * hours + disk(b)) {
                best = Some(n);
            }
        }
        best
    };
    let nodes = u.nodes.max(h.system_nodes);
    let more = nodes - h.system_nodes;
    let (worker, system) = (cheapest(false)?, cheapest(true)?);
    let cluster_usd = round2(fee);
    let nodes_usd = round2((system.usd * h.system_nodes as f64 + worker.usd * more as f64) * hours);
    let extras_usd = round2(disk(system) * h.system_nodes as f64 + disk(worker) * more as f64 + h.address_usd * hours * nodes as f64);
    let balancer_usd = round2(h.balancer_usd * hours);
    Some(KubernetesEstimate {
        monthly_usd: round2(cluster_usd + nodes_usd + extras_usd + balancer_usd),
        tier: tier.to_string(),
        cluster_usd,
        nodes_usd,
        extras_usd,
        balancer_usd,
        nodes,
        node: (more > 0).then(|| worker.name.clone()),
        system_node: (h.system_nodes > 0).then(|| system.name.clone()),
    })
}

/// A month of Redis at one host: the cheapest size that holds the data and its traffic, or the price of what is used.
/// `None` when nothing fits.
pub fn estimate_redis(h: &RedisHost, u: RedisUse) -> Option<RedisEstimate> {
    let hours = if h.hourly { 730.0 } else { 1.0 };
    // A million commands of 1 KB move 1 GB.
    let transfer = u.commands_m * u.command_kb;
    if let Some(p) = &h.usage {
        let per_gb = if u.standby { p.pair_usd_per_gb? } else { p.usd_per_gb };
        if p.max_gb.is_some_and(|most| u.data_gb > most) {
            return None;
        }
        let units = if p.by_size { u.commands_m * u.command_kb.max(1.0) } else { u.commands_m };
        let usd = u.data_gb.max(p.min_gb) * per_gb * hours + units * p.usd_per_million + (transfer - p.free_transfer_gb).max(0.0) * p.usd_per_transfer_gb;
        return Some(RedisEstimate { monthly_usd: round2(usd.max(p.min_usd)), plan: None, size_gb: None, holds_gb: None });
    }
    let mut best: Option<RedisEstimate> = None;
    for p in &h.plans {
        let (price, room) = if u.standby { (p.pair_usd, p.pair_data_gb) } else { (Some(p.usd), Some(p.data_gb)) };
        let (Some(usd), Some(room)) = (price, room) else { continue };
        if u.data_gb > room || p.commands_m.is_some_and(|most| u.commands_m > most) || p.transfer_gb.is_some_and(|most| transfer > most) {
            continue;
        }
        let size = if p.per_gb { u.data_gb.ceil().max(p.memory_gb) } else { p.memory_gb };
        let monthly_usd = round2(usd * hours * if p.per_gb { size } else { 1.0 });
        if best.as_ref().is_none_or(|b| monthly_usd < b.monthly_usd) {
            best = Some(RedisEstimate { monthly_usd, plan: Some(p.name.clone()), size_gb: Some(size), holds_gb: Some(if p.per_gb { size } else { room }) });
        }
    }
    best
}

/// The best plan of a coding tool for a budget: the dearest one that each person can have for it, because it includes the most.
/// When none fits, the cheapest one. `None` when the tool has no plan for so many people, or none with single sign-on.
pub fn estimate_coding(t: &CodingTool, u: CodingUse) -> Option<CodingEstimate> {
    // A plan without any usage in it is only an answer when the tool has no other one.
    best_coding(t, u, false).or_else(|| best_coding(t, u, true))
}

fn best_coding(t: &CodingTool, u: CodingUse, usage_extra: bool) -> Option<CodingEstimate> {
    let people = u.people.max(1);
    let mut best: Option<CodingEstimate> = None;
    for p in t.plans.iter().filter(|p| p.usage_extra == usage_extra) {
        // One person buys a personal plan, unless single sign-on is a must.
        let sold = p.sold_to == CodingBuyer::Both || (p.sold_to == CodingBuyer::Team) == (people > 1 || u.sso);
        if !sold || p.needs.is_some() || p.max_people.is_some_and(|most| people > most) || (u.sso && p.sso != Some(true)) {
            continue;
        }
        let seats = if p.flat { 1 } else { people.max(p.min_people) };
        let yearly = p.yearly_only || (u.yearly && p.yearly_usd.is_some());
        let each = if yearly { p.yearly_usd.unwrap_or(0.0) / 12.0 } else { p.monthly_usd };
        let monthly_usd = round2(each * f64::from(seats));
        let per_person_usd = round2(monthly_usd / f64::from(people));
        let e = CodingEstimate { plan: p.id.clone(), seats, monthly_usd, per_person_usd, yearly, fits: per_person_usd <= u.budget_usd };
        let better = best.as_ref().is_none_or(|b| if e.fits && b.fits { e.monthly_usd > b.monthly_usd } else { (e.fits && !b.fits) || (!e.fits && !b.fits && e.monthly_usd < b.monthly_usd) });
        if better {
            best = Some(e);
        }
    }
    best
}
