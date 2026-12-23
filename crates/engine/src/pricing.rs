use crate::schema::{
    AlternativeSummary, Dataset, ExpiryPoint, LayerEstimate, LlmModel, ScalingPoint, Service,
    SimulationOutput, StackInput, SwapPair, Tier, TriggeredCliff,
};

pub fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

pub fn peak_daily_emails(emails_per_month: u64) -> u64 {
    ((emails_per_month as f64 / 30.0) * 2.5).ceil() as u64
}

fn tier_fits(t: &Tier, inp: &StackInput, cat: &str, peak_day: u64) -> bool {
    if inp.commercial && !t.commercial_allowed {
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
    if cat == "hosting" && t.overage_egress_per_gb_usd == 0.0 && t.included_egress_gb > 0.0 && inp.egress_gb > t.included_egress_gb {
        return false;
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

pub fn estimate_service(svc: &Service, inp: &StackInput) -> LayerEstimate {
    let peak_day = peak_daily_emails(inp.emails_per_month);
    let tier = svc
        .tiers
        .iter()
        .find(|t| tier_fits(t, inp, &svc.category, peak_day))
        .unwrap_or_else(|| svc.tiers.last().expect("validated non-empty tiers"));

    let mut total = tier.base_usd;
    let mut parts = vec![format!("{} ${:.2}", tier.name, tier.base_usd)];
    let seats_over = inp.seats.saturating_sub(tier.included_seats);
    if seats_over > 0 && tier.per_seat_usd > 0.0 {
        let add = seats_over as f64 * tier.per_seat_usd;
        total += add;
        parts.push(format!("{} extra seats x ${:.2} = ${:.2}", seats_over, tier.per_seat_usd, add));
    }
    let egress_over = if tier.included_egress_gb > 0.0 { (inp.egress_gb - tier.included_egress_gb).max(0.0) } else { 0.0 };
    if egress_over > 0.0 && tier.overage_egress_per_gb_usd > 0.0 {
        let add = egress_over * tier.overage_egress_per_gb_usd;
        total += add;
        parts.push(format!("{:.1} GB egress x ${:.3} = ${:.2}", egress_over, tier.overage_egress_per_gb_usd, add));
    }
    let db_over = if svc.category == "database" && tier.max_db_gb > 0.0 { (inp.db_gb - tier.max_db_gb).max(0.0) } else { 0.0 };
    if db_over > 0.0 && tier.db_overage_per_gb_usd > 0.0 {
        let add = db_over * tier.db_overage_per_gb_usd;
        total += add;
        parts.push(format!("{:.1} GB DB x ${:.3} = ${:.2}", db_over, tier.db_overage_per_gb_usd, add));
    }
    let mau_over = if tier.mau_overage_after > 0 { inp.mau.saturating_sub(tier.mau_overage_after) } else { 0 };
    if mau_over > 0 && tier.mau_overage_usd > 0.0 {
        let add = mau_over as f64 * tier.mau_overage_usd;
        total += add;
        parts.push(format!("{} extra MAU x ${:.5} = ${:.2}", mau_over, tier.mau_overage_usd, add));
    }
    let emails_over = if svc.category == "email" { inp.emails_per_month.saturating_sub(tier.included_emails_per_month) } else { 0 };
    if emails_over > 0 && tier.overage_email_per_1k_usd > 0.0 {
        let add = (emails_over as f64 / 1000.0) * tier.overage_email_per_1k_usd;
        total += add;
        parts.push(format!("{:.1}K emails x ${:.2} = ${:.2}", emails_over as f64 / 1000.0, tier.overage_email_per_1k_usd, add));
    }
    let first = &svc.tiers[0];
    let cliffs = svc.cliffs.iter().filter(|c| match c.trigger.as_str() {
        "commercial_disallowed" => inp.commercial && !first.commercial_allowed,
        "extra_seats" => inp.seats > first.included_seats && tier.id != first.id,
        "egress_overage" => egress_over > 0.0 && tier.overage_egress_per_gb_usd > 0.0,
        "paid_tier_jump" => tier.id != first.id && tier.base_usd > first.base_usd,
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

    LayerEstimate {
        category: svc.category.clone(),
        service_id: svc.id.clone(),
        service_name: svc.name.clone(),
        selected_tier: tier.name.clone(),
        monthly_usd: round2(total),
        formula: format!("{} => ${:.2}/mo", parts.join(" + "), round2(total)),
        caveat: tier.caveat.clone(),
        field_note: svc.field_note.clone(),
        last_verified: svc.last_verified.clone(),
        official_url: svc.official_url.clone(),
        cliffs,
    }
}

pub fn estimate_llm(model: &LlmModel, inp: &StackInput) -> LayerEstimate {
    let monthly_reqs = inp.ai_requests_per_day as f64 * 30.0;
    let is_long = model.long_context_threshold_tokens.map(|th| inp.avg_input_tokens > th).unwrap_or(false);
    let in_rate = if is_long { model.long_context_input_per_1m_usd.unwrap_or(model.input_per_1m_usd) } else { model.input_per_1m_usd };
    let out_rate = if is_long { model.long_context_output_per_1m_usd.unwrap_or(model.output_per_1m_usd) } else { model.output_per_1m_usd };
    let cache_frac = (inp.cache_hit_pct / 100.0).clamp(0.0, 0.9);
    let in_m = (monthly_reqs * inp.avg_input_tokens as f64) / 1_000_000.0;
    let out_m = (monthly_reqs * inp.avg_output_tokens as f64) / 1_000_000.0;
    let cost = in_m * (1.0 - cache_frac) * in_rate + in_m * cache_frac * model.cached_input_per_1m_usd + out_m * out_rate;
    let mut cliffs = Vec::new();
    if is_long {
        cliffs.push(TriggeredCliff {
            service_id: model.id.clone(),
            severity: "critical".into(),
            headline: format!("{} long-context rate cliff triggered", model.name),
            detail: format!("Avg input exceeds {} tokens; rates jumped to ${:.2}/${:.2} per 1M.", model.long_context_threshold_tokens.unwrap_or(0), in_rate, out_rate),
            official_url: model.official_url.clone(),
        });
    }
    LayerEstimate {
        category: "llm".into(),
        service_id: model.id.clone(),
        service_name: model.name.clone(),
        selected_tier: if is_long { "Long Context".into() } else { "Standard API".into() },
        monthly_usd: round2(cost),
        formula: format!("{:.2}M in ({:.0}% cached @ ${:.3}, uncached @ ${:.2}) + {:.2}M out @ ${:.2} => ${:.2}/mo", in_m, cache_frac * 100.0, model.cached_input_per_1m_usd, in_rate, out_m, out_rate, round2(cost)),
        caveat: "Modeled as 30 days x daily requests; retries not added.".into(),
        field_note: model.field_note.clone(),
        last_verified: model.last_verified.clone(),
        official_url: model.official_url.clone(),
        cliffs,
    }
}

pub fn simulate_stack(ds: &Dataset, inp: &StackInput, credit_offset_usd: f64, expiry_months: u32) -> Result<SimulationOutput, String> {
    let find_svc = |id: &str| ds.services.iter().find(|s| s.id == id).ok_or_else(|| format!("unknown service: {}", id));
    let mut layers = vec![
        estimate_service(find_svc(&inp.hosting_id)?, inp),
        estimate_service(find_svc(&inp.database_id)?, inp),
        estimate_service(find_svc(&inp.auth_id)?, inp),
        estimate_service(find_svc(&inp.email_id)?, inp),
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
            if let Ok(s) = find_svc(id) { s_total += estimate_service(s, &scaled).monthly_usd; }
        }
        if inp.llm_model_id != "none" && scaled.ai_requests_per_day > 0 {
            if let Some(m) = ds.models.iter().find(|x| x.id == inp.llm_model_id) { s_total += estimate_llm(m, &scaled).monthly_usd; }
        }
        ScalingPoint { mau, monthly_usd: round2(s_total) }
    }).collect();

    let mut alt_total = total;
    let mut swaps = Vec::new();
    for l in &layers {
        if l.category == "llm" {
            if let Some(m) = ds.models.iter().find(|x| x.id == l.service_id) {
                if let Some(alt_id) = &m.cheaper_alternative_id {
                    if let Some(alt_m) = ds.models.iter().find(|x| x.id == *alt_id) {
                        let alt_est = estimate_llm(alt_m, inp);
                        if alt_est.monthly_usd + 0.01 < l.monthly_usd {
                            let save = round2(l.monthly_usd - alt_est.monthly_usd);
                            alt_total = round2(alt_total - save);
                            swaps.push(SwapPair { category: "llm".into(), from_id: l.service_id.clone(), to_id: alt_m.id.clone(), savings_usd: save });
                        }
                    }
                }
            }
            continue;
        }
        if let Ok(svc) = find_svc(&l.service_id) {
            if let Some(alt_id) = &svc.cheaper_alternative_id {
                if let Ok(alt_svc) = find_svc(alt_id) {
                    let alt_est = estimate_service(alt_svc, inp);
                    if alt_est.monthly_usd + 0.01 < l.monthly_usd {
                        let save = round2(l.monthly_usd - alt_est.monthly_usd);
                        alt_total = round2(alt_total - save);
                        swaps.push(SwapPair { category: l.category.clone(), from_id: l.service_id.clone(), to_id: alt_svc.id.clone(), savings_usd: save });
                    }
                }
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
