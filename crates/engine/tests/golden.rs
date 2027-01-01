use std::path::Path;

use tierledge_engine::credits::evaluate_credits;
use tierledge_engine::loader::{load_dataset, validate_dataset};
use tierledge_engine::pricing::{apply_scheduled_prices, estimate_layer, estimate_llm, estimate_payments, estimate_server, estimate_service, estimate_sso, estimate_storage, peak_daily_emails, round2, simulate_stack};
use tierledge_engine::schema::{CreditProfile, Dataset, PaymentUse, RecordUpdate, ScheduledCacheWrite, ScheduledPrice, StackInput, StorageService, StorageUse};

fn ds() -> tierledge_engine::schema::Dataset {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../data");
    load_dataset(&dir).expect("valid dataset")
}

fn base_input() -> StackInput {
    StackInput {
        hosting_id: "cloudflare".into(),
        database_id: "turso".into(),
        auth_id: "better-auth".into(),
        email_id: "aws-ses".into(),
        llm_model_id: "none".into(),
        mau: 1_000,
        seats: 1,
        db_gb: 0.4,
        db_memory_gb: 0.0,
        requests_per_user: 100,
        egress_gb: 10.0,
        emails_per_month: 500,
        ai_requests_per_day: 0,
        avg_input_tokens: 2_000,
        avg_output_tokens: 500,
        cache_hit_pct: 0.0,
        commercial: true,
        need_soc2: false,
    }
}

#[test]
fn dataset_has_expected_counts() {
    let d = ds();
    assert_eq!(d.services.len(), 33);
    assert_eq!(d.models.len(), 20);
    assert_eq!(d.credits.len(), 22);
    assert_eq!(d.presets.len(), 3);
}

#[test]
fn render_free_is_for_testing_and_hobby_is_for_one_person() {
    let d = ds();
    let render = |commercial: bool, mau: u64, seats: u32, egress_gb: f64| {
        let mut inp = base_input();
        (inp.commercial, inp.mau, inp.seats, inp.egress_gb, inp.need_soc2) = (commercial, mau, seats, egress_gb, false);
        let est = estimate_service(service(&d, "render"), &inp);
        (est.selected_tier, est.monthly_usd)
    };
    assert_eq!(render(false, 5_000, 1, 5.0), ("Free Instance".into(), 0.0));
    assert_eq!(render(true, 5_000, 1, 5.0), ("Hobby + Compute".into(), 7.0));
    assert_eq!(render(true, 20_000, 1, 105.0), ("Hobby + Compute".into(), 29.0)); // 2 x $7 + 100 GB x $0.15
    assert_eq!(render(true, 20_000, 2, 125.0), ("Pro + Compute".into(), 54.0)); // $25 + 2 x $7 + 100 GB x $0.15
}

#[test]
fn auth0_is_sold_by_user_quota_and_the_free_auth_services_stay_free() {
    let d = ds();
    let auth = |id: &str, mau: u64, seats: u32| {
        let mut inp = base_input();
        (inp.mau, inp.seats, inp.need_soc2) = (mau, seats, false);
        let est = estimate_service(service(&d, id), &inp);
        (est.fits, est.monthly_usd)
    };
    assert_eq!(auth("auth0", 25_000, 3), (true, 0.0));
    assert_eq!(auth("auth0", 8_000, 4), (true, 700.0));
    assert_eq!(auth("auth0", 25_001, 1), (true, 2100.0));
    assert_eq!(auth("auth0", 45_000, 1), (true, 3500.0));
    assert!(!auth("auth0", 50_001, 1).0);
    assert_eq!(auth("workos", 1_000_000, 10), (true, 0.0));
    assert_eq!(auth("workos", 1_000_001, 10), (true, 2500.0));
    assert_eq!(auth("firebase-auth", 150_000, 10), (true, 0.0));

    // The "past 25,000 users" warning is about users, not about a fourth admin.
    let warned = |mau: u64, seats: u32| {
        let mut inp = base_input();
        (inp.mau, inp.seats) = (mau, seats);
        estimate_service(service(&d, "auth0"), &inp).cliffs.iter().any(|c| c.headline.contains("25,000"))
    };
    assert_eq!((warned(300, 5), warned(25_000, 1), warned(26_000, 1)), (false, false, true));
}

#[test]
fn cognito_matches_the_examples_of_aws() {
    let d = ds();
    let bill = |plan: &str, mau: u64| {
        let mut svc = service(&d, "aws-cognito").clone();
        svc.tiers.retain(|t| t.name.starts_with(plan));
        let mut inp = base_input();
        (inp.mau, inp.seats, inp.need_soc2) = (mau, 10, true);
        let est = estimate_service(&svc, &inp);
        (est.fits, est.monthly_usd)
    };
    // aws.amazon.com/cognito/pricing: 950,000 users cost $14,100 on Essentials and $4,405 on Lite.
    assert_eq!((bill("Essentials", 950_000), bill("Lite", 950_000)), ((true, 14_100.0), (true, 4_405.0)));
    assert_eq!((bill("Lite", 100_000), bill("Essentials", 100_000), bill("", 10_000)), ((true, 495.0), (true, 1_350.0), (true, 0.0)));
    // The rate above a million users is not on the page in plain text, so we do not price it.
    assert!(!bill("", 1_000_001).0);
}

#[test]
fn vercel_commercial_and_seats_cliff() {
    let d = ds();
    let svc = d.services.iter().find(|s| s.id == "vercel").unwrap();
    let mut inp = base_input();
    inp.commercial = false;
    assert_eq!(estimate_service(svc, &inp).monthly_usd, 0.0);

    inp.commercial = true;
    inp.seats = 2;
    let est = estimate_service(svc, &inp);
    assert_eq!(est.selected_tier, "Pro");
    assert_eq!(est.monthly_usd, 40.0);
    assert!(est.cliffs.iter().any(|c| c.headline.contains("commercial")));
}

#[test]
fn vercel_flat_rate_cdn_caps_the_bandwidth_bill() {
    let d = ds();
    let mut inp = base_input();
    // Past 1 TB Vercel moves the team to the next tier; on-demand would be 1,100 GB x $0.15 less the $20 credit.
    for egress_gb in [1_100.0, 5_000.0] {
        inp.egress_gb = egress_gb;
        let est = estimate_service(service(&d, "vercel"), &inp);
        assert_eq!((est.selected_tier.as_str(), est.monthly_usd), ("Pro + $20 CDN tier", 40.0));
    }
}

#[test]
fn vercel_and_netlify_count_requests_and_functions() {
    let d = ds();
    let price = |id: &str, mau: u64, egress_gb: f64, seats: u32| {
        let mut inp = base_input();
        (inp.mau, inp.egress_gb, inp.seats) = (mau, egress_gb, seats);
        let est = estimate_service(service(&d, id), &inp);
        (est.selected_tier, est.monthly_usd)
    };
    // Vercel: 1M requests are included, about 10,000 users. Just past them on-demand still fits in the $20 credit.
    assert_eq!(price("vercel", 10_000, 500.0, 1), ("Pro".into(), 20.0));
    assert_eq!(price("vercel", 12_000, 50.0, 1), ("Pro, on-demand CDN".into(), 20.0));
    // 25,000 users: $5 of requests + $12.32 of functions + 200 GB x $0.15 is $27.32 past the credit, so the $20 tier wins.
    assert_eq!(price("vercel", 25_000, 200.0, 3), ("Pro + $20 CDN tier".into(), 80.0));
    // 100,000 users: $49.28 of functions less the $20 credit.
    assert_eq!(price("vercel", 100_000, 1_200.0, 5), ("Pro + $20 CDN tier".into(), 149.28));
    // Netlify: 5,000 users take 350 credits, more than the 300 of Free.
    assert_eq!(price("netlify", 4_000, 1.0, 1), ("Free (300 Credits)".into(), 0.0));
    assert_eq!(price("netlify", 5_000, 0.0, 1), ("Personal (1K Credits)".into(), 9.0));
    // 25,000 users and 200 GB are 5,750 credits: 3,000 in the plan and 2,750 over, so two $10 packs.
    assert_eq!(price("netlify", 25_000, 200.0, 3), ("Pro (3K Credits)".into(), 40.0));
    // 6,000 credits are exactly two packs over 3,000, and one GB more starts a third. The 5K plan and one pack is then cheaper.
    assert_eq!(price("netlify", 0, 300.0, 3).1, 40.0);
    assert_eq!(price("netlify", 0, 301.0, 3), ("Pro (5K Credits)".into(), 43.0));
}

#[test]
fn supabase_soc2_cliff_hits_599() {
    let d = ds();
    let svc = d.services.iter().find(|s| s.id == "supabase").unwrap();
    let mut inp = base_input();
    inp.db_gb = 2.0;
    let pro = estimate_service(svc, &inp);
    assert_eq!(pro.monthly_usd, 25.0);

    inp.need_soc2 = true;
    let team = estimate_service(svc, &inp);
    assert_eq!(team.monthly_usd, 599.0);
    assert!(team.cliffs.iter().any(|c| c.severity == "critical"));
}

#[test]
fn clerk_100k_mru_cliff_equals_1025() {
    let d = ds();
    let svc = d.services.iter().find(|s| s.id == "clerk").unwrap();
    let mut inp = base_input();
    inp.mau = 100_000;
    let est = estimate_service(svc, &inp);
    assert_eq!(est.monthly_usd, 1025.0);
    assert!(est.cliffs.iter().any(|c| c.severity == "critical"));
}

#[test]
fn clerk_rate_drops_above_100k_mru() {
    let d = ds();
    let mut inp = base_input();
    inp.mau = 150_000;
    // $25 + 50,000 x $0.02 + 50,000 x $0.018
    assert_eq!(estimate_service(service(&d, "clerk"), &inp).monthly_usd, 1925.0);
}

#[test]
fn supabase_auth_brings_the_supabase_plan_it_needs() {
    let d = ds();
    let auth = service(&d, "supabase-auth");
    let mut inp = base_input();
    inp.auth_id = "supabase-auth".into();
    assert_eq!(estimate_layer(&d, auth, &inp).monthly_usd, 0.0);
    inp.mau = 60_000;
    assert_eq!(estimate_layer(&d, auth, &inp).monthly_usd, 25.0);
    inp.mau = 150_000;
    inp.need_soc2 = true;
    let est = estimate_layer(&d, auth, &inp);
    assert_eq!(est.monthly_usd, 761.5); // Team $599 + 50,000 x $0.00325
    assert_eq!(est.selected_tier, "Supabase Team plan");

    // With Supabase as the database, the database layer already pays for the plan.
    inp.database_id = "supabase".into();
    assert_eq!(estimate_layer(&d, auth, &inp).monthly_usd, 162.5);
}

#[test]
fn leaving_supabase_db_is_no_saving_while_its_auth_needs_the_plan() {
    let d = ds();
    let mut inp = base_input();
    inp.database_id = "supabase".into();
    inp.auth_id = "supabase-auth".into();
    inp.need_soc2 = true;
    // Alone it saves nothing, so the database is only suggested together with the auth service.
    let swaps = simulate_stack(&d, &inp, 0.0, 12).unwrap().cheaper_alternative.swaps;
    let joint: Vec<_> = swaps.iter().filter(|s| s.joint).map(|s| s.from_id.as_str()).collect();
    assert_eq!(joint, ["supabase", "supabase-auth"]);
    inp.auth_id = "better-auth".into();
    let swaps = simulate_stack(&d, &inp, 0.0, 12).unwrap().cheaper_alternative.swaps;
    assert!(swaps.iter().any(|s| s.from_id == "supabase"));
}

#[test]
fn resend_daily_spike_triggers_pro() {
    let d = ds();
    let svc = d.services.iter().find(|s| s.id == "resend").unwrap();
    let mut inp = base_input();
    // 1500/30 * 2.5 = 125/day > 100/day free cap
    assert_eq!(peak_daily_emails(1_500), 125);
    inp.emails_per_month = 1_500;
    let est = estimate_service(svc, &inp);
    assert_eq!(est.selected_tier, "Pro");
    assert_eq!(est.monthly_usd, 20.0);
}

#[test]
fn aws_ses_is_priced_a_la_carte_with_no_free_tier() {
    let d = ds();
    let svc = d.services.iter().find(|s| s.id == "aws-ses").unwrap();
    let mut inp = base_input();
    inp.emails_per_month = 100_000;
    assert_eq!(estimate_service(svc, &inp).monthly_usd, 10.0);
}

fn llm_input(input_tokens: u64, cache_hit_pct: f64) -> StackInput {
    let mut inp = base_input();
    inp.ai_requests_per_day = 1000;
    inp.avg_input_tokens = input_tokens;
    inp.avg_output_tokens = 1000;
    inp.cache_hit_pct = cache_hit_pct;
    inp
}

#[test]
fn announced_price_change_applies_on_its_effective_date() {
    let gemini = |today: &str| {
        let mut d = ds();
        let m = d.models.iter_mut().find(|x| x.id == "google/gemini-3.8-flash").unwrap();
        // Google's price until the end of 2026, and the one after it.
        (m.input_per_1m_usd, m.output_per_1m_usd, m.cached_input_per_1m_usd) = (0.75, 3.75, 0.075);
        m.scheduled_price = Some(ScheduledPrice { effective_date: "2027-01-01".into(), input_per_1m_usd: 1.5, output_per_1m_usd: 7.5, cached_input_per_1m_usd: 0.15 });
        apply_scheduled_prices(&mut d, today);
        let m = d.models.iter().find(|x| x.id == "google/gemini-3.8-flash").unwrap();
        // 300M in (half cached) + 30M out per month
        estimate_llm(m, &llm_input(10_000, 50.0)).monthly_usd
    };
    assert_eq!(gemini("2026-12-31"), 236.25);
    assert_eq!(gemini("2027-01-01"), 472.5);
}

#[test]
fn a_long_prompt_rate_can_start_at_a_round_number_or_above_it() {
    let mut m = ds().models.into_iter().find(|x| x.id == "xai/grok-4.7").unwrap();
    (m.input_per_1m_usd, m.output_per_1m_usd) = (2.0, 6.0);
    (m.long_context_input_per_1m_usd, m.long_context_output_per_1m_usd) = (Some(4.0), Some(12.0));
    let mut bill = |most: u64, tokens: u64| {
        m.long_context_threshold_tokens = Some(most);
        let est = estimate_llm(&m, &llm_input(tokens, 0.0));
        (est.monthly_usd, est.cliffs.first().map(|c| c.detail.split(';').next().unwrap().to_string()))
    };
    // xAI: "≥ 200k prompt tokens". 6,000M in and 30M out a month.
    assert_eq!(bill(199_999, 199_999), (12_179.94, None));
    assert_eq!(bill(199_999, 200_000), (24_360.0, Some("Avg input reaches 200000 tokens".into())));
    // OpenAI: more than 272,000.
    assert_eq!(bill(272_000, 272_000), (16_500.0, None));
    assert_eq!(bill(272_000, 272_001), (33_000.12, Some("Avg input exceeds 272000 tokens".into())));
}

#[test]
fn announced_cache_write_charge_applies_on_its_effective_date() {
    let write_rate = |today: &str| {
        let mut d = ds();
        d.models[0].cache_write_per_1m_usd = None;
        d.models[0].scheduled_cache_write = Some(ScheduledCacheWrite { effective_date: "2030-01-12".into(), cache_write_per_1m_usd: 5.0, cache_write_ttl_minutes: 5 });
        apply_scheduled_prices(&mut d, today);
        d.models[0].cache_write_per_1m_usd
    };
    assert_eq!(write_rate("2030-01-11"), None);
    assert_eq!(write_rate("2030-01-12"), Some(5.0));
}

#[test]
fn older_models_change_price_on_their_date_too() {
    let input_rate = |today: &str| {
        let mut d = ds();
        d.older_models[0].scheduled_price = Some(ScheduledPrice { effective_date: "2030-01-01".into(), input_per_1m_usd: 1.23, output_per_1m_usd: 4.56, cached_input_per_1m_usd: 0.12 });
        apply_scheduled_prices(&mut d, today);
        d.older_models[0].input_per_1m_usd
    };
    assert_ne!(input_rate("2029-12-31"), 1.23);
    assert_eq!(input_rate("2030-01-01"), 1.23);
}

#[test]
fn an_announced_change_needs_its_facts() {
    let broken = |change: &dyn Fn(&mut Dataset)| {
        let mut d = ds();
        change(&mut d);
        validate_dataset(&d).is_err()
    };
    let at = |id: &str| ds().coming_changes.iter().position(|c| c.id == id).unwrap_or_else(|| panic!("no coming change {id}"));
    let (r2, logs, isr) = (at("cloudflare-r2-existing"), at("supabase-logs-billing"), at("vercel-isr-writes"));
    assert!(!broken(&|_| ()));
    assert!(broken(&|d| d.coming_changes[r2].date = Some("March 15".into())));
    assert!(broken(&|d| d.coming_changes[r2].date = None), "no day and no words for it");
    assert!(broken(&|d| d.coming_changes[logs].date = Some("2027-03-01".into())), "a day and words for it");
    assert!(broken(&|d| d.coming_changes[r2].until = Some("2027-03-15".into())), "a stretch of one day");
    assert!(broken(&|d| d.coming_changes[r2].kind = "increase".into()));
    assert!(broken(&|d| d.coming_changes[r2].sources.clear()));
    assert!(broken(&|d| d.coming_changes[r2].service_ids = vec!["cloudflare-r3".into()]));
    assert!(broken(&|d| d.coming_changes[r2].prices[0].after_usd = 0.015), "the price stays the same");
    assert!(broken(&|d| d.coming_changes[isr].prices[0].before_usd = 1.0), "it was not free before");
    assert!(broken(&|d| d.coming_changes[r2].id = "cloudflare-r2-new".into()));
    // Three and six times the standard price.
    let ultrafast = &ds().coming_changes[at("openai-ultrafast-price")].prices;
    for (n, id) in ["openai/gpt-6.2-sol", "openai/gpt-6.2-astra"].iter().enumerate() {
        let m = ds().models.into_iter().find(|m| m.id == *id).unwrap();
        for (p, usd) in ultrafast[2 * n..].iter().zip([m.input_per_1m_usd, m.output_per_1m_usd]) {
            assert_eq!((p.before_usd, p.after_usd), (3.0 * usd, 6.0 * usd), "{id}");
        }
    }
    // Every price that a model changes by itself has to be on the list, and it says the same amounts.
    assert!(broken(&|d| d.coming_changes.retain(|c| c.id != "gemini-4-cache-writes")));
    for m in ds().models.iter().chain(&ds().older_models) {
        let Some(next) = &m.scheduled_price else { continue };
        let listed = ds().coming_changes.into_iter().find(|c| c.vendor == m.provider && c.date.as_ref() == Some(&next.effective_date) && c.title.contains(&m.name)).unwrap();
        for (before, after) in [(m.input_per_1m_usd, next.input_per_1m_usd), (m.output_per_1m_usd, next.output_per_1m_usd)] {
            assert!(listed.prices.iter().any(|p| (p.before_usd, p.after_usd) == (before, after)), "{}", m.id);
        }
    }
}

#[test]
fn a_shutdown_needs_its_facts() {
    let closing = ds().older_models.iter().filter(|m| m.shutdown.is_some()).count();
    assert_eq!(closing, 9);
    let first = ds().older_models.iter().position(|m| m.shutdown.is_some()).unwrap();
    let broken = |change: &dyn Fn(&mut Dataset)| {
        let mut d = ds();
        change(&mut d);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| ()));
    assert!(broken(&|d| d.models[0].shutdown = d.older_models[first].shutdown.clone()), "a current model is not closing");
    assert!(broken(&|d| d.older_models[first].shutdown.as_mut().unwrap().api_names.clear()));
    assert!(broken(&|d| d.older_models[first].successor_recommended = false));
    assert!(broken(&|d| d.closing_models[0].api_names.push("gpt-4o".into())), "one name cannot close twice");
    assert!(broken(&|d| { d.closing_models[0].replacement.clear(); d.closing_models[0].note.clear(); }));
    assert!(broken(&|d| d.closing_models[0].date = "January 14".into()));
}

#[test]
fn older_model_needs_a_current_model_of_its_vendor() {
    let with = |next: Option<&str>| {
        let mut d = ds();
        d.older_models[0].successor_id = next.map(Into::into);
        validate_dataset(&d)
    };
    let own = ds().older_models[0].clone();
    assert!(with(own.successor_id.as_deref()).is_ok());
    assert!(with(None).is_err());
    assert!(with(Some(&own.id)).is_err(), "an older model cannot be the newer one");
    let other = ds().models.iter().find(|m| m.provider != own.provider).unwrap().id.clone();
    assert!(with(Some(&other)).is_err(), "the newer model has to come from the same vendor");
}

/// The rates in the formula have to give the price next to them: $0.375, not $0.38.
#[test]
fn model_formula_keeps_small_rates_exact() {
    let mut m = ds().models[0].clone();
    m.input_per_1m_usd = 0.375;
    m.cached_input_per_1m_usd = 0.0375;
    m.output_per_1m_usd = 2.0;
    let est = estimate_llm(&m, &llm_input(10_000, 50.0));
    assert_eq!(est.formula, "300.00M in (50% cached @ $0.0375, uncached @ $0.375) + 30.00M out @ $2.00 => $121.88/mo");
}

#[test]
fn long_context_also_raises_the_cached_rate() {
    let d = ds();
    let haiku = d.models.iter().find(|x| x.id == "anthropic/claude-haiku-5.5").unwrap();
    // 3,600M in, half cached: 1,800M x $0.50 + 1,800M x $0.05 + 30M out x $2.50
    assert_eq!(estimate_llm(haiku, &llm_input(120_000, 50.0)).monthly_usd, 1065.0);

    let sol = d.models.iter().find(|x| x.id == "openai/gpt-6.2-sol").unwrap();
    assert_eq!(estimate_llm(sol, &llm_input(272_000, 0.0)).selected_tier, "Standard API");
    assert_eq!(estimate_llm(sol, &llm_input(272_001, 0.0)).selected_tier, "Long Context");
}

#[test]
fn neon_free_tier_covers_one_gb() {
    let d = ds();
    let mut inp = base_input();
    inp.mau = 500;
    inp.egress_gb = 5.0;
    inp.db_gb = 1.0;
    assert_eq!(estimate_service(service(&d, "neon"), &inp).monthly_usd, 0.0);
    // Launch includes 500 GB egress, then $0.09/GB
    inp.db_gb = 2.0;
    inp.egress_gb = 600.0;
    assert_eq!(estimate_service(service(&d, "neon"), &inp).monthly_usd, 24.54);
}

/// $20.49 plus 19.1 GB at $0.35 is $27.175, which has no exact binary form and must not end up a cent low.
#[test]
fn half_a_cent_rounds_up() {
    let d = ds();
    let inp = StackInput { mau: 25_000, db_gb: 20.1, ..base_input() };
    let est = estimate_service(service(&d, "neon"), &inp);
    assert_eq!(est.monthly_usd, 27.18);
    assert!(est.formula.ends_with("=> $27.18/mo"), "{}", est.formula);
}

/// The "Lakebase Postgres" line of the example apps on neon.com/pricing.
#[test]
fn neon_estimates_match_the_vendors_own_example_apps() {
    let d = ds();
    let neon = |mau: u64, db_gb: f64, need_soc2: bool| {
        let mut inp = base_input();
        inp.mau = mau;
        inp.db_gb = db_gb;
        inp.need_soc2 = need_soc2;
        estimate_service(service(&d, "neon"), &inp).monthly_usd
    };
    assert_eq!(neon(1_000, 1.0, false), 15.19);
    assert_eq!(neon(10_000, 5.0, false), 21.89);
    // Above that, every database stays at its smallest always-on size.
    assert_eq!(neon(100_000, 5.0, false), 21.89);
    assert_eq!(neon(100_000, 5.0, true), 43.93); // 190 x $0.222 + 5 GB x $0.35
}

#[test]
fn turso_teams_and_soc2_need_the_bigger_plans() {
    let d = ds();
    let turso = |seats: u32, need_soc2: bool| {
        let mut inp = base_input();
        inp.seats = seats;
        inp.need_soc2 = need_soc2;
        estimate_service(service(&d, "turso"), &inp).monthly_usd
    };
    assert_eq!(turso(1, false), 0.0);
    assert_eq!(turso(2, false), 29.0);
    assert_eq!(turso(1, true), 499.0);
}

#[test]
fn clerk_soc2_and_fourth_seat_need_business() {
    let d = ds();
    let clerk = |mau: u64, seats: u32, need_soc2: bool| {
        let mut inp = base_input();
        inp.mau = mau;
        inp.seats = seats;
        inp.need_soc2 = need_soc2;
        estimate_service(service(&d, "clerk"), &inp).monthly_usd
    };
    assert_eq!(clerk(1_000, 3, false), 0.0);
    assert_eq!(clerk(1_000, 4, false), 300.0);
    assert_eq!(clerk(1_000, 12, false), 340.0); // two seats past the ten included
    assert_eq!(clerk(1_000, 1, true), 300.0);
    assert_eq!(clerk(150_000, 1, true), 2200.0); // $300 + 50,000 x $0.02 + 50,000 x $0.018
}

#[test]
fn atlas_dedicated_bills_egress_from_the_first_gb_and_keeps_preview_out_of_soc2() {
    let d = ds();
    let atlas = |db_gb: f64, need_soc2: bool| {
        let mut inp = base_input();
        inp.db_gb = db_gb;
        inp.need_soc2 = need_soc2;
        let est = estimate_service(service(&d, "mongodb-atlas"), &inp);
        (est.selected_tier, est.monthly_usd, est.fits)
    };
    assert_eq!(atlas(5.0, false), ("Flex (Usage Est.)".into(), 8.0, true));
    assert_eq!(atlas(5.0, true), ("Flex (Usage Est.)".into(), 8.0, true)); // the SOC 2 report covers Atlas
    assert_eq!(atlas(10.0, true), ("Dedicated M10".into(), 57.84, true)); // 10 GB x $0.09
    assert_eq!(atlas(50.0, false), ("Dedicated M10 Infinite (Preview)".into(), 80.14, true));
    assert_eq!(atlas(20.0, true), ("Dedicated M20".into(), 146.9, true));
    assert_eq!(atlas(30.0, true), ("Dedicated M30".into(), 424.3, true)); // $0.58 x 730 + 10 GB x $0.09
    assert_eq!(atlas(50.0, true), ("Dedicated M40".into(), 825.8, true)); // $1.13 x 730 + 10 GB x $0.09
    assert!(!atlas(200.0, true).2);
}

#[test]
fn hetzner_starts_at_the_smallest_server_that_can_be_ordered() {
    let d = ds();
    let hetzner = |mau: u64| {
        let mut inp = base_input();
        inp.mau = mau;
        let est = estimate_service(service(&d, "hetzner"), &inp);
        (est.selected_tier, est.monthly_usd)
    };
    assert_eq!(hetzner(10_000), ("CPX02 (1 vCPU / 1 GB)".into(), 6.59)); // $5.99 + $0.60 for IPv4
    assert_eq!(hetzner(10_001), ("CPX12 (1 vCPU / 2 GB)".into(), 11.59));
    // 0.5 GB for the system plus 0.5 GB per 10,000 users, the rate used for hosts that bill memory.
    assert_eq!(hetzner(150_000).1, 36.09);
    assert_eq!(hetzner(500_000), ("CPX62 (16 vCPU / 32 GB)".into(), 130.59));
}

#[test]
fn heroku_steps_up_at_the_second_dyno_and_at_the_own_database_server() {
    let d = ds();
    let pick = |id: &str, mau: u64, seats: u32, egress_gb: f64, db_gb: f64, db_memory_gb: f64| {
        let mut inp = base_input();
        (inp.mau, inp.seats, inp.egress_gb, inp.db_gb, inp.db_memory_gb, inp.need_soc2) = (mau, seats, egress_gb, db_gb, db_memory_gb, true);
        let est = estimate_service(service(&d, id), &inp);
        (est.selected_tier, est.monthly_usd, est.fits)
    };
    let dynos = |mau, seats, egress_gb| pick("heroku", mau, seats, egress_gb, 1.0, 0.0);
    assert_eq!(dynos(10_000, 1, 100.0), ("Eco".into(), 5.0, true));
    assert_eq!(dynos(10_000, 2, 2000.0), ("Basic".into(), 7.0, true)); // teams cannot use Eco
    assert_eq!(dynos(20_000, 2, 100.0), ("Standard-1X (Usage Est.)".into(), 50.0, true)); // 2 x $25
    assert_eq!(dynos(250_000, 2, 100.0), ("Performance-L-RAM (30 GB)".into(), 500.0, true)); // 25 x $25 would be $625
    assert!(!dynos(10_000, 2, 2001.0).2); // no published price above the 2 TB soft limit
    let postgres = |mau, db_gb, memory| pick("heroku-postgres", mau, 2, 0.0, db_gb, memory);
    assert_eq!(postgres(10_000, 1.0, 0.0), ("Essential-0".into(), 5.0, true));
    assert_eq!(postgres(10_000, 20.0, 0.0), ("Essential-2".into(), 20.0, true));
    assert_eq!(postgres(10_001, 20.0, 0.0), ("Standard-0".into(), 50.0, true));
    assert_eq!(postgres(10_000, 90.0, 0.0), ("Advanced, no standby".into(), 150.0, true)); // Standard-2 is $200
    assert_eq!(postgres(10_000, 120.0, 16.0), ("Advanced, no standby".into(), 506.0, true)); // $500 + 20 GB x $0.30
}

#[test]
fn digitalocean_picks_the_droplet_that_is_cheapest_with_its_traffic() {
    let d = ds();
    let droplet = |mau: u64, egress_gb: f64| {
        let mut inp = base_input();
        (inp.mau, inp.egress_gb, inp.need_soc2) = (mau, egress_gb, true);
        let est = estimate_service(service(&d, "digitalocean"), &inp);
        (est.selected_tier, est.monthly_usd, est.fits)
    };
    assert_eq!(droplet(10_000, 1000.0), ("Basic Droplet (1 vCPU / 1 GB)".into(), 6.0, true));
    assert_eq!(droplet(10_000, 5000.0), ("Basic Droplet (2 vCPU / 4 GB)".into(), 34.0, true)); // $24 + 1,000 GB x $0.01
    assert_eq!(droplet(100_000, 100.0).1, 42.0);
    assert!(!droplet(700_000, 100.0).2);
}

#[test]
fn cloudflare_never_charges_for_bandwidth() {
    let d = ds();
    let mut inp = base_input();
    inp.egress_gb = 100_000.0;
    inp.need_soc2 = true;
    assert_eq!(estimate_service(service(&d, "cloudflare"), &inp).monthly_usd, 0.0);
}

#[test]
fn haiku_long_context_cliff_5x() {
    let d = ds();
    let m = d.models.iter().find(|x| x.id == "anthropic/claude-haiku-5.5").unwrap();
    let mut inp = base_input();
    inp.ai_requests_per_day = 10;
    inp.avg_input_tokens = 120_000;
    inp.avg_output_tokens = 1_000;
    let est = estimate_llm(m, &inp);
    // 300 reqs * 120K = 36M in * $0.50 = $18.00; 0.3M out * $2.50 = $0.75
    assert_eq!(est.selected_tier, "Long Context");
    assert_eq!(est.monthly_usd, 18.75);
    assert_eq!(est.cliffs.len(), 1);
}

#[test]
fn full_simulation_swaps_and_expiry_curve() {
    let d = ds();
    let mut inp = base_input();
    inp.hosting_id = "vercel".into();
    inp.database_id = "supabase".into();
    inp.auth_id = "clerk".into();
    inp.email_id = "resend".into();
    inp.mau = 10_000;
    inp.seats = 2;
    inp.db_gb = 2.0;
    inp.emails_per_month = 5_000;
    let out = simulate_stack(&d, &inp, 500.0, 12).unwrap();
    // Vercel $40 + Supabase $25 + Clerk $0 + Resend $20 = $85
    assert_eq!(out.total_monthly_usd, 85.0);
    assert!(out.cheaper_alternative.monthly_savings_usd > 40.0);
    assert_eq!(out.expiry_cliff_24m.len(), 24);
    assert_eq!(out.expiry_cliff_24m[0].billed_usd, 0.0);
    assert_eq!(out.expiry_cliff_24m[12].billed_usd, 85.0);
}

fn service<'a>(d: &'a tierledge_engine::schema::Dataset, id: &str) -> &'a tierledge_engine::schema::Service {
    d.services.iter().find(|s| s.id == id).unwrap()
}

#[test]
fn supabase_pro_does_not_jump_to_team_past_100k_mau() {
    let d = ds();
    let mut inp = base_input();
    inp.database_id = "supabase".into();
    inp.auth_id = "supabase-auth".into();
    inp.db_gb = 2.0;
    inp.mau = 150_000;
    let db = estimate_service(service(&d, "supabase"), &inp);
    assert_eq!((db.selected_tier.as_str(), db.monthly_usd), ("Pro", 25.0));
    // MAU overage is an auth charge: billed once, in the auth layer. 50K x $0.00325
    let auth = estimate_service(service(&d, "supabase-auth"), &inp);
    assert_eq!(auth.monthly_usd, 162.5);
}

#[test]
fn no_tier_allows_less_usage_than_its_own_overage_covers() {
    for s in &ds().services {
        for t in s.tiers.iter().filter(|t| t.mau_overage_after > 0 && t.max_mau > 0) {
            assert!(t.max_mau > t.mau_overage_after, "{} {}: MAU overage can never apply", s.id, t.name);
        }
    }
}

#[test]
fn unmet_requirements_are_flagged_and_never_suggested_as_a_swap() {
    let d = ds();
    let mut inp = base_input();
    inp.need_soc2 = true;
    inp.seats = 2;
    let est = estimate_service(service(&d, "hetzner"), &inp);
    assert!(!est.fits);
    assert_eq!(est.cliffs[0].severity, "critical");
    assert!(est.cliffs[0].headline.contains("SOC2"));
    assert!(!est.cliffs.iter().any(|c| c.headline.contains("bigger CPX")), "tier step-up is not the reason");

    // Hetzner's price is only a reference here, so no saving can be claimed against it.
    inp.hosting_id = "hetzner".into();
    let out = simulate_stack(&d, &inp, 0.0, 12).unwrap();
    assert!(!out.cheaper_alternative.swaps.iter().any(|s| s.category == "hosting"));

    // Railway Pro includes SOC2, but its curated alternative is Hetzner, which does not.
    inp.hosting_id = "railway".into();
    let out = simulate_stack(&d, &inp, 0.0, 12).unwrap();
    let swap = out.cheaper_alternative.swaps.iter().find(|s| s.category == "hosting").unwrap();
    assert_eq!(swap.to_id, "cloudflare");
}

#[test]
fn railway_free_is_a_hard_stop_hobby_takes_three_people_and_pro_is_per_workspace() {
    let d = ds();
    let railway = |mau: u64, egress_gb: f64, seats: u32| {
        let mut inp = base_input();
        inp.commercial = true;
        inp.mau = mau;
        inp.egress_gb = egress_gb;
        inp.seats = seats;
        let est = estimate_service(service(&d, "railway"), &inp);
        (est.selected_tier, est.monthly_usd)
    };
    assert_eq!(railway(5_000, 50.0, 1), ("Free".into(), 0.0));
    assert_eq!(railway(5_000, 51.0, 1), ("Hobby".into(), 5.05)); // $2.55 egress + $2.50 memory
    assert_eq!(railway(10_000, 0.0, 1), ("Free".into(), 0.0)); // all $5 on memory
    assert_eq!(railway(1_000, 90.0, 1), ("Free".into(), 0.0)); // $4.50 egress + $0.50 memory
    // Traffic and memory draw on the same credit: $5 + $15 of usage is $20, not $5 + nothing.
    assert_eq!(railway(20_000, 200.0, 1), ("Hobby".into(), 20.0));
    assert_eq!(railway(40_000, 400.0, 4), ("Pro".into(), 40.0));
    assert_eq!(railway(5_000, 50.0, 3), ("Hobby".into(), 5.0));
    assert_eq!(railway(5_000, 50.0, 4), ("Pro".into(), 20.0));
    assert_eq!(railway(5_000, 50.0, 10), ("Pro".into(), 20.0));
}

#[test]
fn resend_picks_the_cheapest_volume_plan() {
    let d = ds();
    let resend = |emails: u64| {
        let mut inp = base_input();
        inp.emails_per_month = emails;
        inp.need_soc2 = true; // included in every plan
        let est = estimate_service(service(&d, "resend"), &inp);
        (est.selected_tier, est.monthly_usd)
    };
    assert_eq!(resend(1_000), ("Free".into(), 0.0));
    assert_eq!(resend(60_000), ("Pro".into(), 29.0));
    assert_eq!(resend(50_001), ("Pro".into(), 20.9)); // extra emails come in blocks of 1,000
    assert_eq!(resend(51_001), ("Pro".into(), 21.8));
    assert_eq!(resend(100_000), ("Pro 100K".into(), 35.0));
    assert_eq!(resend(150_000), ("Pro 100K".into(), 80.0));
    assert_eq!(resend(300_000), ("Pro 100K".into(), 215.0));
    assert_eq!(resend(500_000), ("Scale 500K".into(), 350.0));
    assert_eq!(resend(1_000_000), ("Scale 1M".into(), 650.0));
}

#[test]
fn sendgrid_and_mailgun_follow_their_price_lists() {
    let d = ds();
    let bill = |id: &str, emails: u64, seats: u32| {
        let mut inp = base_input();
        (inp.emails_per_month, inp.seats) = (emails, seats);
        let est = estimate_service(service(&d, id), &inp);
        assert!(est.fits);
        (est.selected_tier, est.monthly_usd)
    };
    // SendGrid's list: each volume with its price, for one person and for a team on Pro.
    assert_eq!(bill("sendgrid", 50_000, 2), ("Essentials 50K".into(), 19.95));
    assert_eq!(bill("sendgrid", 100_000, 2), ("Essentials 100K".into(), 34.95));
    for (emails, usd) in [(100_000, 89.95), (300_000, 249.0), (700_000, 499.0), (1_500_000, 799.0), (2_500_000, 1099.0)] {
        assert_eq!(bill("sendgrid", emails, 3).1, usd);
    }
    assert_eq!(bill("sendgrid", 60_000, 1).1, 33.25); // $19.95 + 10 x $1.33
    assert_eq!(bill("sendgrid", 300_000, 1).1, 210.95); // $34.95 + 200 x $0.88, below Pro 300K
    assert_eq!(bill("sendgrid", 1_000_000, 3).1, 733.0); // $499 + 300 x $0.78
    // Mailgun: Free and Basic have one user.
    assert_eq!(bill("mailgun", 1_200, 1), ("Free".into(), 0.0));
    assert_eq!(bill("mailgun", 1_201, 1), ("Basic".into(), 15.0)); // the busiest day passes 100 emails
    assert_eq!(bill("mailgun", 1_200, 2), ("Foundation 50K".into(), 35.0));
    for (emails, usd) in [(50_000, 35.0), (100_000, 75.0), (250_000, 215.0), (500_000, 400.0), (750_000, 550.0), (1_000_000, 700.0), (2_500_000, 1250.0)] {
        assert_eq!(bill("mailgun", emails, 2).1, usd);
    }
    assert_eq!(bill("mailgun", 20_000, 1).1, 33.0); // $15 + 10 x $1.80
    assert_eq!(bill("mailgun", 300_000, 2).1, 260.0); // $215 + 50 x $0.90
}

#[test]
fn flyio_free_allowance_is_lost_once_passed_and_a_fourth_user_needs_team() {
    let d = ds();
    let fly = |mau: u64, egress_gb: f64, seats: u32| {
        let mut inp = base_input();
        inp.mau = mau;
        inp.egress_gb = egress_gb;
        inp.seats = seats;
        let est = estimate_service(service(&d, "flyio"), &inp);
        (est.selected_tier, est.monthly_usd)
    };
    assert_eq!(fly(10_000, 65.0, 1), ("Free".into(), 0.0));
    // One $3.70 machine plus every GB at $0.02, not just the GB above the free $5.
    assert_eq!(fly(10_000, 66.0, 1), ("Developer (Usage Est.)".into(), 5.02));
    assert_eq!(fly(100_000, 100.0, 3), ("Developer (Usage Est.)".into(), 39.0));
    assert_eq!(fly(10_000, 30.0, 4), ("Team".into(), 250.0));
    // The $150 credit covers any mix: 300,000 users are $111 of machines, 5,000 GB is $100.
    assert_eq!(fly(300_000, 0.0, 4), ("Team".into(), 250.0));
    assert_eq!(fly(300_000, 5_000.0, 4), ("Team".into(), 311.0));
}

#[test]
fn swap_falls_back_to_cheapest_in_category() {
    let mut d = ds();
    let mut inp = base_input();
    inp.database_id = "neon".into();
    d.services.iter_mut().find(|s| s.id == "neon").unwrap().cheaper_alternative_id = None;
    inp.db_gb = 2.0;
    let out = simulate_stack(&d, &inp, 0.0, 12).unwrap();
    let swap = out.cheaper_alternative.swaps.iter().find(|s| s.category == "database").unwrap();
    // Turso would save $15.54, but it is SQLite. PlanetScale is Postgres like Neon.
    assert_eq!((swap.to_id.as_str(), swap.savings_usd), ("planetscale", 10.54));

    // A static host is cheaper than Workers Paid here but cannot run a server.
    inp.commercial = false;
    inp.mau = 60_000;
    let out = simulate_stack(&d, &inp, 0.0, 12).unwrap();
    assert!(!out.cheaper_alternative.swaps.iter().any(|s| s.to_id == "github-pages"));
}

#[test]
fn picks_cheapest_fitting_tier_not_first() {
    let d = ds();
    let mut inp = base_input();
    inp.emails_per_month = 49_000;
    let postmark = estimate_service(service(&d, "postmark"), &inp);
    assert_eq!((postmark.selected_tier.as_str(), postmark.monthly_usd), ("Basic 50K", 55.0));
    // Basic stops at 4 users, Pro at 6.
    inp.seats = 5;
    assert_eq!(estimate_service(service(&d, "postmark"), &inp).monthly_usd, 60.5);
    inp.seats = 7;
    assert_eq!(estimate_service(service(&d, "postmark"), &inp).monthly_usd, 64.8); // Platform 10K: $18 + 39 x $1.20
    inp.seats = 1;

    inp.egress_gb = 200.0;
    let netlify = estimate_service(service(&d, "netlify"), &inp);
    assert_eq!((netlify.selected_tier.as_str(), netlify.monthly_usd), ("Pro (3K Credits)", 30.0)); // 4,072 credits: 1,072 over, so one $10 pack
    inp.egress_gb = 500.0;
    assert_eq!(estimate_service(service(&d, "netlify"), &inp).monthly_usd, 70.0); // 10,070 credits: Pro 3K and five $10 packs
    inp.need_soc2 = true;
    assert!(!estimate_service(service(&d, "netlify"), &inp).fits);
}

#[test]
fn database_free_tier_egress_cap_is_enforced() {
    let d = ds();
    let mut inp = base_input();
    inp.egress_gb = 5.0;
    assert_eq!(estimate_service(service(&d, "supabase"), &inp).monthly_usd, 0.0);
    inp.egress_gb = 6.0;
    assert_eq!(estimate_service(service(&d, "supabase"), &inp).monthly_usd, 25.0);
    // Turso does not meter egress.
    inp.egress_gb = 5_000.0;
    assert_eq!(estimate_service(service(&d, "turso"), &inp).monthly_usd, 0.0);
}

#[test]
fn credits_filter_no_company_vs_bootstrapped_vs_vc() {
    let d = ds();
    let none_prof = CreditProfile {
        company_status: "none".into(),
        funding_stage: "bootstrapped".into(),
        is_student_or_oss: false,
        category: "all".into(),
    };
    let r_none = evaluate_credits(&d, &none_prof);
    // Without a company, only programs that state no company rule are open, and the reason says so.
    for item in &r_none.items {
        let rule = &d.credits.iter().find(|c| c.id == item.id).unwrap().company_requirement;
        assert_eq!(item.eligibility == "eligible", rule == "not_stated" && item.reason.contains("does not say"), "{}", item.id);
    }
    assert!(r_none.eligible_count > 0);

    let solo_prof = CreditProfile {
        company_status: "any_registered".into(),
        funding_stage: "bootstrapped".into(),
        is_student_or_oss: false,
        category: "all".into(),
    };
    let r_solo = evaluate_credits(&d, &solo_prof);
    assert!(r_solo.eligible_count >= 9);
    assert!(r_solo.realistic_total_usd < r_solo.headline_total_usd);
    // A program its provider does not publish never counts as open money.
    let supabase = r_solo.items.iter().find(|i| i.id == "supabase-startups").unwrap();
    assert_eq!((supabase.eligibility.as_str(), supabase.realistic_value_usd), ("conditional_or_paused", 0));
    // DigitalOcean Hatch must stay paused
    let hatch = r_solo.items.iter().find(|i| i.id == "digitalocean-hatch").unwrap();
    assert_eq!(hatch.eligibility, "conditional_or_paused");
}

#[test]
fn netlify_free_15gb_cliff_and_flat_pro_seats() {
    let d = ds();
    let svc = d.services.iter().find(|s| s.id == "netlify").unwrap();
    let mut inp = base_input();
    inp.egress_gb = 10.0;
    inp.seats = 1;
    let free = estimate_service(svc, &inp);
    assert_eq!(free.selected_tier, "Free (300 Credits)");
    assert_eq!(free.monthly_usd, 0.0);

    inp.egress_gb = 25.0;
    let personal = estimate_service(svc, &inp);
    assert_eq!(personal.selected_tier, "Personal (1K Credits)");
    assert_eq!(personal.monthly_usd, 9.0);
    assert!(personal.cliffs.iter().any(|c| c.headline.contains("300 credits")));

    inp.seats = 3;
    let pro = estimate_service(svc, &inp);
    assert_eq!(pro.selected_tier, "Pro (3K Credits)");
    assert_eq!(pro.monthly_usd, 20.0);
}

#[test]
fn github_pages_flags_commercial_cliff() {
    let d = ds();
    let svc = d.services.iter().find(|s| s.id == "github-pages").unwrap();
    let mut inp = base_input();
    inp.commercial = true;
    let est = estimate_service(svc, &inp);
    assert_eq!(est.monthly_usd, 0.0);
    assert!(est.cliffs.iter().any(|c| c.severity == "critical" && c.headline.contains("commercial")));
}

#[test]
fn llm_swap_suggests_cheaper_tier_and_avoids_long_context_cliff() {
    let d = ds();
    let mut inp = base_input();
    inp.llm_model_id = "anthropic/claude-sonnet-5.5".into();
    inp.ai_requests_per_day = 1_200;
    inp.avg_input_tokens = 3_500;
    inp.avg_output_tokens = 700;
    inp.cache_hit_pct = 30.0;
    let out = simulate_stack(&d, &inp, 0.0, 12).unwrap();
    let swap = out.cheaper_alternative.swaps.iter().find(|s| s.category == "llm").expect("expected llm swap");
    assert_eq!(swap.from_id, "anthropic/claude-sonnet-5.5");
    assert_eq!(swap.to_id, "anthropic/claude-haiku-5.5");
    assert!(swap.savings_usd > 400.0);

    // Haiku over 100K tokens jumps 5x -> should recommend GPT-6 Luna
    inp.llm_model_id = "anthropic/claude-haiku-5.5".into();
    inp.ai_requests_per_day = 10;
    inp.avg_input_tokens = 120_000;
    inp.avg_output_tokens = 1_000;
    inp.cache_hit_pct = 0.0;
    let long_out = simulate_stack(&d, &inp, 0.0, 12).unwrap();
    let long_swap = long_out.cheaper_alternative.swaps.iter().find(|s| s.category == "llm").expect("expected long-context llm swap");
    assert_eq!(long_swap.to_id, "openai/gpt-6-luna");
    assert!(long_swap.savings_usd > 10.0);

    // Haiku under 100K tokens matches GPT-6 Luna pricing -> no llm swap
    inp.avg_input_tokens = 2_000;
    let std_out = simulate_stack(&d, &inp, 0.0, 12).unwrap();
    assert!(!std_out.cheaper_alternative.swaps.iter().any(|s| s.category == "llm"));
}

#[test]
fn a_bigger_database_server_costs_its_published_price() {
    let d = ds();
    let price = |id: &str, memory_gb: f64, need_soc2: bool| {
        let svc = d.services.iter().find(|s| s.id == id).unwrap();
        let mut inp = base_input();
        inp.db_gb = 1.0;
        inp.egress_gb = 0.0;
        inp.db_memory_gb = memory_gb;
        inp.need_soc2 = need_soc2;
        estimate_service(svc, &inp)
    };
    // Supabase Pro: $25 plus the size's price, less the $10 compute credit.
    assert_eq!(price("supabase", 1.0, false).monthly_usd, 25.0);
    assert_eq!(price("supabase", 4.0, false).monthly_usd, 75.0);
    assert_eq!(price("supabase", 8.0, true).monthly_usd, 699.0);
    // Neon: memory / 4 compute units x 730 hours x the plan's rate, plus $0.35 of storage.
    assert_eq!(price("neon", 8.0, false).monthly_usd, 155.11);
    assert_eq!(price("neon", 16.0, true).monthly_usd, 648.59);
    // Atlas sells the size as its own plan. A 3 GB server is not sold, so the next one up is priced.
    assert_eq!(price("mongodb-atlas", 3.0, false).monthly_usd, 146.0);
    // PlanetScale sells one server by size. Its own example: 1 GB, 50 GB of disk and 150 GB of egress cost $18.
    assert_eq!(price("planetscale", 8.0, true).monthly_usd, 50.0);
    let mut example = base_input();
    (example.db_gb, example.egress_gb, example.db_memory_gb) = (50.0, 150.0, 1.0);
    assert_eq!(estimate_service(service(&d, "planetscale"), &example).monthly_usd, 18.0);
    // DigitalOcean lists each size with its smallest storage, sold in steps of 10 GB up to a limit per size.
    for (memory, listed) in [(1.0, 15.15), (2.0, 30.45), (4.0, 60.9), (8.0, 135.75), (16.0, 191.5), (32.0, 383.0)] {
        assert_eq!(price("digitalocean-postgres", memory, false).monthly_usd, listed);
    }
    let digitalocean = |db_gb: f64, memory: f64| {
        let mut inp = base_input();
        (inp.db_gb, inp.egress_gb, inp.db_memory_gb) = (db_gb, 5_000.0, memory);
        estimate_service(service(&d, "digitalocean-postgres"), &inp)
    };
    assert_eq!(digitalocean(30.0, 1.0).monthly_usd, 19.45); // $13 + 30 GB x $0.215
    assert_eq!(digitalocean(31.0, 1.0).monthly_usd, 22.53); // the regular server stops at 30 GB; Premium AMD: $15 + 35 GB
    assert_eq!(digitalocean(300.0, 0.0).monthly_usd, 124.5); // $60 + 300 GB x $0.215
    // Premium Intel: $16 + 80 GB, $30 + 210 GB, $64 + 310 GB, each up to its own limit.
    assert_eq!(digitalocean(80.0, 1.0).monthly_usd, 33.2);
    assert_eq!(digitalocean(201.0, 2.0).monthly_usd, 75.15);
    assert_eq!(digitalocean(301.0, 4.0).monthly_usd, 130.65);
    assert_eq!(digitalocean(401.0, 0.0).monthly_usd, 177.15); // Advanced: $130 + 410 GB x $0.115
    assert_eq!(digitalocean(1_000.0, 8.0).monthly_usd, 295.0); // the 8 GB server stops at 800 GB: $180 + 1,000 GB x $0.115
    assert!(!digitalocean(3_201.0, 0.0).fits);
    // Amazon: hours x 730 + 20 GB x $0.115 + $3.65 for the public address. 100 GB of traffic are free, then $0.09.
    for (memory, listed) in [(1.0, 17.63), (2.0, 29.31), (4.0, 53.4), (8.0, 100.12), (16.0, 170.2), (32.0, 243.93)] {
        assert_eq!(price("amazon-rds", memory, false).monthly_usd, listed);
    }
    let sized_db = |id: &str, db_gb: f64, memory: f64, egress_gb: f64, mau: u64| {
        let mut inp = base_input();
        (inp.db_gb, inp.db_memory_gb, inp.egress_gb, inp.mau) = (db_gb, memory, egress_gb, mau);
        estimate_service(service(&d, id), &inp)
    };
    assert_eq!(sized_db("amazon-rds", 120.0, 8.0, 300.0, 20_000).monthly_usd, 129.62); // + 100 GB x $0.115 + 200 GB x $0.09
    // Google: $0.0413 a CPU and $0.007 a GB each hour, 10 GB x $0.17, and every GB of traffic at $0.19.
    for (memory, listed) in [(1.0, 51.01), (4.0, 52.29), (8.0, 102.88), (16.0, 144.36), (32.0, 286.42)] {
        assert_eq!(sized_db("google-cloud-sql", 10.0, memory, 0.0, 20_000).monthly_usd, listed);
    }
    assert_eq!(sized_db("google-cloud-sql", 60.0, 4.0, 100.0, 20_000).monthly_usd, 79.79); // + 50 GB x $0.17 + 100 GB x $0.19
    assert_eq!(sized_db("google-cloud-sql", 60.0, 8.0, 100.0, 20_000).monthly_usd, 127.08); // N4: $103.48 with 20 GB + 40 GB x $0.115 + traffic
    assert_eq!(sized_db("google-cloud-sql", 1_000.0, 4.0, 0.0, 20_000).monthly_usd, 195.74); // N4 with 4 GB: $83.04 + 980 GB x $0.115
    // Its two servers with a shared CPU are not for production.
    let shared = |mau: u64, commercial: bool| estimate_service(service(&d, "google-cloud-sql"), &StackInput { mau, commercial, db_gb: 1.0, egress_gb: 0.0, need_soc2: false, ..base_input() }).monthly_usd;
    assert_eq!((shared(5_000, false), shared(10_000, false), shared(5_000, true)), (9.37, 27.25, 51.01));
    // Turso bills rows and storage, so the server size changes nothing.
    assert_eq!(price("turso", 32.0, false).monthly_usd, price("turso", 0.0, false).monthly_usd);
    // So Turso is not offered as a cheaper home for a server of a chosen size.
    let mut sized = base_input();
    (sized.database_id, sized.db_memory_gb) = ("supabase".into(), 32.0);
    let swaps = simulate_stack(&d, &sized, 0.0, 12).unwrap().cheaper_alternative.swaps;
    assert_eq!(swaps.iter().find(|s| s.category == "database").unwrap().to_id, "planetscale");
    (sized.database_id, sized.db_memory_gb) = ("planetscale".into(), 32.0);
    let swaps = simulate_stack(&d, &sized, 0.0, 12).unwrap().cheaper_alternative.swaps;
    assert!(!swaps.iter().any(|s| s.category == "database"));
    // No free plan keeps a server of a chosen size running, and no plan sells one this big.
    assert!(!price("supabase", 1.0, false).selected_tier.contains("Free"));
    assert!(!price("mongodb-atlas", 64.0, false).fits);
}

#[test]
fn render_postgres_shares_its_workspace_fee_with_render_hosting() {
    let d = ds();
    let mut inp = base_input();
    (inp.commercial, inp.mau, inp.db_gb, inp.egress_gb) = (true, 5_000, 1.5, 30.0);
    (inp.hosting_id, inp.database_id) = ("cloudflare".into(), "render-postgres".into());
    let price = |inp: &StackInput| {
        let est = estimate_layer(&d, service(&d, "render-postgres"), inp);
        assert!(est.fits);
        est.monthly_usd
    };
    // One person: $6 server + 5 GB of storage at $0.30 + 25 GB of traffic at $0.15.
    assert_eq!(price(&inp), 11.25);
    // Next to an app on Render the queries stay on the private network.
    inp.hosting_id = "render".into();
    assert_eq!(price(&inp), 7.5);

    // A team on 1 GB of memory: $25 workspace + $19 server + 10 GB of storage + 35 GB of traffic.
    (inp.hosting_id, inp.seats, inp.mau, inp.db_gb, inp.egress_gb) = ("cloudflare".into(), 3, 25_000, 8.0, 60.0);
    assert_eq!(price(&inp), 52.25);
    inp.hosting_id = "render".into();
    assert_eq!(price(&inp), 22.0);
    inp.db_memory_gb = 8.0;
    assert_eq!(price(&inp), 103.0);
}

#[test]
fn cloudflare_email_shares_workers_paid_with_the_host() {
    let d = ds();
    let mut inp = base_input();
    (inp.emails_per_month, inp.mau, inp.need_soc2) = (10_000, 25_000, false);
    let price = |inp: &StackInput| {
        let est = estimate_layer(&d, service(&d, "cloudflare-email"), inp);
        (est.monthly_usd, est.fits)
    };
    // $5 plan + 7,000 emails at $0.35 per 1,000.
    inp.hosting_id = "vercel".into();
    assert_eq!(price(&inp), (7.45, true));
    // An app that still runs on Workers Free pays nothing there, so the plan is new.
    inp.hosting_id = "cloudflare".into();
    assert_eq!(price(&inp), (7.45, true));
    inp.mau = 50_000;
    assert_eq!(price(&inp), (2.45, true));
    inp.emails_per_month = 3_000;
    assert_eq!(price(&inp), (0.0, true));
    // Cloudflare's SOC 2 report does not name this service.
    inp.need_soc2 = true;
    assert!(!price(&inp).1);
}

#[test]
fn swaps_add_up_when_services_share_a_plan() {
    let d = ds();
    for (hosting, database, auth, email, mau) in [
        ("render", "render-postgres", "clerk", "aws-ses", 25_000),
        ("vercel", "supabase", "supabase-auth", "aws-ses", 25_000),
        ("render", "supabase", "supabase-auth", "aws-ses", 25_000),
        ("cloudflare", "supabase", "clerk", "cloudflare-email", 60_000),
        ("vercel", "neon", "clerk", "cloudflare-email", 60_000),
    ] {
        let mut inp = base_input();
        (inp.commercial, inp.mau, inp.seats, inp.emails_per_month) = (true, mau, 3, 40_000);
        (inp.hosting_id, inp.database_id, inp.auth_id, inp.email_id) = (hosting.into(), database.into(), auth.into(), email.into());
        let before = simulate_stack(&d, &inp, 0.0, 12).unwrap();
        for swap in &before.cheaper_alternative.swaps {
            match swap.category.as_str() {
                "hosting" => inp.hosting_id = swap.to_id.clone(),
                "database" => inp.database_id = swap.to_id.clone(),
                "auth" => inp.auth_id = swap.to_id.clone(),
                "email" => inp.email_id = swap.to_id.clone(),
                _ => inp.llm_model_id = swap.to_id.clone(),
            }
        }
        assert!(!before.cheaper_alternative.swaps.is_empty());
        let after = simulate_stack(&d, &inp, 0.0, 12).unwrap().total_monthly_usd;
        assert!((after - before.cheaper_alternative.alt_monthly_usd).abs() < 0.02, "{hosting} + {database}: promised {}, got {after}", before.cheaper_alternative.alt_monthly_usd);
    }
}

#[test]
fn services_that_share_a_fee_are_swapped_together() {
    let d = ds();
    let mut inp = base_input();
    (inp.hosting_id, inp.database_id) = ("render".into(), "render-postgres".into());
    (inp.mau, inp.seats, inp.db_gb, inp.egress_gb) = (5_000, 3, 2.0, 60.0);
    let total = |inp: &StackInput| simulate_stack(&d, inp, 0.0, 12).unwrap().total_monthly_usd;
    // $25 workspace + $7 server + 35 GB x $0.15, then a $6 database with 5 GB of disk.
    assert_eq!(total(&inp), 44.8);
    let alt = simulate_stack(&d, &inp, 0.0, 12).unwrap().cheaper_alternative;
    let [host, db] = &alt.swaps[..] else { panic!("expected two swaps, got {:?}", alt.swaps) };
    assert!(host.joint && db.joint && db.savings_usd == 0.0 && host.savings_usd == alt.monthly_savings_usd);
    // Moving only the database leaves the workspace fee with the host, so it must not be shown as the saving of one swap.
    let mut db_only = inp.clone();
    db_only.database_id = db.to_id.clone();
    assert!(44.8 - total(&db_only) < 1.0);

    // Supabase and its auth service: neither move pays alone at 60,000 users, both together do.
    let mut inp = base_input();
    (inp.database_id, inp.auth_id, inp.mau, inp.db_gb) = ("supabase".into(), "supabase-auth".into(), 60_000, 8.0);
    let alt = simulate_stack(&d, &inp, 0.0, 12).unwrap().cheaper_alternative;
    assert!(alt.swaps.len() == 2 && alt.swaps.iter().all(|s| s.joint) && alt.monthly_savings_usd >= 1.0);
}

#[test]
fn three_linked_services_reach_the_best_result_at_once() {
    let d = ds();
    let mut inp = base_input();
    (inp.hosting_id, inp.database_id, inp.auth_id, inp.need_soc2) = ("render".into(), "render-postgres".into(), "supabase-auth".into(), true);
    (inp.mau, inp.db_gb, inp.egress_gb, inp.emails_per_month) = (8_000, 2.0, 20.0, 4_000);
    let alt = simulate_stack(&d, &inp, 0.0, 12).unwrap().cheaper_alternative;
    // Supabase Team ($599) is only there for its auth service, so leaving it has to be part of the answer.
    assert!(alt.monthly_savings_usd > 599.0, "{alt:?}");
    for s in &alt.swaps {
        match s.category.as_str() { "hosting" => inp.hosting_id = s.to_id.clone(), "database" => inp.database_id = s.to_id.clone(), _ => inp.auth_id = s.to_id.clone() }
    }
    let after = simulate_stack(&d, &inp, 0.0, 12).unwrap();
    assert_eq!(after.total_monthly_usd, alt.alt_monthly_usd);
    assert!(after.cheaper_alternative.swaps.is_empty(), "{:?}", after.cheaper_alternative.swaps);
}

#[test]
fn small_savings_are_not_worth_a_new_database_engine() {
    let d = ds();
    let mut inp = base_input();
    (inp.hosting_id, inp.database_id, inp.mau, inp.seats, inp.db_gb, inp.egress_gb) = ("netlify".into(), "planetscale".into(), 25_000, 3, 2.0, 200.0);
    let swaps = simulate_stack(&d, &inp, 0.0, 12).unwrap().cheaper_alternative.swaps;
    assert!(swaps.iter().all(|s| s.category != "database"), "MongoDB saves cents here and needs a rewrite: {swaps:?}");
}

#[test]
fn request_hosts_have_no_user_limit_of_ours() {
    let d = ds();
    let mut inp = base_input();
    (inp.mau, inp.requests_per_user) = (250_000, 5_000);
    for id in ["cloudflare", "vercel", "netlify"] {
        assert!(estimate_service(service(&d, id), &inp).fits, "{id}");
    }
    // $5 + 1,240M requests x $0.30 + (1,250M x 7 ms - 30M ms) x $0.02 per million.
    assert_eq!(estimate_service(service(&d, "cloudflare"), &inp).monthly_usd, 551.4);
}

#[test]
fn requests_per_user_change_only_the_hosts_that_bill_requests() {
    let d = ds();
    let price = |id: &str, mau: u64, requests_per_user: u64| {
        let mut inp = base_input();
        (inp.commercial, inp.mau, inp.requests_per_user) = (true, mau, requests_per_user);
        let est = estimate_service(service(&d, id), &inp);
        assert!(est.fits);
        (est.selected_tier, est.monthly_usd)
    };
    // 40,000 users with 1,000 requests each: 30M above the 10M that $5 includes at $0.30, and 280M CPU-ms with 30M included at $0.02.
    assert_eq!(price("cloudflare", 40_000, 1_000), ("Workers Paid".into(), 19.0));
    // Cloudflare's own example: 15M requests with 7 ms each cost $8. The included CPU time ends before the included requests.
    assert_eq!((price("cloudflare", 150_000, 100).1, price("cloudflare", 100_000, 100).1), (8.0, 5.8));
    assert_eq!((price("cloudflare", 42_857, 100).1, price("cloudflare", 50_000, 100).1), (5.0, 5.1));
    assert_eq!(price("cloudflare", 40_000, 50).1, 0.0); // 2M requests fit the free plan
    // 25M requests with little traffic are cheapest on-demand: $20 + 25 x $6.928 + 10 GB x $0.15 - $20 credit.
    // The $100 CDN tier would cost $120 + 25 x $4.928 - $20 = $223.20.
    assert_eq!(price("vercel", 25_000, 1_000), ("Pro, on-demand CDN".into(), 174.7));
    assert_eq!(price("railway", 25_000, 1_000), price("railway", 25_000, 100));
}

#[test]
fn warnings_name_the_usage_that_caused_them() {
    let d = ds();
    let headlines = |id: &str, mau: u64, egress_gb: f64| {
        let mut inp = base_input();
        (inp.commercial, inp.mau, inp.egress_gb) = (true, mau, egress_gb);
        let est = estimate_service(service(&d, id), &inp);
        est.cliffs.into_iter().map(|c| c.headline).collect::<Vec<_>>()
    };
    let has = |list: &[String], text: &str| list.iter().any(|h| h.contains(text));

    let traffic = headlines("vercel", 5_000, 1_500.0);
    assert!(has(&traffic, "Traffic calls for a bigger plan") && !has(&traffic, "1M CDN requests"));
    let users = headlines("vercel", 25_000, 200.0);
    assert!(has(&users, "1M CDN requests") && !has(&users, "Traffic calls"));

    let traffic = headlines("digitalocean", 1_000, 1_700.0);
    assert!(has(&traffic, "Traffic makes") && !has(&traffic, "More users need"));
    let users = headlines("digitalocean", 60_000, 10.0);
    assert!(has(&users, "More users need") && !has(&users, "Traffic makes"));

    // Either one would have been enough for the $12 Droplet, so both are named.
    let both = headlines("digitalocean", 12_000, 1_700.0);
    assert!(has(&both, "More users need") && has(&both, "Traffic makes"));

    // Requests alone can use up the credits.
    assert!(has(&headlines("netlify", 100_000, 0.0), "same credits"));
    assert!(!has(&headlines("netlify", 5_000, 0.0), "same credits"));
}

#[test]
fn database_swaps_prefer_the_same_engine() {
    let d = ds();
    let mut inp = base_input();
    (inp.database_id, inp.commercial, inp.mau, inp.egress_gb) = ("planetscale".into(), false, 1_000, 4.0);
    let out = simulate_stack(&d, &inp, 0.0, 12).unwrap();
    let swap = out.cheaper_alternative.swaps.iter().find(|s| s.category == "database").unwrap();
    assert_eq!(service(&d, &swap.to_id).database_engine.as_deref(), Some("Postgres"));
}

#[test]
fn sso_prices_match_the_vendors_own_examples() {
    let d = ds();
    let price = |id: &str, customers: u32, users: u64| estimate_sso(service(&d, id), customers, users).map(|e| (e.plan, e.monthly_usd));
    let usd = |id: &str, customers: u32, users: u64| price(id, customers, users).unwrap().1;
    // workos.com/blog/estimate-sso-scim-costs: 5, 25 and 100 connections with 500 users each.
    assert_eq!([usd("workos", 5, 500), usd("workos", 25, 500), usd("workos", 100, 500)], [625.0, 2_875.0, 8_225.0]);
    assert_eq!(price("workos", 101, 1), None);
    // Clerk's article on SSO cost: $25 + 2 x $75, $25 + 14 x $75 + 35 x $60 and $25 + 14 x $75 + 85 x $60.
    assert_eq!([usd("clerk", 3, 20), usd("clerk", 50, 20), usd("clerk", 100, 20)], [175.0, 3_175.0, 6_175.0]);
    // Supabase's billing example: 60 SSO users on Pro add $0.15. Google's: 10,000 SAML and OIDC users cost $149.25.
    assert_eq!([usd("supabase-auth", 3, 20), usd("firebase-auth", 10, 1_000)], [25.15, 149.25]);
    // AWS: 5,000 SAML and OIDC users cost $74.25 on Cognito.
    assert_eq!(usd("aws-cognito", 5, 1_000), 74.25);
    // Auth0: one connection is free. B2B Essentials includes 3 and Professional 5, then $100 each, up to 30.
    assert_eq!(price("auth0", 1, 500), Some(("Free".into(), 0.0)));
    assert_eq!(price("auth0", 10, 20), Some(("B2B Essentials 500 MAU".into(), 850.0)));
    assert_eq!(price("auth0", 10, 700), Some(("B2B Professional 7,500 MAU".into(), 2_300.0)));
    assert_eq!((price("auth0", 31, 1), price("auth0", 30, 700)), (None, None));
    assert_eq!(usd("better-auth", 500, 500), 0.0);
}

#[test]
fn storage_prices_match_the_vendors_own_examples() {
    let d = ds();
    let get = |id: &str| d.storage.iter().find(|s| s.id == id).unwrap().clone();
    let on = |s: &StorageService, stored_gb: u64, egress_gb: u64, writes: u64, reads: u64| {
        estimate_storage(s, StorageUse { stored_gb, egress_gb, writes, reads }).unwrap()
    };
    let usd = |id: &str, stored: u64, egress: u64, writes: u64, reads: u64| on(&get(id), stored, egress, writes, reads).monthly_usd;

    // Cloudflare: 1,000 GB written once and read 1M times is $18.32. 10M reads a day of 10 GB cost $104.40.
    assert_eq!(usd("cloudflare-r2", 1_000, 1_000_000, 1_000, 1_000_000), 18.32);
    assert_eq!(usd("cloudflare-r2", 10, 1_000, 100_000, 300_000_000), 104.40);
    // "1,000,001 operations are billed as 2 million": one request past the free 10M costs a full million.
    assert_eq!(usd("cloudflare-r2", 10, 0, 0, 10_000_001), 0.36);

    // Google: 50 GB, 10,000 class A, 50,000 class B and 1 GB of traffic cost $1.19 before the free amounts.
    let mut gcs = get("google-cloud-storage");
    let p = &mut gcs.plans[0];
    (p.included_stored_gb, p.included_egress_gb, p.included_writes, p.included_reads) = (0, 0, 0, 0);
    assert_eq!(on(&gcs, 50, 1, 10_000, 50_000).monthly_usd, 1.19);

    // Supabase: 288 GB stored adds $4 to the $25 plan. 300 GB past the cache and 800 GB from it add $4.50 and $16.50.
    assert_eq!(on(&get("supabase-storage"), 288, 0, 0, 0).formula, "$25.00 plan + storage $4.00");
    let mut supabase = get("supabase-storage");
    supabase.plans[1].cached_pct = 0;
    assert_eq!(on(&supabase, 100, 300, 0, 0).formula, "$25.00 plan + traffic $4.50");
    supabase.plans[1].cached_pct = 100;
    assert_eq!(on(&supabase, 100, 800, 0, 0).formula, "$25.00 plan + traffic $16.50");

    // Wasabi: $7.99 per TB of 1,024 GB, so 100 TB cost $799. More downloads than stored data break its policy.
    assert_eq!([usd("wasabi", 1_024, 0, 0, 0), usd("wasabi", 102_400, 19_900, 0, 0).round()], [7.99, 799.0]);
    assert_eq!(estimate_storage(&get("wasabi"), StorageUse { stored_gb: 100, egress_gb: 101, writes: 0, reads: 0 }), None);
    // bunny.net's CDN calculator: 250 GB cost $1.25 on the Volume tier. Its bills start at $1.
    assert_eq!([usd("bunny-storage", 0, 250, 0, 0), usd("bunny-storage", 20, 10, 0, 0)], [1.25, 1.0]);
    // It publishes no price above 50 TB stored.
    let stored = |stored_gb| estimate_storage(&get("bunny-storage"), StorageUse { stored_gb, egress_gb: 0, writes: 0, reads: 0 });
    assert_eq!((stored(50_000).unwrap().monthly_usd, stored(50_001)), (500.0, None));
    // Backblaze: 1 TB stored gives 3 TB of free downloads, then $0.01/GB.
    assert_eq!([usd("backblaze-b2", 1_010, 3_030, 5, 5), usd("backblaze-b2", 1_010, 3_130, 5, 5)], [6.95, 7.95]);
    // Hetzner: 2 TB for a month of 730 hours is $7.99 + 730 x $0.0123.
    assert_eq!(usd("hetzner-object-storage", 2_000, 2_000, 0, 0), round2(7.99 + 730.0 * 0.0123 + 1.20));
    assert_eq!(usd("tigris", 105, 1_000_000, 1_010_000, 1_100_000), 2.0 + 5.0 + 0.5);

    // Vercel: 50 GB, 336,000 advanced operations, 2.5M downloads with 70% cache hits and 350 GB cost $26.93
    // with the CDN requests included. They are $2 per million today, so $5 comes on top.
    let blob = on(&get("vercel-blob"), 50, 350, 336_000, 2_500_000);
    assert_eq!(blob.plan, "Pro, on-demand CDN");
    assert_eq!(blob.formula, "$20.00 plan + storage $1.15 + traffic $23.80 + requests $6.98 - $20.00 usage credit");
    assert_eq!(blob.monthly_usd, round2(26.93 + 5.0));
}

#[test]
fn storage_steps_and_limits() {
    let d = ds();
    let on = |id: &str, stored_gb: u64, egress_gb: u64, reads: u64| {
        estimate_storage(d.storage.iter().find(|s| s.id == id).unwrap(), StorageUse { stored_gb, egress_gb, writes: 0, reads }).unwrap()
    };
    // S3: the first 100 GB of traffic are free, then 10 TB at $0.09 and the next at $0.085.
    assert_eq!(on("amazon-s3", 0, 100, 0).monthly_usd, 0.0);
    assert_eq!(on("amazon-s3", 0, 100 + 10_240 + 1_000, 0).monthly_usd, 921.60 + 85.0);
    assert_eq!(on("amazon-s3", 51_200 + 1_000, 0, 0).monthly_usd, 1_177.60 + 22.0);
    // Google: 10 TiB at $0.12, then $0.11.
    assert_eq!(on("google-cloud-storage", 0, 100 + 10_240 + 1_000, 0).monthly_usd, 1_228.80 + 110.0);
    // Spaces: the fee covers 250 GiB and 1 TiB.
    assert_eq!(on("digitalocean-spaces", 250, 1_024, 5_000_000).monthly_usd, 5.0);
    assert_eq!(on("digitalocean-spaces", 350, 1_124, 0).monthly_usd, 8.0);
    // Supabase Free stops at 1 GB stored; at 70% cache hits its two 5 GB allowances cover 7 GB of traffic.
    assert_eq!([on("supabase-storage", 1, 7, 0).monthly_usd, on("supabase-storage", 2, 7, 0).monthly_usd, on("supabase-storage", 1, 8, 0).monthly_usd], [0.0, 25.0, 25.0]);
    // Vercel: the credit covers small use.
    assert_eq!([on("vercel-blob", 10, 50, 200_000).monthly_usd, on("vercel-blob", 0, 1_000, 0).monthly_usd], [20.0, 68.0]);
    // CloudFront: 1 TB and 10M requests are free, then $0.085/GB and $1 per million. S3 bills the 30% that miss the cache.
    let s3_cdn = |stored, egress, reads| on("amazon-s3-cloudfront", stored, egress, reads);
    assert_eq!(s3_cdn(100, 1_024, 10_000_000).formula, "storage $2.30 + requests $1.20");
    assert_eq!(s3_cdn(0, 1_124, 0).monthly_usd, 8.50);
    // The free TB is part of the first 10 TB: 9 TB at $0.085, 40 TB at $0.080, then $0.060. S3 storage and reads are nothing here.
    let mut metered = d.storage.iter().find(|s| s.id == "amazon-s3-cloudfront").unwrap().clone();
    metered.plans.truncate(1);
    let egress = |egress_gb| estimate_storage(&metered, StorageUse { stored_gb: 0, egress_gb, writes: 0, reads: 0 }).unwrap().monthly_usd;
    assert_eq!([egress(10_240), egress(10_340), egress(51_300)], [783.36, 791.36, round2(783.36 + 3_276.80 + 6.0)]);
    // Its flat plans take over once traffic costs more, and stop at their allowances.
    assert_eq!((s3_cdn(100, 5_000, 1_000_000).plan, s3_cdn(100, 5_000, 1_000_000).monthly_usd), ("CloudFront Pro".into(), 15.0 + 1.15 + 0.12));
    assert_eq!([s3_cdn(1_000, 10_000, 20_000_000).plan, s3_cdn(1_000, 10_000, 200_000_000).plan], ["CloudFront Business", "Pay as you go"]);
    assert_eq!((s3_cdn(5, 100, 0).plan, s3_cdn(5, 100, 0).monthly_usd), ("CloudFront Free".into(), 0.0));
}

#[test]
fn spending_limits_must_be_complete_and_sourced() {
    use tierledge_engine::schema::{SpendControl, SpendLimit};
    let limit = SpendLimit {
        id: "test-vendor".into(),
        name: "Test vendor".into(),
        group: "hosting".into(),
        covers: vec![],
        control: SpendControl::Stops,
        on_by_default: Some(false),
        summary: "Stops.".into(),
        free_plan: None,
        still_billed: None,
        delay: None,
        resume: None,
        setup: Some("Settings".into()),
        promise: None,
        sources: vec!["https://x.test/docs".into()],
        last_verified: "2026-12-25".into(),
    };
    let check = |edit: &dyn Fn(&mut SpendLimit)| {
        let mut d = ds();
        let mut l = limit.clone();
        edit(&mut l);
        d.spend_limits.push(l);
        validate_dataset(&d)
    };
    assert!(check(&|_| {}).is_ok());
    assert!(check(&|l| l.setup = None).is_err());
    assert!(check(&|l| l.on_by_default = None).is_err());
    assert!(check(&|l| l.control = SpendControl::Alerts).is_err());
    assert!(check(&|l| l.sources.clear()).is_err());
    assert!(check(&|l| l.group = "other".into()).is_err());
    assert!(check(&|l| l.covers = vec!["no-such-service".into()]).is_err());
}

#[test]
fn payment_fees_count_surcharges_payouts_and_the_cheapest_plan() {
    let d = ds();
    let fees = |id: &str, sales: u32, price_usd: f64, from_lemon_squeezy: bool| {
        let svc = d.payments.iter().find(|s| s.id == id).unwrap();
        let est = estimate_payments(svc, PaymentUse { sales, price_usd, international_pct: 40.0, subscription_pct: 100.0, from_lemon_squeezy });
        (est.plan, est.fees_usd, est.payout_usd, est.monthly_usd)
    };
    // $2,900 of sales, $1,160 of it with foreign cards.
    let (_, own, payout, _) = fees("lemon-squeezy", 100, 29.0, false);
    assert_eq!((own, payout), (226.9, 0.0)); // 145 + 50 + 17.40 + 14.50
    assert_eq!(fees("stripe-managed-payments", 100, 29.0, false).3, 253.3); // 185.60 + 30 + 17.40 + 20.30
    assert_eq!(fees("stripe-managed-payments", 100, 29.0, true).3, 195.3); // 1.5% instead of 3.5%
    assert_eq!(fees("paddle", 100, 29.0, true).3, 195.0);
    let (plan, own, payout, _) = fees("polar", 100, 29.0, false);
    assert_eq!((plan.as_str(), own, payout), ("Pro", 187.6, 9.03)); // 20 + 110.20 + 40 + 17.40; 2.25 + 0.25% of 2,712.40
    assert_eq!(fees("polar", 10, 29.0, false).0, "Starter");
    assert_eq!(fees("creem", 100, 29.0, false).2, 27.47); // 1% of 2,746.90
    assert_eq!(fees("creem", 10, 29.0, false).2, 7.0); // the least a payout costs
    // A balance of $44.05 a month waits for Creem's $50 minimum, $43.45 for Dodo's $100.
    assert_eq!((fees("creem", 10, 5.0, false).2, fees("dodo-payments", 10, 5.0, false).2), (3.5, 1.67));
    assert_eq!((fees("dodo-payments", 100, 29.0, false).2, fees("dodo-payments", 10, 29.0, false).2), (0.0, 5.0));
}

#[test]
fn public_updates_name_a_record_once_a_day() {
    let first = ds().updates[0].clone();
    assert!(ds().updates.windows(2).all(|w| w[0].date >= w[1].date), "newest first");
    let check = |edit: &dyn Fn(&mut RecordUpdate)| {
        let mut d = ds();
        let mut u = RecordUpdate { date: "2030-01-01".into(), ..first.clone() };
        edit(&mut u);
        d.updates.push(u);
        validate_dataset(&d)
    };
    assert!(check(&|_| {}).is_ok());
    assert!(check(&|u| u.date = first.date.clone()).is_err(), "same record on the same day");
    assert!(check(&|u| u.record_id = "no-such-record".into()).is_err());
    assert!(check(&|u| u.record_id = "openai-gpt-transcribe".into()).is_err(), "a calculator record needs its set");
    for id in ["transcription:openai-gpt-transcribe", "closing_models:openai-realtime-mini", "coming_changes:clerk-directory-sync", "project_rules:vercel", "log_costs:vercel", "sandboxes:e2b", "search_apis:serper", "job_services:inngest", "cron_services:supabase-cron", "coding_plans:grok-build", "copilot"] {
        assert!(check(&|u| u.record_id = id.into()).is_ok(), "{id}");
    }
    assert!(check(&|u| u.before = " ".into()).is_err());
}

#[test]
fn several_projects_follow_each_vendors_rule() {
    use tierledge_engine::pricing::estimate_projects;
    use tierledge_engine::schema::{ProjectBilling, ProjectUse};
    let data = ds();
    let price = |id: &str, u: ProjectUse| {
        let rule = data.project_rules.iter().find(|r| r.service_id == id).expect("rule");
        let svc = data.services.iter().find(|s| s.id == id).expect("service");
        estimate_projects(svc, rule, u).map(|e| (e.tier_ids.join("+"), e.monthly_usd))
    };
    let at = |projects: u32| ProjectUse { projects, mau: 500, db_gb: 0.3, egress_gb: 1.0, awake_hours: 2.0, commercial: false };
    let got = |id: &str, u: ProjectUse| price(id, u).expect("fits");
    // Supabase's own invoice example: 3 projects on Micro are $25 + $30 - $10 = $45. They need more than the 0.5 GB of a free one.
    assert_eq!(got("supabase", at(2)), ("free".into(), 0.0));
    assert_eq!(got("supabase", ProjectUse { db_gb: 0.6, ..at(3) }), ("pro".into(), 45.0));
    // Two small ones can stay free in an organization of their own, next to a paid one.
    assert_eq!((got("supabase", at(3)), got("supabase", at(10)).1), (("free+pro".into(), 25.0), 95.0));
    // Neon: 100 free projects and 20 GB for all of them; at 24 hours a day the free hours do not last.
    assert_eq!(got("neon", at(66)).1, 0.0);
    assert_eq!(got("neon", at(67)).0, "launch");
    assert_eq!(got("neon", ProjectUse { awake_hours: 24.0, ..at(1) }), ("launch".into(), 19.45));
    assert_eq!(got("neon", at(101)).0, "scale");
    // Fly.io stops the free plan at 3 machines, Railway at 1 project.
    assert_eq!((got("flyio", at(3)).0, got("flyio", at(4)).0), ("free".into(), "developer".into()));
    assert_eq!((got("railway", at(1)).0, got("railway", at(2)).0), ("free".into(), "hobby".into()));
    // Commercial projects cannot stay on Vercel Hobby, and one that must not sleep cannot use Eco.
    assert_eq!(got("vercel", ProjectUse { commercial: true, ..at(5) }), ("pro".into(), 20.0));
    // 16 apps share the 1,000 Eco hours. The 17th gets a Basic dyno for $7, the others stay.
    assert_eq!((got("heroku", at(16)), got("heroku", at(17))), (("eco".into(), 5.0), ("eco+basic".into(), 12.0)));
    assert_eq!(got("heroku", ProjectUse { awake_hours: 24.0, ..at(4) }).1, 28.0);
    // Traffic above what one workspace includes is billed once: 10 GB less 5 GB at $0.15. The app that earns money is paid, the others stay free.
    assert_eq!(got("render", ProjectUse { commercial: true, ..at(10) }), ("free+hobby".into(), 7.75));
    assert_eq!(got("render", ProjectUse { awake_hours: 24.0, ..at(10) }), ("hobby".into(), 70.75));
    assert_eq!(got("render", ProjectUse { commercial: true, ..at(1) }), ("hobby".into(), 7.0));
    // 12 apps share Render's 750 free hours. The 13th costs $7, and 13 GB of traffic are 8 GB more than one workspace includes.
    assert_eq!((got("render", at(12)).1, got("render", at(13))), (1.05, ("free+hobby".into(), 8.2)));
    // Above 25 services the workspace needs Pro: $25 once, 18 paid services and 5 GB of traffic at $0.15.
    assert_eq!(got("render", at(30)), ("free+pro".into(), 151.75));
    // 15 apps fit on 8 GB. The 16th gets a small server of its own.
    assert_eq!((got("hetzner", at(15)), got("hetzner", at(16))), (("cpx32".into(), 36.09), ("cpx32+cpx02".into(), 42.68)));
    // Vercel's Pro with on-demand traffic is cheaper than the next CDN tier.
    assert_eq!(got("vercel", at(50)).0, "pro-on-demand");

    let broken = |edit: &dyn Fn(&mut tierledge_engine::schema::ProjectRule)| {
        let mut d = ds();
        edit(&mut d.project_rules[0]);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|r| r.service_id = "nobody".into()));
    assert!(broken(&|r| r.plans[0].tier_id = "nobody".into()));
    assert!(broken(&|r| r.plans[0].billing = ProjectBilling::Hourly));
    assert!(broken(&|r| { r.plans[1].billing = ProjectBilling::Server; r.plans[1].max_projects = 1; r.plans[1].fee_usd = 0.0; }));
    assert!(broken(&|r| r.sources.clear()));
}

#[test]
fn copilot_credits_follow_githubs_tables() {
    use tierledge_engine::pricing::{copilot_task_usd, estimate_copilot};
    use tierledge_engine::schema::CopilotUse;
    let data = ds();
    let c = &data.copilot;
    let model = |id: &str| c.models.iter().find(|m| m.id == id).expect("model");
    let on = |plan: &str, m: &str, u: CopilotUse| estimate_copilot(c, model(m), c.plans.iter().find(|p| p.id == plan).expect("plan"), u);
    // 15 calls with 40,000 tokens, 85% of them cached: 6,000 written, 34,000 read, 600 out.
    let fix = CopilotUse { tasks: 30, calls: 15, input_tokens: 40_000, cached_pct: 85.0, output_tokens: 600, lite: 0, balanced: 4, max: 0 };
    assert!((copilot_task_usd(model("claude-opus-5.6"), fix) - 0.732).abs() < 1e-9);
    // 30 x $0.732 + 4 x $1.50 = $27.96, which is 2,796 credits.
    let business = on("business", "claude-opus-5.6", fix).expect("offered");
    assert_eq!((business.credits_used, business.credits_extra, business.monthly_usd), (2796.0, 896.0, 27.96));
    assert_eq!(on("max", "claude-opus-5.6", fix).expect("offered").monthly_usd, 100.0);
    // Pro does not offer Opus.
    assert!(on("pro", "claude-opus-5.6", fix).is_none());
    // One call without a cache pays the input rate. Haiku 5.5 costs five times as much above 100,000 tokens.
    let one = |input_tokens: u64| CopilotUse { tasks: 1, calls: 1, input_tokens, cached_pct: 0.0, output_tokens: 0, lite: 0, balanced: 0, max: 0 };
    assert!((copilot_task_usd(model("claude-haiku-5.5"), one(100_000)) - 0.01).abs() < 1e-12);
    assert!((copilot_task_usd(model("claude-haiku-5.5"), one(100_001)) - 0.0500005).abs() < 1e-12);
    // Without tasks only the reviews count: 60 Lite reviews use up Pro's 1,500 credits.
    let reviews = CopilotUse { tasks: 0, lite: 61, ..one(0) };
    assert_eq!(on("pro", "gpt-6-luna", reviews).expect("offered").monthly_usd, 10.25);

    let broken = |edit: &dyn Fn(&mut tierledge_engine::schema::CopilotRules)| {
        let mut d = ds();
        edit(&mut d.copilot);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|c| c.models[0].plans = vec!["nobody".into()]));
    assert!(broken(&|c| c.models[0].model_id = Some("nobody".into())));
    assert!(broken(&|c| c.reviews[0].average_usd = 90.0));
    assert!(broken(&|c| c.models[1].long_context_output_per_1m_usd = None));
}

#[test]
fn actions_bills_match_githubs_own_examples() {
    use tierledge_engine::pricing::estimate_actions;
    use tierledge_engine::schema::{ActionsJob, ActionsRules, ActionsUse};
    let data = ds();
    let a = &data.github_actions;
    let plan = |id: &str| a.plans.iter().find(|p| p.id == id).expect("plan");
    let job = |runner: &str, per_run: u32, seconds: u32| ActionsJob { runner: runner.into(), per_run, seconds };
    let month = |runs: u32, jobs: Vec<ActionsJob>, artifact_mb: f64, kept_days: u32| ActionsUse { runs, jobs, artifact_mb, kept_days };
    let on = |id: &str, u: ActionsUse| estimate_actions(a, plan(id), &u);
    // "10 minutes to complete, $0.06 USD is deducted"
    assert_eq!(on("free", month(1, vec![job("actions_linux", 1, 600)], 0.0, 90)).unwrap().compute_usd, 0.06);
    // "3,000 Linux and 2,000 Windows minutes = $38 USD", here on top of the $18 that Team includes
    let team = on("team", month(1000, vec![job("actions_linux", 1, 360), job("actions_windows", 2, 60)], 0.0, 90)).unwrap();
    assert_eq!((team.billed_minutes, team.compute_usd, team.compute_extra_usd), (8000, 56.0, 38.0));
    // "$300 USD covers 50,000 minutes on a standard Linux runner"
    assert_eq!(on("enterprise", month(50_000, vec![job("actions_linux", 1, 60)], 0.0, 90)).unwrap().monthly_usd, 0.0);
    // Every job is rounded up by itself.
    let minutes = |seconds| on("free", month(10, vec![job("actions_linux", 3, seconds)], 0.0, 90)).unwrap().billed_minutes;
    assert_eq!([1, 60, 61, 120, 121].map(minutes), [30, 30, 60, 60, 90]);
    // 300 runs with 10 MB kept 90 days are 9,000 MB. Free includes 500 of them.
    let kept = on("free", month(300, vec![], 10.0, 90)).unwrap();
    assert_eq!((kept.storage_mb, kept.storage_extra_usd), (9000.0, 2.08));
    // Larger runners come with Team and Enterprise only.
    let large = || month(1, vec![job("linux_8_core", 1, 60)], 0.0, 90);
    assert!(on("pro", large()).is_none() && on("team", large()).is_some());

    let broken = |edit: &dyn Fn(&mut ActionsRules)| {
        let mut d = ds();
        edit(&mut d.github_actions);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|r| r.runners[1].id = r.runners[0].id.clone()));
    assert!(broken(&|r| r.runners[0].usd_per_minute = 0.0));
    assert!(broken(&|r| r.runners[0].label = None));
    assert!(broken(&|r| r.plans[0].included_usd = 0.0));
    assert!(broken(&|r| r.artifact_days_max = 30));
}

#[test]
fn log_bills_match_the_vendors_own_examples() {
    use tierledge_engine::pricing::estimate_logs;
    use tierledge_engine::schema::{LogUse, PriceStep};
    let data = ds();
    let bill = |id: &str, u: LogUse| estimate_logs(data.log_costs.iter().find(|r| r.id == id).expect("rule"), u);
    // One million requests of `gb` KB are `gb` GB.
    let logs = |gb: f64| LogUse { requests: 1_000_000, kb_per_request: gb, events_per_request: 2, errors: 0 };
    let usd = |id: &str, u: LogUse| bill(id, u).expect("fits").monthly_usd;
    // Cloudflare's example: 75 GB are $6.25 to receive and $0.75 to keep.
    let cloudflare = bill("cloudflare", logs(75.0)).expect("fits");
    assert_eq!((cloudflare.monthly_usd, cloudflare.formula.as_str()), (7.0, "logs received $6.25 + logs kept $0.75"));
    // Keeping them starts to cost before receiving them does: at about 43 GB.
    assert_eq!((usd("cloudflare", logs(42.0)), usd("cloudflare", logs(50.0))), (0.0, 0.17));
    // Supabase's examples.
    for (gb, cost) in [(19.76, 0.0), (20.24, 0.12), (27.48, 3.74), (41.92, 10.96), (115.06, 47.53)] {
        assert_eq!(usd("supabase", logs(gb)), cost);
    }
    assert_eq!((usd("vercel-plus", logs(1.0)), usd("vercel", logs(900.0))), (2.4, 0.0));
    // Sentry's free plan stops at 5 GB and 5,000 errors, then Team is needed.
    let errors = |errors: u64| LogUse { errors, ..logs(1.0) };
    assert_eq!((bill("sentry", errors(5_000)).expect("fits").plan, bill("sentry", errors(5_001)).expect("fits").plan), ("Developer".into(), "Team".into()));
    // 50,000 errors at $0.0003625 and 100,000 at $0.0002188.
    assert_eq!(usd("sentry", errors(200_000)), 69.01);
    // PostHog: 290 GB at $0.25 and 100 GB at $0.15.
    assert_eq!(usd("posthog", logs(400.0)), 87.5);

    let broken = |edit: &dyn Fn(&mut tierledge_engine::schema::LogRule)| {
        let mut d = ds();
        edit(&mut d.log_costs[0]);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|r| r.service_id = Some("nobody".into())));
    assert!(broken(&|r| r.plans[0].gb_steps.push(PriceStep { up_to: 5, usd: 1.0 })));
    assert!(broken(&|r| r.plans[0].stops_at_included = true));
    assert!(broken(&|r| r.plans[0].kept_days = 0.0));
}

#[test]
fn transcription_bills_match_the_vendors_own_numbers() {
    use tierledge_engine::pricing::estimate_transcription;
    use tierledge_engine::schema::{AudioMode, Timestamps, TranscriptionModel, TranscriptionUse};
    let data = ds();
    let model = |id: &str| data.transcription.iter().find(|m| m.id == id).unwrap_or_else(|| panic!("no model {id}"));
    let audio = |mode, hours| TranscriptionUse { mode, hours, speaker_labels: false, timestamps: Timestamps::None, translate: false };
    let (recorded, live) = (|hours| audio(AudioMode::Recorded, hours), |hours| audio(AudioMode::Live, hours));
    let bill = |id: &str, u| estimate_transcription(model(id), u);

    // Amazon's examples: 2,000,000 minutes are $12,000 as files and $20,000 as a stream.
    let two_million = 2_000_000.0 / 60.0;
    assert_eq!((bill("amazon", recorded(two_million)), bill("amazon-live", live(two_million))), (Some(12_000.0), Some(20_000.0)));
    // Google rounds these to $0.19 and $0.38 an hour.
    assert_eq!((bill("gemini-transcribe", recorded(1.0)), bill("gemini-live", live(1.0))), (Some(0.19), Some(0.38)));
    for (id, usd_in, usd_out) in [("gemini-transcribe", 1.25, 7.5), ("gemini-live", 2.5, 15.0)] {
        assert!((model(id).minute_steps[0].usd - (25.0 * 60.0 * usd_in + 175.0 * usd_out) / 1e6).abs() < 1e-12);
    }
    // 500,000 minutes at $0.016, as many at $0.01, a million at $0.008, the rest at $0.004
    assert_eq!(bill("google-cloud", recorded(50_000.0)), Some(8000.0 + 5000.0 + 8000.0 + 4000.0));
    assert_eq!((bill("elevenlabs", recorded(100.0)), bill("elevenlabs-live", live(100.0))), (Some(20.0), Some(22.0)));
    // $0.011 per 1,000 Neurons, 10,000 of them free each day.
    for (id, neurons) in [("cloudflare-whisper-turbo", 46.63), ("cloudflare-whisper", 41.14), ("cloudflare-nova", 472.73), ("cloudflare-nova-live", 836.36), ("cloudflare-flux", 700.0)] {
        let m = model(id);
        let free_a_day = (10_000.0_f64 / neurons).floor();
        assert_eq!(m.minute_steps[0].up_to, free_a_day as u64 * 30, "{id}");
        assert!((m.minute_steps[1].usd - neurons * 0.011 / 1000.0).abs() < 1e-9, "{id}");
        assert!(m.free.as_ref().is_some_and(|f| f.contains(&format!(" {free_a_day} minutes"))) && m.plan_usd == 5.0, "{id}");
    }
    assert_eq!((bill("cloudflare-whisper-turbo", recorded(107.0)), bill("cloudflare-whisper-turbo", recorded(207.0))), (Some(0.0), Some(8.08)));

    // Nothing that a model cannot do gets a price.
    let needs = |speaker_labels, timestamps, translate| TranscriptionUse { speaker_labels, timestamps, translate, ..recorded(100.0) };
    let fits = |u| -> Vec<&str> { data.transcription.iter().filter(|m| m.closes.is_none() && estimate_transcription(m, u).is_some()).map(|m| m.id.as_str()).collect() };
    assert_eq!(fits(needs(false, Timestamps::None, true)), ["cloudflare-whisper-turbo", "groq-whisper", "assemblyai-universal-2", "assemblyai", "azure-translation", "speechmatics-standard", "speechmatics-enhanced"]);
    // OpenAI and Groq give a translation times for sentences, AssemblyAI none, and we could not read what Speechmatics gives.
    assert_eq!(fits(needs(false, Timestamps::Word, true)), ["cloudflare-whisper-turbo"]);
    assert_eq!(fits(needs(false, Timestamps::Segment, true)), ["cloudflare-whisper-turbo", "groq-whisper", "azure-translation"]);
    assert_eq!((bill("openai-whisper", needs(false, Timestamps::Segment, true)), bill("openai-whisper", needs(false, Timestamps::Word, true)), bill("openai-whisper", needs(false, Timestamps::Word, false))), (Some(36.0), None, Some(36.0)));
    assert_eq!(bill("openai-gpt-transcribe", needs(true, Timestamps::None, false)), None);
    assert_eq!((bill("mistral-mini", needs(true, Timestamps::Segment, false)), bill("mistral-mini", needs(true, Timestamps::Word, false))), (Some(21.0), None));
    let unread = TranscriptionModel { timestamps: None, ..model("amazon").clone() };
    assert_eq!((bill("openai-whisper", live(1.0)), estimate_transcription(&unread, needs(false, Timestamps::Segment, false))), (None, None));
    let paid = TranscriptionModel { speaker_labels_usd_per_minute: Some(0.002), ..model("amazon").clone() };
    assert_eq!(estimate_transcription(&paid, needs(true, Timestamps::Word, false)), Some(48.0));
    // Prices that the vendors give for an hour, with their add-ons: $0.15 + $0.02 + $0.06, $0.75 + $0.65, $0.36.
    assert_eq!(bill("assemblyai-universal-2", needs(true, Timestamps::None, true)), Some(23.0));
    assert_eq!((bill("speechmatics-enhanced", needs(true, Timestamps::None, true)), bill("azure-translation", needs(false, Timestamps::Segment, true))), (Some(140.0), Some(36.0)));
    let labelled = |id: &str| bill(id, TranscriptionUse { speaker_labels: true, ..live(100.0) });
    assert_eq!((labelled("azure-live"), labelled("deepgram-nova-live"), labelled("assemblyai-live"), labelled("google-cloud-live")), (Some(130.0), Some(40.8), Some(42.0), None));
    assert_eq!((bill("speechmatics-linden-live", TranscriptionUse { translate: true, ..live(100.0) }), bill("speechmatics-standard-live", TranscriptionUse { translate: true, ..live(100.0) })), (Some(95.0), Some(110.0)));
    assert_eq!((bill("groq-whisper-turbo", recorded(100.0)), bill("groq-whisper", recorded(100.0)), bill("deepgram-nova", recorded(100.0))), (Some(4.0), Some(11.1), Some(25.8)));

    let broken = |edit: &dyn Fn(&mut Vec<TranscriptionModel>)| {
        let mut d = ds();
        edit(&mut d.transcription);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|m| m[1].id = m[0].id.clone()));
    assert!(broken(&|m| m[0].minute_steps[0].up_to = 60));
    assert!(broken(&|m| m[0].minute_steps[0].usd = 0.0));
    assert!(broken(&|m| m[0].plan_usd = 5.0));
    assert!(broken(&|m| m[0].translation_usd_per_minute = Some(-0.001)));
    assert!(broken(&|m| m[0].translation_timestamps = Some(Timestamps::Word)));
    assert!(broken(&|m| m[1].closes = Some("2027-02-27".into())));
    assert!(broken(&|m| m[0].closes = Some("2027-02-26".into())));
}

#[test]
fn speech_bills_match_the_vendors_own_numbers() {
    use tierledge_engine::pricing::estimate_speech;
    use tierledge_engine::schema::{SpeechModel, SpeechUse};
    let data = ds();
    let model = |id: &str| data.text_to_speech.iter().find(|m| m.id == id).unwrap_or_else(|| panic!("no model {id}"));
    let read = |characters: f64| SpeechUse { characters, characters_per_minute: 800.0, openai_request: false, other_language: false };
    let bill = |id: &str, u| estimate_speech(model(id), u);

    // Amazon's own examples, without its free characters: "A Christmas Carol" has 165,000 and "Huckleberry Finn" 600,000.
    let amazon = |characters| ["polly-standard", "polly-neural", "polly-long-form", "polly-generative"].map(|id| bill(id, read(characters)).unwrap());
    assert_eq!(amazon(165_000.0), [0.66, 2.64, 16.5, 4.95]);
    assert_eq!(amazon(600_000.0), [2.4, 9.6, 60.0, 18.0]);
    // Google gives $0.0045 and $0.003 for 10 seconds of audio, OpenAI a token for every 50 ms. Four characters are a token of text.
    assert!((model("gemini-flash-tts").usd_per_audio_minute - 0.0045 * 6.0).abs() < 1e-12 && (0.0045 * 6.0 - 1500.0 * 18.0 / 1e6_f64).abs() < 1e-12);
    assert!((model("gemini-flash-lite-tts").usd_per_audio_minute - 0.003 * 6.0).abs() < 1e-12);
    assert!((model("openai-realtime-mini").usd_per_audio_minute - 1200.0 * 20.0 / 1e6).abs() < 1e-12);
    assert_eq!((model("gemini-flash-tts").million_character_steps[0].usd, model("openai-realtime-mini").million_character_steps[0].usd), (1.0 / 4.0, (0.6 + 2.4) / 4.0));
    // A million characters at 800 a minute are 1,250 minutes. At half the speed the audio costs twice as much, the text the same.
    let million = read(1e6);
    assert_eq!((bill("openai-realtime-mini", million), bill("gemini-flash-tts", million), bill("gemini-flash-lite-tts", million)), (Some(30.75), Some(34.0), Some(22.75)));
    let slow = SpeechUse { characters_per_minute: 400.0, ..million };
    assert_eq!((bill("openai-realtime-mini", slow), bill("openai-tts-1", slow), bill("openai-tts-1-hd", million)), (Some(60.75), Some(15.0), Some(30.0)));
    // Free characters every month at Google Cloud.
    assert_eq!((bill("google-chirp", million), bill("google-chirp", read(1.5e6)), bill("google-wavenet", read(4e6)), bill("google-wavenet", read(5e6))), (Some(0.0), Some(15.0), Some(0.0), Some(4.0)));
    // $0.011 per 1,000 Neurons, 10,000 of them free each day.
    for (id, neurons) in [("cloudflare-aura-1", 1363.64), ("cloudflare-aura-2", 2727.27)] {
        let m = model(id);
        let free_a_day = (10_000.0 * 1000.0 / neurons as f64).floor() as u64;
        assert_eq!(m.million_character_steps[0].up_to, free_a_day * 30, "{id}");
        assert!((m.million_character_steps[1].usd - neurons * 0.011).abs() < 1e-3 && m.plan_usd == 5.0, "{id}");
    }
    assert_eq!((bill("cloudflare-aura-1", read(219_990.0)), bill("cloudflare-aura-1", read(1_219_990.0))), (Some(0.0), Some(20.0)));

    // Nothing that a model does not do gets a price.
    let fits = |u| -> Vec<&str> { data.text_to_speech.iter().filter(|m| estimate_speech(m, u).is_some()).map(|m| m.id.as_str()).collect() };
    assert_eq!(fits(SpeechUse { openai_request: true, ..million }), ["openai-tts-1", "openai-tts-1-hd", "assemblyai-tts", "groq-orpheus"]);
    assert_eq!(fits(SpeechUse { openai_request: true, other_language: true, ..million }), ["openai-tts-1", "openai-tts-1-hd", "assemblyai-tts"]);
    assert_eq!(bill("deepgram-aura-1", SpeechUse { other_language: true, ..million }), None);

    let broken = |edit: &dyn Fn(&mut Vec<SpeechModel>)| {
        let mut d = ds();
        edit(&mut d.text_to_speech);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|m| m[1].id = m[0].id.clone()));
    assert!(broken(&|m| m[0].million_character_steps[0].up_to = 60));
    assert!(broken(&|m| m[0].million_character_steps[0].usd = 0.0));
    assert!(broken(&|m| m[0].usd_per_audio_minute = -0.1));
    assert!(broken(&|m| m[0].plan_usd = 5.0));
    assert!(broken(&|m| m[0].closes = Some("2027-01-07".into())));
}

#[test]
fn image_bills_match_the_vendors_own_numbers() {
    use tierledge_engine::pricing::estimate_images;
    use tierledge_engine::schema::{ImageModel, ImageUse};
    let data = ds();
    let model = |id: &str| data.image_generation.iter().find(|m| m.id == id).unwrap_or_else(|| panic!("no model {id}"));
    let make = |images: f64| ImageUse { images, size_k: 1, batch: false };
    let bill = |id: &str, u| estimate_images(model(id), u);
    let same = |a: Option<f64>, b: f64| (a.unwrap() - b).abs() < 1e-9;

    // The table in OpenAI's image guide, for 1024 x 1024.
    for (family, prices) in [
        ("2", vec![("low", 0.00588), ("medium", 0.05268), ("high", 0.21072)]),
        ("2.5", vec![("low", 0.00588), ("medium", 0.01317), ("high", 0.05268), ("xhigh", 0.09366), ("max", 0.21072)]),
        ("2.6", vec![("low", 0.02472), ("medium", 0.04347), ("high", 0.05268), ("xhigh", 0.09366), ("max", 0.21072)]),
    ] {
        for (quality, usd) in prices {
            assert!(same(model(&format!("openai-{family}-{quality}")).usd_1k, usd), "{family} {quality}");
        }
    }
    // Google's price page names these amounts, rounded, for 1K, 2K and 4K.
    let google = |id: &str| { let m = model(id); [m.usd_1k, m.usd_2k, m.usd_4k].map(|p| p.map(|usd| (usd * 1000.0).round() / 1000.0)) };
    assert_eq!(google("google-nano-banana-3"), [Some(0.034), Some(0.05), Some(0.113)]);
    assert_eq!(google("google-3.1-flash-image"), [Some(0.067), Some(0.101), Some(0.151)]);
    assert_eq!(google("google-3-pro-image"), [Some(0.134), Some(0.134), Some(0.24)]);
    assert_eq!(google("google-2.5-flash-image"), [Some(0.039), None, None]);

    let thousand = make(1000.0);
    let batch = ImageUse { batch: true, ..thousand };
    assert_eq!((bill("openai-2.6-medium", thousand), bill("openai-2.5-low", thousand), bill("google-nano-banana-3", thousand)), (Some(43.47), Some(5.88), Some(33.6)));
    // Half price for waiting, and the full price where nobody sells it for less.
    assert_eq!((bill("google-nano-banana-3", batch), bill("openai-2.5-low", batch), bill("openai-2.6-medium", batch)), (Some(16.8), Some(2.94), Some(43.47)));
    // Nothing for a size that the model does not make.
    let wide = ImageUse { size_k: 4, ..thousand };
    assert_eq!((bill("google-3.1-flash-lite-image", wide), bill("cloudflare-flux-2-klein-4b", wide), bill("google-nano-banana-3", wide)), (None, None, Some(113.4)));
    assert_eq!(bill("google-nano-banana-3", ImageUse { size_k: 3, ..thousand }), None);
    // Cloudflare: 10,000 Neurons a day make 95 pictures of 104.2 Neurons, 2,850 in 30 days. Then the $5 plan.
    assert_eq!((bill("cloudflare-flux-2-klein-4b", make(2850.0)), bill("cloudflare-flux-2-klein-4b", make(12_850.0))), (Some(0.0), Some(16.46)));

    // 3840 x 2160 is about 8 megapixels, which FLUX 3.1 bills as its 2.5K size and FLUX 3 as 4K.
    assert_eq!((model("bfl-flux-3.1-fast").usd_4k, model("bfl-flux-3.1-quality").usd_4k, model("bfl-flux-3").usd_4k), (Some(0.066), Some(0.13), Some(0.607)));
    // Black Forest Labs adds each further megapixel to the first one. Recraft's Pro model makes nothing below 2K.
    assert!(same(model("bfl-flux-2-klein-4b").usd_2k, 0.017));
    assert_eq!((bill("recraft-4.1-pro", thousand), bill("recraft-4.1-pro", ImageUse { size_k: 2, ..thousand })), (None, Some(210.0)));

    let broken = |edit: &dyn Fn(&mut Vec<ImageModel>)| {
        let mut d = ds();
        edit(&mut d.image_generation);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|m| m[1].id = m[0].id.clone()));
    assert!(broken(&|m| m[0].api_names.clear()));
    assert!(broken(&|m| (m[0].usd_1k, m[0].usd_2k, m[0].usd_4k) = (None, None, None)));
    assert!(broken(&|m| m[0].usd_2k = Some(0.0)));
    assert!(broken(&|m| m[0].plan_usd = 5.0));
    assert!(broken(&|m| m[0].batch_discount_pct = Some(100.0)));
    assert!(broken(&|m| m[0].closes = Some("2027-02-10".into())));
}

#[test]
fn embedding_bills_match_the_vendors_own_numbers() {
    use tierledge_engine::pricing::estimate_embeddings;
    use tierledge_engine::schema::{EmbeddingModel, EmbeddingUse};
    let data = ds();
    let model = |id: &str| data.embeddings.iter().find(|m| m.id == id).unwrap_or_else(|| panic!("no model {id}"));
    let bill = |id: &str, tokens_once: f64, tokens_per_month: f64, batch: bool| {
        let e = estimate_embeddings(model(id), EmbeddingUse { tokens_once, tokens_per_month, batch });
        (e.once_usd, e.monthly_usd)
    };

    // OpenAI's embedding guide: pages of 800 tokens for a dollar.
    for (id, pages) in [("openai-3-small", 62_500.0), ("openai-3-large", 9_615.0), ("openai-ada-002", 12_500.0)] {
        assert_eq!((1e6 / model(id).usd_per_1m_tokens / 800.0_f64).floor(), pages, "{id}");
    }
    assert_eq!(bill("openai-3-small", 5e8, 5e6, false), (10.0, 0.1));
    // Batch halves the first load only. Cloudflare has no such price.
    assert_eq!((bill("openai-3-small", 5e8, 5e6, true), bill("cloudflare-bge-m3", 5e8, 0.0, true)), ((5.0, 0.1), bill("cloudflare-bge-m3", 5e8, 0.0, false)));
    // Cloudflare: 1,075 Neurons for a million tokens, 10,000 Neurons a day free, then the $5 plan.
    assert_eq!(bill("cloudflare-bge-m3", 9_302_325.0, 279_069_767.0, false), (0.0, 0.0));
    assert_eq!(bill("cloudflare-bge-m3", 109_302_326.0, 379_069_768.0, false), (6.18, 6.18));
    // Voyage: 200 million tokens free once. The batch price is 33% lower and leaves them out, so it can cost more.
    assert_eq!((bill("voyage-4", 2e8, 1e6, false), bill("voyage-4", 2e8, 1e6, true)), ((0.0, 0.06), (0.0, 0.06)));
    assert_eq!((bill("voyage-4-large", 1e9, 0.0, false).0, bill("voyage-4-large", 1e9, 0.0, true).0), (96.0, 80.4));

    let broken = |edit: &dyn Fn(&mut Vec<EmbeddingModel>)| {
        let mut d = ds();
        edit(&mut d.embeddings);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|m| m[1].id = m[0].id.clone()));
    assert!(broken(&|m| m[0].usd_per_1m_tokens = 0.0));
    assert!(broken(&|m| m[0].dimensions = 0));
    assert!(broken(&|m| m[0].plan_usd = 5.0));
    assert!(broken(&|m| m[0].batch_discount_pct = Some(0.0)));
    assert!(broken(&|m| m[0].free_tokens_once = -1.0));
    assert!(broken(&|m| m[0].closes = Some("2028-05-14".into())));
}

#[test]
fn open_models_cost_what_each_host_lists() {
    use tierledge_engine::pricing::estimate_hosted;
    use tierledge_engine::schema::{HostedPrice, HostedUse, ModelHost};
    let data = ds();
    let price = |host: &str, model: &str| data.model_hosts.iter().find(|h| h.id == host).and_then(|h| h.prices.iter().find(|p| p.model == model)).unwrap_or_else(|| panic!("no {model} on {host}"));
    let chatbot = HostedUse { requests_per_day: 1000.0, input_tokens: 1500.0, output_tokens: 300.0, cache_pct: 50.0 };
    // 45 million tokens in, half of them repeated, and 9 million out.
    assert_eq!(estimate_hosted(price("deepinfra", "gpt-oss-120b"), chatbot), 2.78);
    assert_eq!(estimate_hosted(price("fireworks", "gpt-oss-120b"), chatbot), 9.11);
    // Cerebras bills repeated input like new input.
    assert_eq!(estimate_hosted(price("cerebras", "gpt-oss-120b"), chatbot), 22.5);
    assert_eq!(estimate_hosted(price("moonshot", "kimi-k3.1-pro"), chatbot), 139.5);

    // MiniMax bills the whole request at higher rates above 512,000 input tokens.
    let long = |input_tokens: f64| estimate_hosted(price("minimax", "minimax-m3"), HostedUse { requests_per_day: 1000.0, input_tokens, output_tokens: 1000.0, cache_pct: 0.0 });
    assert_eq!(long(512_000.0), 4644.0);
    assert_eq!(long(600_000.0), 10_872.0);

    // DeepSeek's own prices are in two files: at peak hours here and in models.json, and half at all other hours.
    let deepseek = data.model_hosts.iter().find(|h| h.id == "deepseek").unwrap();
    for (model, id) in [("deepseek-v4.1-flash-1214", "deepseek/deepseek-v4.1-flash"), ("deepseek-v4-pro-0813", "deepseek/deepseek-v4-pro")] {
        let llm = data.models.iter().find(|m| m.id == id).unwrap();
        let at = |when: &str| deepseek.prices.iter().find(|p| p.model == model && p.when.as_deref() == Some(when)).unwrap();
        let rates = |p: &HostedPrice| [p.input_per_1m_usd, p.cached_input_per_1m_usd.unwrap(), p.output_per_1m_usd];
        assert_eq!(rates(at("Peak hours")), [llm.input_per_1m_usd, llm.cached_input_per_1m_usd, llm.output_per_1m_usd], "{model}");
        assert_eq!(rates(at("Other hours")).map(|usd| usd * 2.0), rates(at("Peak hours")), "{model}");
    }

    let broken = |edit: &dyn Fn(&mut Vec<ModelHost>)| {
        let mut d = ds();
        edit(&mut d.model_hosts);
        validate_dataset(&d).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|h| h[1].id = h[0].id.clone()));
    assert!(broken(&|h| h[0].prices[1].model = h[0].prices[0].model.clone()));
    assert!(broken(&|h| h[0].prices[0].model = "kimi-k9".into()));
    assert!(broken(&|h| h[0].prices[0].cached_input_per_1m_usd = Some(2.5)));
    assert!(broken(&|h| h[0].prices[0].output_per_1m_usd = 0.0));
    assert!(broken(&|h| h[0].makes = Some("Nobody".into())));
    assert!(broken(&|h| h[0].sources.clear()));
    assert!(broken(&|h| h[0].free_models = vec!["kimi-k3".into()]));
    assert!(broken(&|h| h[0].prices[0].cached_at_most = true));
    // A model that nobody sells has no price to show.
    assert!(broken(&|h| h.iter_mut().for_each(|h| h.prices.retain(|p| p.model != "llama-3.1-8b"))));
}

#[test]
fn vector_bills_match_the_vendors_own_numbers() {
    use tierledge_engine::pricing::estimate_vectors;
    use tierledge_engine::schema::{VectorPlan, VectorStore, VectorUnit, VectorUse};
    let data = ds();
    let store = |id: &str| data.vector_stores.iter().find(|s| s.id == id).unwrap_or_else(|| panic!("no store {id}"));
    let index = |vectors: f64, dimensions: u32, searches: f64| VectorUse { vectors, dimensions, text_bytes: 0.0, searches, new_vectors: 0.0 };
    let bill = |id: &str, u: VectorUse| estimate_vectors(store(id), u);
    let usd = |id: &str, u: VectorUse| bill(id, u).map(|e| e.monthly_usd);
    let plan = |id: &str, u: VectorUse| bill(id, u).map(|e| e.plan);

    // Cloudflare's own examples, which leave out the plan and what it includes ($0.50 for searches, $0.005 for storage).
    let mut bare = store("cloudflare-vectorize").clone();
    bare.plans.remove(0);
    bare.plans[0].base_usd = 0.0;
    for m in &mut bare.plans[0].meters {
        m.steps.remove(0);
    }
    for (vectors, dimensions, searches, expected) in [(5_000.0, 384, 10_000.0, 0.06), (25_000.0, 768, 50_000.0, 0.59), (50_000.0, 768, 200_000.0, 1.94), (250_000.0, 768, 500_000.0, 5.86), (500_000.0, 1536, 1_000_000.0, 23.42)] {
        assert_eq!(estimate_vectors(&bare, index(vectors, dimensions, searches)).unwrap().monthly_usd, expected);
    }
    assert_eq!(usd("cloudflare-vectorize", index(500_000.0, 1536, 1_000_000.0)), Some(27.92));
    assert_eq!((plan("cloudflare-vectorize", index(3_255.0, 1536, 1_000.0)), usd("cloudflare-vectorize", index(3_256.0, 1536, 1_000.0))), (Some("Workers Free".into()), Some(5.0)));
    assert_eq!(plan("cloudflare-vectorize", index(10.0, 3072, 1.0)), None);

    let mut filterable = store("aws-s3-vectors").clone();
    filterable.scan.without_text = false;
    // AWS, first example: 40 indexes of 250,000 vectors, 5.17 KB each for a search, a million searches: $2.50 + $1.93 + $1.44.
    let aws = VectorUse { text_bytes: 1.17 * 1024.0, ..index(250_000.0, 1024, 1_000_000.0) };
    assert!(estimate_vectors(&filterable, aws).unwrap().formula.ends_with("searches $5.87"));
    // Second example, one index: 10 million searches of 12.5 million vectors, $19.26 + $953.36 + $48.15 + $25.00. AWS prints $48.26 for the third.
    let aws = VectorUse { text_bytes: 1.17 * 1024.0, ..index(12_500_000.0, 1024, 10_000_000.0) };
    assert!(estimate_vectors(&filterable, aws).unwrap().formula.ends_with("searches $1045.77"));
    // Text that is not filterable is stored but not searched.
    assert_eq!(bill("aws-s3-vectors", VectorUse { text_bytes: 5000.0, ..aws }).unwrap().formula.split("searches").nth(1), bill("aws-s3-vectors", index(12_500_000.0, 1024, 10_000_000.0)).unwrap().formula.split("searches").nth(1));

    // Turbopuffer: a search counts at least 1.28 GB. Of 200 GB it counts 32 + 0.2 x 96 + 0.04 x 72 = 54.08.
    let mut open = store("turbopuffer").clone();
    open.plans[0].minimum_usd = 0.0;
    let search = |vectors: f64| estimate_vectors(&open, index(vectors, 1000, 1e9)).unwrap().formula;
    assert!(search(10.0).ends_with("searches $1280.00"));
    assert!(search(50_000_000.0).ends_with("searches $54080.00"));
    assert_eq!((usd("turbopuffer", index(10.0, 1000, 1.0)), bill("turbopuffer", index(10.0, 1000, 1.0)).unwrap().formula), (Some(16.0), "minimum $16.00".into()));

    // Pinecone: a search uses a read unit for each GB, at least 0.25. A million fit into Starter, so 4 million small searches do.
    assert_eq!((plan("pinecone", index(1_000.0, 1000, 4e6)), plan("pinecone", index(1_000.0, 1000, 4.1e6))), (Some("Starter".into()), Some("Builder".into())));
    assert_eq!(bill("pinecone", index(5_000_000.0, 1000, 1e6)).unwrap().formula, "storage $6.60 + searches $320.00");
    assert_eq!(usd("pinecone", index(3_000_000.0, 1000, 1e5)), Some(50.0));

    // Upstash: $0.40 for 100,000 requests and $0.25 a GB, or $60 for up to a million requests a day.
    assert_eq!((plan("upstash-vector", index(130_208.0, 1536, 300_000.0)), usd("upstash-vector", index(1_000_000.0, 1000, 100_000.0))), (Some("Free".into()), Some(1.4)));
    assert_eq!((plan("upstash-vector", index(1_000_000.0, 1000, 2e7)), plan("upstash-vector", index(2_000_001.0, 1000, 1.0))), (Some("Fixed".into()), None));
    // Its limit of 1 GB is for the text alone.
    let text = |text_bytes: f64| plan("upstash-vector", VectorUse { text_bytes, ..index(500_000.0, 384, 1.0) });
    assert_eq!((text(2000.0), text(2001.0)), (Some("Free".into()), Some("Pay as you go".into())));

    // Supabase: the servers cost what the service record says, and longer vectors need the row of the next length.
    let pro = data.services.iter().find(|s| s.id == "supabase").unwrap().tiers.iter().find(|t| t.name == "Pro").unwrap();
    let supabase = &store("supabase-pgvector").plans[0];
    assert_eq!(supabase.base_usd, pro.base_usd);
    let sizes: Vec<(f64, f64)> = [(pro.db_memory_gb, 0.0)].into_iter().chain(pro.db_sizes.iter().map(|d| (d.memory_gb, d.extra_usd))).collect();
    assert_eq!(supabase.servers.iter().map(|s| (s.memory_gb, s.extra_usd)).collect::<Vec<_>>(), sizes);
    let server = |vectors: f64, dimensions: u32| plan("supabase-pgvector", index(vectors, dimensions, 1.0));
    assert_eq!((server(100_000.0, 384), server(100_000.0, 768), server(100_000.0, 1024)), (Some("Pro, Micro server".into()), Some("Pro, Small server".into()), Some("Pro, Medium server".into())));
    assert_eq!((usd("supabase-pgvector", index(1_000_000.0, 1536, 1.0)), server(1_000_001.0, 384), server(1.0, 3072)), (Some(425.0), None, None));

    let broken = |edit: &dyn Fn(&mut Vec<VectorStore>)| {
        let mut d = ds();
        edit(&mut d.vector_stores);
        validate_dataset(&d).is_err()
    };
    let paid = |edit: &dyn Fn(&mut VectorPlan)| broken(&|s| edit(&mut s[0].plans[1]));
    assert!(!broken(&|_| {}));
    assert!(broken(&|s| s[1].id = s[0].id.clone()));
    assert!(broken(&|s| s[0].sources.clear()));
    assert!(broken(&|s| s[2].scan.steps.swap(0, 1)));
    assert!(broken(&|s| s[2].scan.steps[0].share = 2.0));
    assert!(paid(&|p| p.base_usd = -1.0));
    assert!(paid(&|p| p.meters[0].steps.reverse()));
    assert!(paid(&|p| p.meters[0].limit = Some(0.0)));
    assert!(broken(&|s| s[5].plans[0].servers.swap(0, 1)));
    assert!(broken(&|s| s[5].plans[0].servers[0].holds.reverse()));
    assert_eq!(supabase.meters[0].unit, VectorUnit::StoredGb);
}

#[test]
fn sandbox_bills_match_the_vendors_own_examples() {
    use tierledge_engine::pricing::estimate_sandbox;
    use tierledge_engine::schema::{Sandbox, SandboxUse};
    let data = ds();
    let vendor = |id: &str| data.sandboxes.iter().find(|b| b.id == id).unwrap_or_else(|| panic!("no sandbox {id}"));
    let runs = |sessions: f64, minutes: f64, vcpu: f64, memory_gb: f64, cpu_pct: f64, memory_pct: f64| SandboxUse { sessions, minutes, vcpu, memory_gb, cpu_pct, memory_pct, open: 1.0 };
    let bill = |b: &Sandbox, u: SandboxUse| estimate_sandbox(b, u).unwrap();
    let near = |a: f64, b: f64| assert!((a - b).abs() < 0.00006, "{a} is not {b}");

    // Vercel's four examples, each with the CPU at work 10% of the time.
    for (minutes, vcpu, expected) in [(2.0, 1.0, 0.0018), (5.0, 2.0, 0.0092), (30.0, 4.0, 0.1104), (120.0, 8.0, 0.8832)] {
        let hour = bill(vendor("vercel-sandbox"), runs(10_000.0, minutes, vcpu, vcpu * 2.0, 10.0, 50.0)).hour_usd;
        near(hour * minutes / 60.0, expected);
    }
    // Hobby ends at 5 CPU hours, at 45 minutes a run, and with the 11th sandbox at a time.
    let hobby = |u: SandboxUse| bill(vendor("vercel-sandbox"), u).plan;
    let small = runs(300.0, 10.0, 1.0, 2.0, 10.0, 50.0);
    assert_eq!((hobby(small), hobby(SandboxUse { sessions: 301.0, ..small }), hobby(SandboxUse { sessions: 1.0, minutes: 46.0, ..small }), hobby(SandboxUse { open: 11.0, ..small })), ("Hobby".into(), "Pro".into(), "Pro".into(), "Pro".into()));

    // Fly.io: a 4-hour session with 30% of 2 CPUs and 1.5 GB is $0.09 + $0.13, and 5 GB of hot storage $0.01.
    let mut sprites = vendor("fly-sprites").clone();
    assert_eq!(bill(&sprites, runs(1.0, 240.0, 2.0, 8.0, 30.0, 18.75)).plan, "Free");
    sprites.plans.retain(|p| p.name == "Developer");
    assert_eq!(bill(&sprites, runs(1.0, 240.0, 2.0, 8.0, 30.0, 18.75)).formula, "CPU $0.09 + memory $0.13 + disk $0.01");
    // 30 hours with 10% of 2 CPUs and 1 GB: $0.23 + $0.66.
    assert!(bill(&sprites, runs(1.0, 1800.0, 2.0, 4.0, 10.0, 25.0)).formula.starts_with("CPU $0.23 + memory $0.66"));

    // Railway: 50 tasks of 20 minutes with 1 GB and 30% of one vCPU cost "about 75 cents".
    let railway = bill(vendor("railway-sandboxes"), runs(50.0, 20.0, 1.0, 2.0, 30.0, 50.0));
    assert_eq!((railway.plan.as_str(), railway.monthly_usd, railway.formula.as_str()), ("Free", 0.0, "CPU $0.28 + memory $0.46, less $0.74 included"));

    // AWS, 100 developers with 2.5 hours on 20 days: $1,103.38 for the compute and $6.20 for the starts. A quarter of the time at the peak.
    let aws = bill(vendor("aws-lambda-microvms"), runs(2_000.0, 150.0, 4.0, 8.0, 25.0, 43.75));
    assert_eq!((aws.monthly_usd, aws.formula.ends_with("starts $6.20")), (1109.58, true));
    // 10,000 jobs of 10 minutes, a tenth of it at 16 vCPU and 32 GB: $1,092.87 and $31.
    assert_eq!(bill(vendor("aws-lambda-microvms"), runs(10_000.0, 10.0, 16.0, 32.0, 10.0, 32.5)).monthly_usd, 1123.87);
    // AgentCore: 30,000 runs of 2 minutes that wait 60% of the time.
    assert_eq!(bill(vendor("aws-agentcore"), runs(30_000.0, 2.0, 2.0, 4.0, 40.0, 100.0)).monthly_usd, 109.40);

    // DigitalOcean's own hourly prices, without the disk. The price table leaves 4 vCPU out, the list of sizes has it: 4 x $0.022 + 8 x $0.0085.
    let bare = |id: &str| {
        let mut b = vendor(id).clone();
        b.disk.usd_per_gb = 0.0;
        b
    };
    for (vcpu, memory_gb, expected) in [(1.0, 2.0, 0.039), (2.0, 4.0, 0.078), (4.0, 8.0, 0.156), (8.0, 16.0, 0.312), (16.0, 32.0, 0.624)] {
        near(bill(&bare("do-microvms"), runs(1.0, 60.0, vcpu, memory_gb, 0.0, 0.0)).hour_usd, expected);
    }
    for (vcpu, memory_gb, expected) in [(1.0, 1.0, 0.0535), (2.0, 4.0, 0.126), (4.0, 8.0, 0.252), (16.0, 32.0, 1.008)] {
        near(bill(&bare("do-harness-runtime"), runs(1.0, 60.0, vcpu, memory_gb, 100.0, 0.0)).hour_usd, expected);
    }

    // Upstash: 100% of 2 cores for an hour is $0.20, 10% of one core $0.01.
    let mut upstash = bare("upstash-box");
    upstash.plans.retain(|p| p.name == "Pay as you go");
    near(bill(&upstash, runs(1.0, 60.0, 2.0, 4.0, 100.0, 50.0)).hour_usd, 0.2);
    near(bill(&upstash, runs(1.0, 60.0, 1.0, 1.0, 10.0, 50.0)).hour_usd, 0.01);
    assert_eq!(bill(vendor("upstash-box"), runs(1.0, 43_800.0, 2.0, 4.0, 100.0, 100.0)).monthly_usd, 8.10);

    // Modal: a default sandbox that does nothing costs $0.0207 an hour.
    near(bill(vendor("modal"), runs(1.0, 60.0, 2.0, 4.0, 0.0, 0.0)).hour_usd, 0.0207);
    // Cloudflare Workers Paid: the first 375 vCPU-minutes, 25 GiB-hours and 200 GB-hours are in the $5.
    assert_eq!(bill(vendor("cloudflare-sandbox"), runs(25.0, 15.0, 1.0, 4.0, 100.0, 50.0)).monthly_usd, 5.0);

    // E2B and Daytona bill the whole size at the same rates. What differs is how many may run.
    let whole = runs(1_000.0, 10.0, 2.0, 4.0, 0.0, 0.0);
    assert_eq!((bill(vendor("e2b"), whole).monthly_usd, bill(vendor("daytona"), whole).monthly_usd), (27.6, 27.6));
    assert_eq!((bill(vendor("daytona"), SandboxUse { open: 2.0, ..whole }).plan, bill(vendor("daytona"), SandboxUse { open: 3.0, ..whole }).plan), ("Tier 1".into(), "Tier 2".into()));
    // Above 250 vCPU or 500 GB, Daytona wants $2,000 every 30 days.
    let daytona = |open: f64, sessions: f64| estimate_sandbox(vendor("daytona"), SandboxUse { open, sessions, ..whole }).map(|e| (e.plan, e.monthly_usd));
    assert_eq!((daytona(125.0, 1_000.0), daytona(126.0, 1_000.0), daytona(126.0, 100_000.0), daytona(251.0, 1_000.0)), (Some(("Tier 3".into(), 27.6)), Some(("Tier 4".into(), 2_000.0)), Some(("Tier 4".into(), 2_760.0)), None));
    assert_eq!((bill(vendor("e2b"), SandboxUse { open: 11.0, ..whole }).monthly_usd, bill(vendor("e2b"), SandboxUse { minutes: 61.0, ..whole }).plan), (177.6, "Pro".into()));
    assert!(estimate_sandbox(vendor("e2b"), SandboxUse { open: 1101.0, ..whole }).is_none());
    // 10,000 runs of a day each are 329 at the same time, whatever was asked for.
    assert_eq!(bill(vendor("e2b"), SandboxUse { sessions: 10_000.0, minutes: 1440.0, ..whole }).plan, "Pro+");

    // OpenAI: 20 minutes with 4 GB are $0.12, a single minute counts as five. Anthropic: 1,550 hours are free, then $0.05.
    let tool = |id: &str, sessions: f64, minutes: f64, memory_gb: f64| bill(vendor(id), runs(sessions, minutes, 1.0, memory_gb, 20.0, 50.0)).monthly_usd;
    assert_eq!((tool("openai-containers", 1.0, 20.0, 4.0), tool("openai-containers", 1.0, 1.0, 4.0), tool("openai-containers", 1.0, 20.0, 5.0)), (0.12, 0.03, 0.48));
    assert_eq!((tool("claude-code-execution", 1_550.0, 60.0, 4.0), tool("claude-code-execution", 1_551.0, 60.0, 4.0), tool("claude-code-execution", 18_612.0, 1.0, 4.0)), (0.0, 0.05, 0.05));
    assert!(estimate_sandbox(vendor("claude-code-execution"), runs(1.0, 5.0, 2.0, 4.0, 0.0, 0.0)).is_none());
}

#[test]
fn sandbox_records_are_checked() {
    use tierledge_engine::loader::validate_dataset;
    use tierledge_engine::schema::Sandbox;
    let broken = |change: &dyn Fn(&mut Vec<Sandbox>)| {
        let mut data = ds();
        change(&mut data.sandboxes);
        validate_dataset(&data).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|b| b[1].id = b[0].id.clone()));
    assert!(broken(&|b| b[0].cpu.kept_share = 1.5));
    assert!(broken(&|b| b[0].cpu.usd_per_hour = 0.0));
    assert!(broken(&|b| b[0].disk.hours = 0.0));
    assert!(broken(&|b| b[0].plans[0].max_open = Some(0.0)));
    assert!(broken(&|b| b.iter_mut().find(|b| b.id == "upstash-box").unwrap().plans[2].sizes.reverse()));
}

#[test]
fn search_bills_match_the_vendors_own_numbers() {
    use tierledge_engine::pricing::estimate_search;
    use tierledge_engine::schema::SearchUse;
    let data = ds();
    let find = |id: &str| data.search_apis.iter().find(|a| a.id == id).unwrap_or_else(|| panic!("no search API {id}"));
    let bill = |id: &str, searches: f64| estimate_search(find(id), SearchUse { searches });
    let usd = |id: &str, searches: f64| bill(id, searches).unwrap().monthly_usd;
    let plan = |id: &str, searches: f64| bill(id, searches).unwrap().plan;

    // Exa: "$10 in credits (up to 2,500 Lite searches)".
    assert_eq!((plan("exa-lite", 2_500.0).as_str(), usd("exa-lite", 2_500.0)), ("Starter", 0.0));
    assert_eq!((plan("exa-lite", 12_500.0).as_str(), usd("exa-lite", 12_500.0)), ("Developer", 40.0));
    // Brave: $5 for 1,000 requests, and $5 of credit each month.
    assert_eq!((usd("brave-search", 1_000.0), usd("brave-search", 1_001.0), usd("brave-search", 100_000.0)), (0.0, 0.01, 495.0));
    // Tavily: 1,000 free credits, then $0.008 each. Advanced takes two.
    assert_eq!((usd("tavily-basic", 1_000.0), usd("tavily-basic", 2_000.0), usd("tavily-advanced", 1_000.0)), (0.0, 8.0, 8.0));
    assert_eq!((plan("tavily-basic", 100_000.0).as_str(), usd("tavily-basic", 100_000.0)), ("Growth", 500.0));
    assert_eq!((plan("tavily-advanced", 50_000.0).as_str(), usd("tavily-advanced", 50_000.0)), ("Growth", 500.0));
    // Firecrawl: two credits a search, so Hobby's 15,000 credits are 7,500 searches. 3,000 more credits cost $5.
    assert_eq!((plan("firecrawl", 500.0).as_str(), usd("firecrawl", 500.0)), ("Free", 0.0));
    assert_eq!((plan("firecrawl", 7_500.0).as_str(), usd("firecrawl", 7_500.0), usd("firecrawl", 9_000.0)), ("Hobby", 19.0, 24.0));
    // Serper's smallest pack is 50,000 searches for $50 and lasts six months.
    assert_eq!((usd("serper", 0.0), usd("serper", 1.0), usd("serper", 25_000.0), usd("serper", 50_000.0)), (0.0, 8.33, 25.0, 50.0));
    assert_eq!(bill("serper", 10_000.0).unwrap().formula, "$50.00 every 5 months");
    // Two Developer plans or one Production plan for $150: the one with more searches.
    assert_eq!((plan("serpapi", 10_000.0).as_str(), usd("serpapi", 10_000.0)), ("Production", 150.0));
    assert_eq!((plan("serpapi", 6_000.0).as_str(), usd("serpapi", 6_000.0)), ("Developer", 90.0));
    // Google: 100 a day are free, $5 for 1,000, and at most 10,000 a day.
    assert_eq!((usd("google-custom-search", 3_000.0), usd("google-custom-search", 4_000.0), usd("google-custom-search", 300_000.0)), (0.0, 5.0, 1_485.0));
    assert_eq!(bill("google-custom-search", 300_001.0), None);
    // Gemini: 5,000 free searches a month, then $14 for 1,000.
    assert_eq!((usd("gemini-grounding", 5_000.0), usd("gemini-grounding", 6_000.0)), (0.0, 14.0));
    // Cloudflare: $0.25 for 1,000 and 5% on the credits.
    assert_eq!(usd("cloudflare-ceramic", 400_000.0), 105.0);
}

#[test]
fn search_records_are_checked() {
    use tierledge_engine::loader::validate_dataset;
    use tierledge_engine::schema::SearchApi;
    let broken = |change: &dyn Fn(&mut Vec<SearchApi>)| {
        let mut data = ds();
        change(&mut data.search_apis);
        validate_dataset(&data).is_err()
    };
    let at = |a: &[SearchApi], id: &str| a.iter().position(|a| a.id == id).unwrap();
    assert!(!broken(&|_| {}));
    assert!(broken(&|a| a[1].id = a[0].id.clone()));
    assert!(broken(&|a| a[0].returns.clear()));
    assert!(broken(&|a| a[0].plans[0].extra.as_mut().unwrap().searches = 0.0));
    assert!(broken(&|a| a[0].plans[0].extra = None));
    assert!(broken(&|a| { let i = at(a, "serper"); a[i].plans[0].searches = 0.0 }));
    assert!(broken(&|a| { let i = at(a, "serper"); a[i].plans[0].months = 0.5 }));
    assert!(broken(&|a| a[0].closes = Some("soon".into())));
}

#[test]
fn an_agent_pays_again_for_what_it_already_said() {
    use tierledge_engine::pricing::estimate_agent;
    use tierledge_engine::schema::{AgentUse, CacheRules};
    let mut model = ds().models.into_iter().find(|m| m.id == "openai/gpt-6.2-sol").unwrap();
    (model.input_per_1m_usd, model.cached_input_per_1m_usd, model.cache_write_per_1m_usd, model.output_per_1m_usd) = (2.0, 0.2, Some(2.5), 10.0);
    model.long_context_threshold_tokens = None;
    model.cache_rules = None;
    let task = AgentUse { tasks: 1000.0, steps: 3, start_tokens: 10_000.0, result_tokens: 1_000.0, output_tokens: 500.0, cached: false };

    // Prompts of 10,000, 11,500 and 13,000 tokens at $2, and 1,500 written at $10: 6.9 + 1.5 cents.
    let plain = estimate_agent(&model, task);
    assert_eq!((plain.input_tokens, plain.cached_tokens, plain.longest_prompt), (34_500.0, 0.0, 13_000.0));
    assert_eq!((plain.task_usd, plain.monthly_usd), (0.084, 84.0));
    // 21,500 of them come from the cache at $0.20, and 13,000 are written to it at $2.50.
    let cached = estimate_agent(&model, AgentUse { cached: true, ..task });
    assert_eq!((cached.input_tokens, cached.cached_tokens), (34_500.0, 21_500.0));
    assert_eq!((cached.task_usd, cached.monthly_usd), (0.0518, 51.8));
    // Without a price for writing, new input costs what input costs.
    model.cache_write_per_1m_usd = None;
    assert_eq!(estimate_agent(&model, AgentUse { cached: true, ..task }).task_usd, 0.0453);

    // Only the calls above the threshold pay the rates for long prompts.
    model.long_context_threshold_tokens = Some(12_000);
    model.long_context_input_per_1m_usd = Some(4.0);
    model.long_context_output_per_1m_usd = Some(15.0);
    let long = estimate_agent(&model, task);
    assert!(long.long_context && !plain.long_context);
    assert_eq!(long.task_usd, 0.1125); // 21,500 x $2 + 13,000 x $4 + 1,000 x $10 + 500 x $15

    // Nothing below the shortest prompt that a vendor caches is read from the cache or written to it.
    model.long_context_threshold_tokens = None;
    model.cache_write_per_1m_usd = Some(2.5);
    let mut rules = CacheRules { min_tokens: 11_500, tail_tokens: 0, keeps_replies: false, source_url: String::new() };
    model.cache_rules = Some(rules.clone());
    let floor = estimate_agent(&model, AgentUse { cached: true, ..task });
    assert_eq!((floor.cached_tokens, floor.task_usd), (11_500.0, 0.0698)); // 10,000 x $2 + (11,500 + 1,500) x $2.50 + 11,500 x $0.20 + 1,500 x $10

    // Google's own table: a turn that adds 400 tokens to 10,000 has 7,950 cached, one that adds 3,200 all of them.
    rules = CacheRules { min_tokens: 4_096, tail_tokens: 2_050, ..rules };
    model.cache_rules = Some(rules.clone());
    let turn = |added: f64| estimate_agent(&model, AgentUse { steps: 2, result_tokens: added, output_tokens: 0.0, cached: true, ..task }).cached_tokens;
    assert_eq!((turn(400.0), turn(3_200.0)), (7_950.0, 10_000.0));

    // The end of each prompt is normal input: (7,950 + 1,150) x $2.50 + 2 x 2,050 x $2 + 10,000 x $0.20.
    let tail = estimate_agent(&model, AgentUse { steps: 2, result_tokens: 3_200.0, output_tokens: 0.0, cached: true, ..task });
    assert_eq!(tail.task_usd, 0.03295);

    // A cache that keeps the replies saves reading those in full.
    model.cache_rules = Some(CacheRules { min_tokens: 0, tail_tokens: 0, keeps_replies: true, ..rules });
    assert_eq!(estimate_agent(&model, AgentUse { cached: true, ..task }).cached_tokens, 22_500.0);

    // One call is a plain request.
    let one = estimate_agent(&model, AgentUse { steps: 1, ..task });
    assert_eq!((one.task_usd, one.longest_prompt), (0.025, 10_000.0));
}

#[test]
fn app_bills_match_the_vendors_price_lists() {
    use tierledge_engine::pricing::estimate_app;
    use tierledge_engine::schema::AppUse;
    let data = ds();
    let bill = |id: &str, memory_gb: f64, containers: u32, egress_gb: f64, people: u32, soc2: bool| {
        let host = data.app_hosts.iter().find(|h| h.id == id).unwrap_or_else(|| panic!("no host {id}"));
        estimate_app(host, AppUse { memory_gb, containers, cpu: 0.1, egress_gb, people, soc2 })
    };
    let usd = |id: &str, memory_gb: f64, containers: u32, egress_gb: f64, people: u32, soc2: bool| bill(id, memory_gb, containers, egress_gb, people, soc2).map(|e| e.monthly_usd);

    // Render: a 1 GB app gets the 2 GB size. The second person, or an auditor, needs the $25 plan.
    assert_eq!(usd("render-web", 0.5, 1, 5.0, 1, false), Some(7.0));
    assert_eq!(usd("render-web", 1.0, 1, 30.0, 1, false), Some(28.75));
    assert_eq!(usd("render-web", 1.0, 1, 5.0, 2, false), Some(50.0));
    assert_eq!(usd("render-web", 4.0, 2, 125.0, 1, true), Some(25.0 + 2.0 * 85.0 + 100.0 * 0.15));
    assert_eq!(usd("render-web", 30.0, 1, 0.0, 1, false), None);

    // Railway: $10 for each GB and $20 for each vCPU that works. The fee pays for the first $5 or $20 of it.
    assert_eq!(usd("railway-services", 0.25, 1, 0.0, 1, false), Some(5.0));
    assert_eq!(usd("railway-services", 1.0, 1, 100.0, 1, false), Some(10.0 + 2.0 + 5.0));
    assert_eq!(usd("railway-services", 1.0, 1, 0.0, 4, false), Some(20.0));
    assert_eq!(bill("railway-services", 16.0, 1, 0.0, 1, false).unwrap().formula, "Pro plan $20.00 + $162.00 for memory and CPU, less $20.00 included");

    // Fly.io: the free $5 last for one 512 MB machine. More memory costs $6 per GB, and the fourth person $250.
    assert_eq!(bill("flyio-machines", 0.5, 1, 0.0, 1, false).map(|e| (e.plan, e.monthly_usd)), Some(("Free".into(), 0.0)));
    assert_eq!(usd("flyio-machines", 0.5, 1, 100.0, 1, false), Some(5.7));
    assert_eq!(usd("flyio-machines", 1.0, 1, 0.0, 1, false), Some(6.7));
    assert_eq!(usd("flyio-machines", 4.0, 1, 0.0, 3, false), Some(25.39));
    assert_eq!(usd("flyio-machines", 1.0, 1, 0.0, 4, false), Some(250.0));

    // Heroku: Basic runs ten different jobs, and 2.5 GB is the size after 1 GB. Two sizes cost $500, and the smaller comes first.
    assert_eq!(usd("heroku-dynos", 0.5, 10, 0.0, 1, false), Some(70.0));
    assert_eq!(usd("heroku-dynos", 0.5, 11, 0.0, 1, false), Some(275.0));
    assert_eq!(usd("heroku-dynos", 2.0, 1, 0.0, 1, false), Some(250.0));
    assert_eq!(bill("heroku-dynos", 4.0, 1, 0.0, 1, false).map(|e| (e.memory_gb, e.monthly_usd)), Some((14.0, 500.0)));
    // It names no price above 2 TB.
    assert_eq!(usd("heroku-dynos", 0.5, 1, 2001.0, 1, false), None);

    // DigitalOcean: each container and each server brings its own traffic.
    assert_eq!(usd("digitalocean-app-platform", 1.0, 2, 250.0, 9, true), Some(2.0 * 10.0 + 50.0 * 0.02));
    assert_eq!(usd("digitalocean-app-platform", 4.0, 1, 0.0, 1, false), Some(49.0));
    // The system of a server needs 0.5 GB too, so an app with 4 GB goes on a server with 8 GB.
    assert_eq!(usd("digitalocean-droplets", 0.5, 1, 1_100.0, 1, false), Some(7.0));
    assert_eq!(usd("digitalocean-droplets", 4.0, 1, 0.0, 1, true), Some(42.0));
    assert_eq!(usd("digitalocean-droplets", 3.5, 1, 0.0, 1, true), Some(24.0));
    assert_eq!(usd("hetzner-cloud", 4.0, 1, 20_000.0, 1, false), Some(36.09));
    assert_eq!(bill("hetzner-cloud", 16.0, 1, 0.0, 1, false).map(|e| (e.size, e.memory_gb, e.monthly_usd)), Some(("CPX52".into(), 24.0, 101.59)));
    assert_eq!(usd("hetzner-cloud", 4.0, 1, 0.0, 1, true), None);
}

#[test]
fn app_hosts_are_checked() {
    use tierledge_engine::schema::{AppHost, StorageStep};
    let fails = |change: fn(&mut AppHost), text: &str| {
        let mut data = ds();
        change(&mut data.app_hosts[0]);
        let error = validate_dataset(&data).expect_err(text);
        assert!(error.contains(text), "{error}");
    };
    fails(|h| h.system_gb = 0.5, "leave memory for the system");
    fails(|h| h.sizes.clear(), "either sizes or a price for use");
    fails(|h| h.sizes.swap(0, 1), "not from small to big");
    fails(|h| h.sizes[0].usd = 0.0, "without memory, CPU or price");
    fails(|h| h.plans[0].hard_stop = true, "negative or missing value");
    fails(|h| h.service_id = Some("nobody".into()), "not tracked");
    fails(|h| h.sources[0] = "http://render.com".into(), "https:// source");
    fails(|h| h.plans[0].egress_steps = vec![StorageStep { up_to_gb: 10, usd_per_gb: h.plans[0].egress_usd_per_gb.unwrap() }], "traffic steps");
}

/// Worked out by hand from the price lists: a month has 2,628,000 seconds.
#[test]
fn cloud_run_and_lightsail_count_traffic_their_own_way() {
    use tierledge_engine::pricing::estimate_app;
    use tierledge_engine::schema::AppUse;
    let data = ds();
    let price = |id: &str, memory_gb: f64, containers: u32, egress_gb: f64| {
        let host = data.app_hosts.iter().find(|h| h.id == id).unwrap();
        estimate_app(host, AppUse { memory_gb, containers, cpu: 0.1, egress_gb, people: 1, soc2: false }).map(|e| e.monthly_usd)
    };
    // 1 vCPU at $0.000018 and 1 GB at $0.000002 a second, less 240,000 free vCPU-seconds and 450,000 GB-seconds.
    assert_eq!(price("google-cloud-run", 1.0, 1, 0.0), Some(47.34));
    assert_eq!(price("google-cloud-run", 1.0, 1, 1.0), Some(47.34));
    // 1,023 GB at $0.12, 9,216 GB at $0.11 and 1,000 GB at $0.08.
    assert_eq!(price("google-cloud-run", 1.0, 1, 11_240.0), Some(1263.86));
    assert_eq!(price("google-cloud-run", 8.0, 2, 0.0), Some(268.1));
    // 500 GB for the whole service, however many copies run.
    assert_eq!(price("lightsail-containers", 1.0, 3, 600.0), Some(39.0));
    assert_eq!(price("lightsail-containers", 16.0, 1, 0.0), None);
}

#[test]
fn server_lists_are_checked() {
    use tierledge_engine::schema::ServerList;
    let fails = |change: fn(&mut ServerList), text: &str| {
        let mut data = ds();
        change(&mut data.server_lists[0]);
        let error = validate_dataset(&data).expect_err(text);
        assert!(error.contains(text), "{error}");
    };
    fails(|l| l.service_id = Some("nobody".into()), "not tracked");
    fails(|l| l.plan_region = None, "not tracked");
    fails(|l| l.regions[0].areas = vec!["mars".into()], "doubled, unnamed or without a server");
    fails(|l| l.vendor = "Vultr".into(), "second one of its vendor");
    fails(|l| l.servers.iter_mut().filter(|s| s.available).take(1).for_each(|s| s.prices.iter_mut().for_each(|p| p.sold_out = true)), "sold out in every region");
    fails(|l| {
        let s = l.servers.iter_mut().find(|s| s.prices.len() > 1).unwrap();
        s.available = false;
        (s.prices[0].sold_out, s.prices[1].sold_out) = (true, false);
    }, "on sale somewhere and not available");
    fails(|l| l.sources[0] = "http://www.hetzner.com".into(), "https:// source");
    fails(|l| l.servers[1].name = l.servers[0].name.clone(), "a duplicate or has a missing value");
    fails(|l| l.servers[0].prices[0].region = "mars".into(), "in an unknown region");
    fails(|l| l.servers[0].prices[1].region = l.servers[0].prices[0].region.clone(), "doubled");
    fails(|l| l.traffic_unit = "MB".into(), "wrong unit or price for traffic");
    fails(|l| l.regions[1].id = "finland".into(), "doubled, unnamed or without a server");
    fails(|l| l.regions[0].cities.clear(), "doubled, unnamed or without a server");
    fails(|l| l.backups[0].pct = 0.0, "no name, rule or price for backups");
    fails(|l| l.servers.iter_mut().find(|s| s.name == "CPX22").unwrap().name = "CPX99".into(), "plan CPX22");
    // Germany costs more: the plans have to name the prices of Helsinki.
    fails(|l| l.plan_region = Some("germany".into()), "not in the server list at its price");
    // CPX02, the first plan of the calculators.
    fails(|l| l.servers.iter_mut().find(|s| s.name == "CPX02").unwrap().prices[0].usd = 6.0, "not in the server list at its price");
    fails(|l| l.servers.iter_mut().find(|s| s.name == "CPX02").unwrap().available = false, "is sold out");
}

#[test]
fn hetzner_hosts_and_server_list_agree() {
    let d = ds();
    let list = d.server_lists.iter().find(|l| l.service_id.as_deref() == Some("hetzner")).unwrap();
    for size in &d.app_hosts.iter().find(|h| h.id == "hetzner-cloud").unwrap().sizes {
        let server = list.servers.iter().find(|s| s.name == size.name).unwrap();
        let price = server.prices.iter().find(|p| p.region == "finland").unwrap();
        assert_eq!((server.memory_gb, price.usd, price.included_traffic.unwrap() * 1_000.0), (size.memory_gb, size.usd, size.included_gb), "{}", size.name);
    }
}

#[test]
fn droplet_sizes_are_the_cheapest_with_their_memory() {
    let d = ds();
    let list = d.server_lists.iter().find(|l| l.service_id.as_deref() == Some("digitalocean")).unwrap();
    for size in &d.app_hosts.iter().find(|h| h.id == "digitalocean-droplets").unwrap().sizes {
        let cheapest = list.servers.iter().filter(|s| s.memory_gb == size.memory_gb).map(|s| &s.prices[0]).min_by(|a, b| a.usd.total_cmp(&b.usd)).unwrap();
        assert_eq!((cheapest.usd, cheapest.included_traffic.unwrap()), (size.usd, size.included_gb), "{}", size.name);
    }
    // DigitalOcean's own example: 8 shared vCPUs, 16 GiB and a 30 GiB disk cost about $0.1953 an hour.
    let h = list.hourly.as_ref().unwrap();
    assert!((8.0 * h.shared_vcpu_usd + 16.0 * h.memory_gb_usd + 30.0 * h.disk_gb_usd - 0.1953).abs() < 0.0001);
}

#[test]
fn servers_by_need() {
    use tierledge_engine::schema::{ServerEstimate, ServerNeed};
    let d = ds();
    let need = |area: &str, memory_gb: f64| ServerNeed { area: area.into(), memory_gb, vcpus: 1, disk_gb: 0.0, dedicated: false, out_gb: 0.0, in_gb: 0.0 };
    let at = |vendor: &str, n: ServerNeed| -> Option<ServerEstimate> { estimate_server(d.server_lists.iter().find(|l| l.vendor == vendor).unwrap(), &n) };
    let usd = |vendor: &str, n: ServerNeed| at(vendor, n).map(|e| e.monthly_usd);

    assert_eq!(usd("Vultr", need("usa", 8.0)), Some(40.0));
    assert_eq!(usd("Linode (Akamai)", need("europe", 8.0)), Some(48.0));
    assert_eq!(usd("Amazon Lightsail", need("asia", 8.0)), Some(44.0));
    // Memory between two sizes: the 24 GB of High Memory cost less than a shared server with 32 GB.
    assert_eq!(at("Linode (Akamai)", need("usa", 20.0)).map(|e| (e.server, e.monthly_usd)), Some(("Linode 24GB".into(), 60.0)));

    // 512 MB at Vultr: only in New Jersey for $3.50, elsewhere the next size.
    assert_eq!(usd("Vultr", need("usa", 0.5)), Some(3.5));
    assert_eq!(usd("Vultr", need("europe", 0.5)), Some(5.0));

    // OVHcloud's stock changes from hour to hour, so the test sets it: first only VPS-1 in Canada, then nothing.
    // A sold out size shows its price and says so.
    let mut ovh = d.server_lists.iter().find(|l| l.vendor == "OVHcloud").unwrap().clone();
    for s in &mut ovh.servers {
        for p in &mut s.prices {
            p.sold_out = s.name != "VPS-1" || p.region != "canada";
        }
        s.available = s.name == "VPS-1";
    }
    let sold = estimate_server(&ovh, &need("usa", 8.0)).unwrap();
    assert_eq!((sold.server.as_str(), sold.monthly_usd, sold.sold_out), ("VPS-2", 10.0, true));
    let canada = estimate_server(&ovh, &need("", 4.0)).unwrap();
    assert_eq!((canada.region.as_str(), canada.monthly_usd, canada.sold_out), ("canada", 5.35, false));
    ovh.servers[0].available = false;
    assert!(estimate_server(&ovh, &need("", 4.0)).unwrap().sold_out);
    // No limit on traffic in Europe. In Asia it gets slow after 1 or 3 TB, and more is not for sale.
    assert_eq!(usd("OVHcloud", ServerNeed { out_gb: 50_000.0, ..need("europe", 4.0) }), Some(5.35));
    assert_eq!(usd("OVHcloud", ServerNeed { out_gb: 2_000.0, ..need("asia", 4.0) }), Some(14.5));
    assert_eq!(usd("OVHcloud", ServerNeed { out_gb: 4_000.0, ..need("asia", 4.0) }), None);

    // Vultr: 1,024 GB with the server and 2,048 GB with the account, then a cent for each GB.
    let traffic = at("Vultr", ServerNeed { out_gb: 4_072.0, ..need("usa", 1.0) }).unwrap();
    assert_eq!((traffic.server.as_str(), traffic.monthly_usd, traffic.traffic_usd), ("vhp-1c-1gb-amd", 6.0, 0.0), "it includes 2,048 GB for a dollar more");
    let traffic = at("Vultr", ServerNeed { out_gb: 3_172.0, ..need("usa", 1.0) }).unwrap();
    assert_eq!((traffic.monthly_usd, traffic.traffic_usd), (6.0, 1.0));
    // Linode counts in binary GB: 1,000 of them are 1,073.7 GB.
    assert_eq!(usd("Linode (Akamai)", ServerNeed { out_gb: 1_073.0, ..need("usa", 1.0) }), Some(5.0));
    assert_eq!(usd("Linode (Akamai)", ServerNeed { out_gb: 2_147.483648, ..need("usa", 1.0) }), Some(10.0));

    // Lightsail: incoming traffic uses up the 1 TB too, but only what goes out is billed. AWS's own example.
    let light = |out_gb: f64, in_gb: f64| at("Amazon Lightsail", ServerNeed { out_gb, in_gb, ..need("usa", 0.5) }).map(|e| (e.server, e.monthly_usd));
    assert_eq!(light(500.0, 400.0), Some(("0.5 GB".into(), 5.0)));
    assert_eq!(light(700.0, 310.0), Some(("0.5 GB".into(), 5.9)));
    assert_eq!(light(10.0, 5_000.0), Some(("0.5 GB".into(), 5.9)));
    assert_eq!(usd("Vultr", ServerNeed { in_gb: 50_000.0, ..need("usa", 1.0) }), Some(5.0));

    // Own processors, more disk, more processors.
    assert_eq!(usd("Vultr", ServerNeed { dedicated: true, ..need("usa", 8.0) }), Some(40.0));
    assert_eq!(usd("Amazon Lightsail", ServerNeed { dedicated: true, ..need("usa", 8.0) }), Some(84.0));
    assert_eq!(usd("OVHcloud", ServerNeed { dedicated: true, ..need("usa", 8.0) }), None);
    // The VX1 servers of Vultr stand in the USA, Europe and Asia, the biggest only in the USA. Elsewhere there is the older kind.
    // Cities gain and lose them, so the test makes its own.
    let mut vultr = d.server_lists.iter().find(|l| l.vendor == "Vultr").unwrap().clone();
    vultr.servers.truncate(3);
    for (s, (name, memory_gb, usd, region)) in vultr.servers.iter_mut().zip([("old", 16.0, 80.0, "most"), ("vx1", 16.0, 70.0, "vx1"), ("big", 384.0, 1500.0, "chicago-seattle")]) {
        (s.name, s.memory_gb, s.dedicated, s.available) = (name.into(), memory_gb, true, true);
        s.prices.truncate(1);
        (s.prices[0].region, s.prices[0].usd) = (region.into(), usd);
    }
    let own = |area: &str, memory_gb: f64| estimate_server(&vultr, &ServerNeed { dedicated: true, ..need(area, memory_gb) }).map(|e| e.server);
    assert_eq!(own("europe", 16.0).as_deref(), Some("vx1"));
    assert_eq!(own("other", 16.0).as_deref(), Some("old"));
    assert_eq!((own("usa", 384.0).as_deref(), own("europe", 384.0)), (Some("big"), None));
    assert_eq!(usd("Linode (Akamai)", ServerNeed { disk_gb: 100.0, ..need("usa", 1.0) }), Some(48.0));
    assert_eq!(usd("Linode (Akamai)", ServerNeed { vcpus: 4, ..need("usa", 1.0) }), Some(48.0));
}

#[test]
fn coding_plans_match_the_vendors_own_numbers() {
    use tierledge_engine::pricing::estimate_coding;
    use tierledge_engine::schema::CodingUse;
    let data = ds();
    let one = CodingUse { people: 1, budget_usd: 20.0, yearly: false, sso: false };
    let team = CodingUse { people: 10, budget_usd: 30.0, ..one };
    let best = |id: &str, u: CodingUse| estimate_coding(data.coding_plans.iter().find(|t| t.id == id).unwrap_or_else(|| panic!("no coding tool {id}")), u);
    let plan = |id: &str, u: CodingUse| best(id, u).map(|e| (e.plan, e.monthly_usd, e.fits));
    let is = |id: &str, usd: f64, fits: bool| Some((id.to_string(), usd, fits));

    // $20 a month for one person.
    assert_eq!(plan("claude-code", one), is("claude-pro", 20.0, true));
    assert_eq!(plan("codex", one), is("chatgpt-plus", 20.0, true));
    assert_eq!(plan("grok-build", one), is("x-plus", 8.0, true));
    assert_eq!(plan("antigravity", one), is("google-ai-pro", 19.99, true));
    assert_eq!(plan("github-copilot", one), is("copilot-pro", 10.0, true));
    // Claude: "$17 per month with annual subscription discount ($200 billed up front)". The plan is within a budget of $17 then.
    let year = best("claude-code", CodingUse { budget_usd: 17.0, yearly: true, ..one }).unwrap();
    assert_eq!((year.monthly_usd, year.yearly, year.fits), (16.67, true, true));
    assert_eq!(plan("claude-code", CodingUse { budget_usd: 17.0, ..one }), is("claude-pro", 20.0, false));
    // xAI: "$300/yr ($25/mo)". Max has no yearly price, so the monthly one stays.
    assert_eq!(best("grok-build", CodingUse { budget_usd: 25.0, yearly: true, ..one }).unwrap().monthly_usd, 25.0);
    let max = best("claude-code", CodingUse { budget_usd: 100.0, yearly: true, ..one }).unwrap();
    assert_eq!((max.plan.as_str(), max.monthly_usd, max.yearly), ("claude-max", 100.0, false));
    // Without money there are the free plans. Claude has none with Claude Code in it.
    assert_eq!(plan("codex", CodingUse { budget_usd: 0.0, ..one }), is("chatgpt-free", 0.0, true));
    assert_eq!(plan("claude-code", CodingUse { budget_usd: 0.0, ..one }), is("claude-pro", 20.0, false));

    // Ten people, $30 each.
    assert_eq!(plan("claude-code", team), is("claude-team-standard", 250.0, true));
    assert_eq!(plan("grok-build", team), is("x-team-premium", 300.0, true));
    assert_eq!(plan("github-copilot", team), is("copilot-business", 190.0, true));
    // "$80/month for up to 100 members, with no per-seat price", and "$100 flat, up to 50 seats".
    assert_eq!(best("devin", team).map(|e| (e.seats, e.monthly_usd, e.per_person_usd)), Some((1, 80.0, 8.0)));
    assert_eq!(plan("devin", CodingUse { people: 2, ..team }), is("devin-teams", 80.0, false));
    assert_eq!(best("devin", CodingUse { people: 101, ..team }), None);
    assert_eq!(plan("augment", team), is("augment-business", 100.0, true));
    assert_eq!(plan("augment", CodingUse { people: 3, ..team }), is("augment-standard", 20.0, true));
    assert_eq!(best("augment", CodingUse { people: 51, ..team }), None);
    // Single sign-on: not on Zed Business, and not known for Google's team plans. Copilot Enterprise needs another product.
    let sso = CodingUse { sso: true, budget_usd: 1_000.0, ..team };
    assert_eq!((best("zed", sso), best("antigravity", sso), best("github-copilot", sso)), (None, None, None));
    // Claude Enterprise: "US$20/seat/month + tax, billed annually, 20 seat minimum", with all usage on top. It is the answer only above Team's 150 seats.
    assert_eq!(plan("claude-code", CodingUse { people: 20, budget_usd: 20.0, ..team }), is("claude-team-standard", 500.0, false));
    let large = best("claude-code", CodingUse { people: 151, ..team }).unwrap();
    assert_eq!((large.plan.as_str(), large.monthly_usd, large.yearly, large.fits), ("claude-enterprise", 3020.0, true, true));
    // Zed's only team plan bills all tokens on top. Google's Team plans end at 200 people, and the calculator does not choose a plan with a condition.
    assert_eq!(plan("zed", team), is("zed-business", 300.0, true));
    assert_eq!(best("antigravity", CodingUse { people: 201, ..team }), None);
    // One person who needs it has to buy the smallest team: two seats at Claude.
    let alone = best("claude-code", CodingUse { people: 1, budget_usd: 50.0, sso: true, yearly: false }).unwrap();
    assert_eq!((alone.plan.as_str(), alone.seats, alone.monthly_usd, alone.per_person_usd), ("claude-team-standard", 2, 50.0, 50.0));
}

#[test]
fn coding_plan_records_are_checked() {
    use tierledge_engine::loader::validate_dataset;
    use tierledge_engine::schema::CodingTool;
    let broken = |change: &dyn Fn(&mut Vec<CodingTool>)| {
        let mut data = ds();
        change(&mut data.coding_plans);
        validate_dataset(&data).is_err()
    };
    let at = |t: &[CodingTool], id: &str| t.iter().position(|t| t.id == id).unwrap();
    assert!(!broken(&|_| {}));
    assert!(broken(&|t| t[1].id = t[0].id.clone()));
    assert!(broken(&|t| t[0].models.clear()));
    assert!(broken(&|t| t[0].sources[0] = "http://claude.com/pricing".into()));
    assert!(broken(&|t| t[0].model_fee_pct = -1.0));
    assert!(broken(&|t| t[0].plans[0].yearly_only = true), "a yearly price below twelve months, sold by the year only");
    assert!(broken(&|t| t[0].plans[0].usage_extra = true), "five times nothing");
    assert!(broken(&|t| t[0].plans[1].api_credit_team_cap_usd = Some(500.0)), "a team limit for one person");
    assert!(broken(&|t| t[0].plans[0].usage.clear()));
    assert!(broken(&|t| t[0].plans[0].yearly_usd = Some(20.0)));
    assert!(broken(&|t| t[0].plans[0].yearly_usd = Some(240.0)));
    assert!(broken(&|t| t[0].plans[0].max_people = Some(5)));
    assert!(broken(&|t| t[1].plans[0].id = t[0].plans[0].id.clone()));
    assert!(broken(&|t| { let i = at(t, "github-copilot"); t[i].plans[1].monthly_usd = 11.0 }));
    assert!(broken(&|t| { let i = at(t, "grok-build"); t[i].former.as_mut().unwrap().plans[0].now = "x-gone".into() }));
}

#[test]
fn job_bills_match_the_vendors_own_numbers() {
    use tierledge_engine::pricing::estimate_jobs;
    use tierledge_engine::schema::JobUse;
    let data = ds();
    let find = |id: &str| data.job_services.iter().find(|j| j.id == id).unwrap_or_else(|| panic!("no job service {id}"));
    let bill = |id: &str, jobs: f64, steps: f64, seconds: f64| estimate_jobs(find(id), JobUse { jobs, steps, seconds });
    let usd = |id: &str, jobs: f64, steps: f64| bill(id, jobs, steps, 0.0).unwrap().monthly_usd;
    let plan = |id: &str, jobs: f64, steps: f64| bill(id, jobs, steps, 0.0).unwrap().plan;

    // Cloudflare's example: a million messages a day cost $35.60 on top of the $5 plan.
    assert_eq!((usd("cloudflare-queues", 30e6, 1.0), usd("cloudflare-queues", 100_000.0, 1.0)), (40.6, 0.0));
    // 500,000 steps are included, then $0.80 for each 100,000. The free plan takes 3,000 a day.
    assert_eq!((usd("cloudflare-workflows", 200_000.0, 3.0), plan("cloudflare-workflows", 30_000.0, 3.0).as_str()), (5.8, "Workers Free"));
    // AWS's example: 100,000 runs with a start, two tasks and an end are $9.90.
    assert_eq!(usd("aws-step-functions", 100_000.0, 2.0), 9.9);
    assert_eq!((usd("amazon-sqs", 333_333.0, 1.0), usd("amazon-sqs", 1e6, 1.0)), (0.0, 0.8));
    assert_eq!(usd("google-cloud-tasks", 1e6, 1.0), 0.4);
    // Hatchet's own estimate for 100 million runs.
    assert_eq!((usd("hatchet", 1e6, 1.0), usd("hatchet", 100e6, 1.0)), (0.0, 2_970.0));
    // Trigger.dev's example: 100 runs a day of 10 seconds are $1.09 in 30 days, which the free credit pays.
    let small = bill("trigger-dev", 3_000.0, 1.0, 10.0).unwrap();
    assert_eq!((small.plan.as_str(), small.monthly_usd, small.formula.as_str()), ("Free", 0.0, "runs $0.08 + running time $1.01, less $1.09 of credit"));
    // The free plan stops at $5. Hobby's $10 are credit.
    assert_eq!((plan("trigger-dev", 200_000.0, 1.0).as_str(), plan("trigger-dev", 200_001.0, 1.0).as_str()), ("Free", "Free"));
    assert_eq!(bill("trigger-dev", 300_000.0, 1.0, 0.0).map(|e| (e.plan, e.monthly_usd)), Some(("Hobby".into(), 10.0)));
    // Inngest: a function with 5 steps uses 6 executions. Nothing between $0 and $99.
    assert_eq!(bill("inngest", 1_000.0, 5.0, 0.0).unwrap().units, 6_000.0);
    assert_eq!((usd("inngest", 50_000.0, 1.0), usd("inngest", 50_001.0, 1.0), usd("inngest", 2e6, 1.0)), (0.0, 99.0, 149.0));
    // Past 5 million events, one for each job, they cost $0.50 a million. Business starts to be cheaper at 9 million executions.
    assert_eq!((usd("inngest", 6e6, 1.0), plan("inngest", 9.1e6, 1.0).as_str()), (349.5, "Business"));
    assert_eq!((usd("qstash", 30_000.0, 1.0), usd("qstash", 100_000.0, 1.0), plan("qstash", 20e6, 1.0).as_str()), (0.0, 1.0, "Fixed 1M"));
    // Vercel: three events for the run and three for each step, $20 per million, and Pro's $20 of credit.
    assert_eq!((usd("vercel-workflows", 100_000.0, 3.0), plan("vercel-workflows", 4_000.0, 3.0).as_str()), (24.0, "Hobby"));
    // Temporal's example: 11.25 million actions beyond the 2.5 million of Business are $525. Its plan is $500 or 10% of the usage.
    let mut business = find("temporal-cloud").clone();
    business.plans.remove(0);
    let bill = |actions: f64| estimate_jobs(&business, JobUse { jobs: actions, steps: 1.0, seconds: 0.0 });
    assert_eq!(bill(13.75e6).unwrap().monthly_usd, 1_025.0);
    assert_eq!(bill(202.5e6).unwrap().formula, "plan $592.50 + actions $5925.00");
    assert_eq!(bill(203e6), None);
    // The Developer plan is 10% of the usage, with $5 of credit for each of the two.
    assert_eq!((usd("temporal-cloud", 100_000.0, 1.0), usd("temporal-cloud", 2e6, 1.0)), (0.0, 100.0));
    // Half a CPU and 0.5 GB on Render: $0.20 and $0.05 an hour for a whole one.
    assert_eq!(estimate_jobs(find("render-workflows"), JobUse { jobs: 1_000.0, steps: 1.0, seconds: 3600.0 }).unwrap().monthly_usd, 125.0);
    // Its smallest charge is one second of 0.1 CPU and 0.1 GB. One service starts 16 CPUs a minute on Hobby and 32 on Pro, for $25.
    let render = |jobs: f64, seconds: f64| estimate_jobs(find("render-workflows"), JobUse { jobs, steps: 1.0, seconds }).unwrap();
    assert_eq!((render(5e5, 0.0).monthly_usd, render(691_200.0, 1.0).plan.as_str(), render(1e6, 1.0).monthly_usd), (3.47, "Hobby workspace", 59.72));
    assert!(estimate_jobs(find("render-workflows"), JobUse { jobs: 1.4e6, steps: 1.0, seconds: 1.0 }).is_none());
    // Business names no price for more than 50 million events, so Pro is the most that anyone pays.
    assert_eq!((plan("inngest", 50e6, 1.0).as_str(), plan("inngest", 60e6, 1.0).as_str()), ("Business", "Pro"));
    // A queue does not save steps, and an engine is not needed where the vendor has a queue.
    assert!(estimate_jobs(find("qstash"), JobUse { jobs: 1.0, steps: 2.0, seconds: 0.0 }).is_none());
    assert!(estimate_jobs(find("upstash-workflow"), JobUse { jobs: 1.0, steps: 1.0, seconds: 0.0 }).is_none());
}

#[test]
fn support_plans_match_the_vendors_own_examples() {
    use tierledge_engine::pricing::estimate_support;
    use tierledge_engine::schema::SupportUse;
    let data = ds();
    let find = |vendor: &str, plan: &str| data.support_plans.iter().find(|v| v.id == vendor).and_then(|v| v.plans.iter().find(|p| p.name == plan)).unwrap_or_else(|| panic!("no {plan} at {vendor}"));
    let fee = |vendor: &str, plan: &str, bill_usd: f64, accounts: f64| {
        let e = estimate_support(find(vendor, plan), SupportUse { bill_usd, accounts });
        (e.monthly_usd, e.minimum)
    };

    // AWS's examples: $20K, $750K and $1.5M. The old plans: $2,000 and $12,000.
    assert_eq!(fee("aws", "Business Support+", 20_000.0, 1.0), (1_600.0, false));
    assert_eq!(fee("aws", "Enterprise Support", 750_000.0, 1.0), (52_000.0, false));
    assert_eq!(fee("aws", "Unified Operations", 1.5e6, 1.0), (130_000.0, false));
    assert_eq!((fee("aws", "Developer Support", 2_000.0, 1.0), fee("aws", "Business Support", 12_000.0, 1.0)), ((60.0, false), (1_140.0, false)));
    // MongoDB's examples: $2,000 and $10,000.
    assert_eq!((fee("mongodb-atlas", "Pro", 2_000.0, 1.0), fee("mongodb-atlas", "Pro", 10_000.0, 1.0)), ((799.0, true), (2_000.0, false)));
    // AWS takes the fee for each account, so ten accounts pay ten minimums. Enterprise adds the accounts up.
    assert_eq!((fee("aws", "Business Support+", 1_000.0, 10.0), fee("aws", "Business Support+", 50_000.0, 10.0)), ((290.0, true), (4_500.0, false)));
    assert_eq!(fee("aws", "Enterprise Support", 60_000.0, 10.0), (6_000.0, false));
    assert_eq!((fee("google-cloud", "Standard Support", 5_000.0, 10.0), fee("google-cloud", "Enhanced Support", 300_000.0, 1.0)), ((150.0, false), (15_900.0, false)));
    // Microsoft's example: $6M of Azure in a year is 10% of $1.8M and 7% of $4.2M, $474,000. The least is $50,000 a year.
    assert_eq!((fee("azure", "Unified", 500_000.0, 1.0), fee("azure", "Unified", 5_000.0, 1.0)), ((39_500.0, false), (4_166.67, true)));
    // A flat price has no minimum.
    assert_eq!((fee("azure", "Standard", 1e6, 5.0), fee("digitalocean", "Starter", 0.0, 1.0)), ((100.0, false), (0.0, false)));
}

#[test]
fn old_versions_match_the_vendors_own_examples() {
    use tierledge_engine::pricing::estimate_old_version;
    use tierledge_engine::schema::OldVersionUse;
    let data = ds();
    let cost = |id: &str, version: &str, region: usize, vcpus: f64, servers: f64, from: &str, until: &str| {
        let o = data.old_versions.iter().find(|o| o.id == id).unwrap_or_else(|| panic!("no {id}"));
        let v = o.versions.iter().find(|v| v.version == version).unwrap_or_else(|| panic!("no {version} at {id}"));
        let e = estimate_old_version(&o.regions[region], v, &OldVersionUse { vcpus, servers, from: from.into(), until: until.into() });
        (e.first_usd, e.third_usd, e.total_usd)
    };

    // AWS's example: a db.r5.large with MySQL 5.7 pays $0.200 an hour in the first year, so $4.80 a day.
    assert_eq!(cost("rds-mysql", "5.7", 0, 2.0, 1.0, "2024-04-30", "2024-05-01"), (146.0, Some(292.0), 4.8));
    // AWS's example: PostgreSQL 12 pays $0.100 until February 28, 2027 and $0.200 from March 1, 2027.
    assert_eq!(cost("rds-postgres", "12", 0, 1.0, 1.0, "2027-02-28", "2027-03-02"), (73.0, Some(146.0), 7.2));
    // AWS's example: PostgreSQL 11 is charged from April 1, 2024, so an upgrade on April 30 leaves the days of April.
    assert_eq!(cost("rds-postgres", "11", 0, 1.0, 1.0, "2024-03-01", "2024-05-01").2, 72.0);
    // Google shows $0.084 an hour in Frankfurt as $61.32 a month.
    assert_eq!(cost("cloud-sql-postgres", "14", 1, 1.0, 1.0, "2027-01-01", "2027-02-01"), (61.32, Some(122.64), 0.0));
    // A standby server doubles everything: 122 days from March 1 to July 1.
    assert_eq!((cost("rds-postgres", "14", 0, 2.0, 1.0, "2027-01-01", "2027-07-01").2, cost("rds-postgres", "14", 0, 2.0, 2.0, "2027-01-01", "2027-07-01").2), (585.6, 1171.2));
    // Aurora keeps its first price for MySQL 5.7, and Azure ends PostgreSQL 12 before a third year.
    assert_eq!((cost("aurora-mysql", "5.7", 0, 2.0, 1.0, "2027-01-01", "2027-01-02").1, cost("azure-postgres", "12", 0, 2.0, 1.0, "2027-01-01", "2027-01-02").1), (None, None));
    // The last day of support is charged: PostgreSQL 11 on RDS pays for 90 days of 2027 at the price of the third year.
    assert_eq!((cost("rds-postgres", "11", 0, 2.0, 1.0, "2027-01-01", "2027-07-01").2, cost("azure-postgres", "11", 0, 1.0, 1.0, "2027-03-31", "2028-01-01").2), (864.0, 1.68));
    // Nothing is charged after it, or when the upgrade comes first.
    assert_eq!((cost("azure-postgres", "11", 0, 1.0, 1.0, "2027-04-01", "2028-01-01").2, cost("rds-postgres", "13", 0, 1.0, 1.0, "2027-05-01", "2027-04-01").2), (0.0, 0.0));
}

#[test]
fn old_version_records_are_checked() {
    use tierledge_engine::loader::validate_dataset;
    use tierledge_engine::schema::Dataset;
    let broken = |change: &dyn Fn(&mut Dataset)| {
        let mut data = ds();
        change(&mut data);
        validate_dataset(&data).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|d| d.old_versions[1].id = d.old_versions[0].id.clone()));
    assert!(broken(&|d| d.old_versions[0].regions.swap(0, 1)));
    assert!(broken(&|d| d.old_versions[0].regions[0].third_usd = Some(0.05)));
    assert!(broken(&|d| d.old_versions[0].regions[1].third_usd = None));
    assert!(broken(&|d| d.old_versions[0].versions[0].end = "2024-04-01".into()));
    assert!(broken(&|d| d.old_versions[0].versions[0].third = Some("2024-03-01".into())));
    assert!(broken(&|d| d.old_versions[0].versions[1].version = d.old_versions[0].versions[0].version.clone()));
    assert!(broken(&|d| d.old_versions[0].service_id = Some("gone".into())));
    assert!(broken(&|d| d.old_version_hosts[0].sources.clear()));
}

#[test]
fn kubernetes_counts_the_fee_the_nodes_and_what_they_need() {
    use tierledge_engine::pricing::estimate_kubernetes;
    use tierledge_engine::schema::KubernetesUse;
    let data = ds();
    let cost = |id: &str, nodes: u32, memory_gb: f64, vcpus: u32, [dedicated, safe, old]: [bool; 3]| {
        let h = data.kubernetes_hosts.iter().find(|h| h.id == id).unwrap_or_else(|| panic!("no {id}"));
        estimate_kubernetes(h, KubernetesUse { nodes, memory_gb, vcpus, dedicated, safe, old })
    };
    let parts = |id: &str, flags: [bool; 3]| cost(id, 3, 4.0, 2, flags).map(|e| (e.cluster_usd, e.nodes_usd, e.extras_usd, e.balancer_usd, e.monthly_usd));
    let plain = [false; 3];

    // $0.10 an hour, three t3a.medium at $0.0376, a disk of 20 GiB at $0.08 and an address at $0.005 an hour for each, and a load balancer at $0.0225 with two addresses.
    assert_eq!(parts("amazon-eks", plain), Some((73.0, 82.34, 15.75, 23.73, 194.82)));
    // AWS's price for an old version is $0.60 an hour, $438 a month.
    assert_eq!(cost("amazon-eks", 3, 4.0, 2, [false, true, true]).map(|e| e.cluster_usd), Some(438.0));
    // Google's credit pays for one zonal cluster, not for a regional one, and not for the extra of an old version.
    let google = |flags| cost("google-gke", 3, 4.0, 2, flags).map(|e| (e.cluster_usd, e.tier));
    assert_eq!((google(plain), google([false, true, false]), google([false, false, true])), (Some((0.0, "Zonal".into())), Some((73.0, "Regional".into())), Some((365.0, "Zonal".into()))));
    // Azure asks for two system nodes with 4 vCPU that are not of the B series. Only the third node may be a small one.
    let azure = cost("azure-aks", 3, 4.0, 2, plain).unwrap();
    assert_eq!((azure.system_node.as_deref(), azure.node.as_deref(), azure.nodes_usd), (Some("D4als v6"), Some("B2als v2"), 262.51));
    let one = cost("azure-aks", 1, 4.0, 2, plain).unwrap();
    assert_eq!((one.nodes, one.node, one.nodes_usd), (2, None, 235.06));
    // An old version needs the Premium tier for $0.60 an hour.
    assert_eq!(cost("azure-aks", 3, 4.0, 2, [false, false, true]).map(|e| (e.cluster_usd, e.tier)), Some((438.0, "Premium".into())));
    // DigitalOcean and Linode give the control plane for free, and charge for one that is highly available.
    assert_eq!((parts("digitalocean-kubernetes", plain), parts("digitalocean-kubernetes", [false, true, false])), (Some((0.0, 72.0, 0.0, 15.0, 87.0)), Some((40.0, 72.0, 0.0, 15.0, 127.0))));
    assert_eq!((parts("linode-lke", plain).map(|p| p.4), parts("linode-lke", [true, true, false]).map(|p| p.4)), (Some(82.0), Some(178.0)));
    // A node with much memory has to be as cheap as the host sells it: r5a.large at $0.113, E2as v5 at $0.113, m-2vcpu-16gb at $84, g7-highmem-1 at $60.
    let full = [true, false, false];
    let node = |id: &str| cost(id, 3, 16.0, 2, full).map(|e| (e.node.unwrap(), e.nodes_usd)).unwrap();
    assert_eq!(node("amazon-eks"), ("r5a.large".into(), 247.47));
    assert_eq!(node("google-gke"), ("e2-highmem-2".into(), 197.98));
    assert_eq!(node("digitalocean-kubernetes"), ("m-2vcpu-16gb".into(), 252.0));
    assert_eq!(node("linode-lke"), ("g7-highmem-1".into(), 180.0));
    // Types with little processor and much memory: x8i.large at $0.21883 and FX2ms v2 at $0.221, not twice the size at $0.452.
    let forty = |id: &str, memory: f64| cost(id, 3, memory, 2, full).map(|e| (e.node.unwrap(), e.nodes_usd)).unwrap();
    assert_eq!(forty("amazon-eks", 32.0), ("x8i.large".into(), 479.24));
    assert_eq!(forty("azure-aks", 40.0).0, "FX2ms v2");
    // Azure gives larger nodes a larger disk: $38.01 for 256 GB from 8 vCPU on, and $19.71 for 128 GB below.
    let disks = |nodes: u32, vcpus: u32| cost("azure-aks", nodes, 4.0, vcpus, full).map(|e| e.extras_usd);
    assert_eq!((disks(3, 2), disks(20, 8), disks(2, 16)), (Some(59.13), Some(760.2), Some(146.44)));
    // No paid time for an old version there, and no node with more than 64 GB at most hosts.
    assert_eq!(parts("digitalocean-kubernetes", [false, false, true]), None);
    assert!(data.kubernetes_hosts.iter().all(|h| cost(&h.id, 1, 64.0, 16, full).is_some()));
    assert_eq!(cost("amazon-eks", 1, 65.0, 1, plain).map(|e| e.monthly_usd), None);
}

#[test]
fn kubernetes_records_are_checked() {
    let broken = |change: &dyn Fn(&mut Dataset)| {
        let mut data = ds();
        change(&mut data);
        validate_dataset(&data).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|d| d.kubernetes_hosts[1].id = d.kubernetes_hosts[0].id.clone()));
    assert!(broken(&|d| d.kubernetes_hosts[0].service_id = Some("gone".into())));
    assert!(broken(&|d| d.kubernetes_hosts[0].sources.clear()));
    assert!(broken(&|d| d.kubernetes_hosts[0].tiers[0].safe = false));
    assert!(broken(&|d| d.kubernetes_hosts[0].nodes[1].name = d.kubernetes_hosts[0].nodes[0].name.clone()));
    assert!(broken(&|d| d.kubernetes_hosts[0].nodes.iter_mut().for_each(|n| n.system = false)));
    assert!(broken(&|d| d.kubernetes_hosts[0].balancer_usd = 0.0));
    assert!(broken(&|d| d.kubernetes_hosts[2].disks.reverse()));
    assert!(broken(&|d| drop(d.kubernetes_hosts[2].disks.remove(0))));
    assert!(broken(&|d| d.kubernetes_hosts[0].versions.reverse()));
    assert!(broken(&|d| d.kubernetes_hosts[0].versions[0].ends = "2027-01-01".into()));
}

#[test]
fn redis_matches_the_vendors_own_examples() {
    use tierledge_engine::pricing::estimate_redis;
    use tierledge_engine::schema::RedisUse;
    let data = ds();
    let cost = |id: &str, data_gb: f64, commands_m: f64, command_kb: f64, standby: bool| {
        let h = data.redis_hosts.iter().find(|h| h.id == id).unwrap_or_else(|| panic!("no {id}"));
        estimate_redis(h, RedisUse { data_gb, commands_m, command_kb, standby }).map(|e| (e.monthly_usd, e.plan.unwrap_or_default()))
    };
    let by_use = |usd: f64| Some((usd, String::new()));
    let plan = |usd: f64, name: &str| Some((usd, name.to_string()));

    // AWS's example: 100 MB and 262.8 million commands of 1 KB on ElastiCache Serverless cost $6.59 a month. Less data costs the same.
    assert_eq!((cost("elasticache-serverless", 100.0 / 1024.0, 262.8, 1.0, false), cost("elasticache-serverless", 0.01, 262.8, 1.0, true)), (by_use(6.59), by_use(6.59)));
    // A command of 2 KB counts twice, one of 100 bytes still once.
    assert_eq!((cost("elasticache-serverless", 0.0, 262.8, 2.0, false), cost("elasticache-serverless", 0.0, 262.8, 0.1, false)), (by_use(7.2), by_use(6.59)));
    // AWS's example: one cache.t4g.micro with Valkey costs $9.34 a month. A replica doubles it.
    assert_eq!((cost("elasticache-nodes", 0.25, 1.0, 1.0, false), cost("elasticache-nodes", 0.25, 1.0, 1.0, true)), (plan(9.34, "cache.t4g.micro"), plan(18.69, "cache.t4g.micro")));
    // AWS advises to keep half of a micro node free and 30% of a small one, so 0.5 GiB do not hold 0.3, and 1.37 GiB do not hold 1.
    assert_eq!((cost("elasticache-nodes", 0.3, 1.0, 1.0, false), cost("elasticache-nodes", 1.0, 1.0, 1.0, false)), (plan(18.69, "cache.t4g.small"), plan(37.96, "cache.t4g.medium")));
    // DigitalOcean's Memory Optimized plans hold the same for less.
    assert_eq!((cost("digitalocean-valkey", 10.0, 1.0, 1.0, true), cost("digitalocean-valkey", 5.0, 1.0, 1.0, false)), (plan(320.0, "16 GiB Memory Optimized"), plan(120.0, "8 GiB")));
    // A part of a GiB is paid as a whole one. Google's price falls from 5 GiB on, so 5 are the cheapest way to get 3: these would cost $107.31.
    assert_eq!((cost("memorystore-redis", 1.1, 1.0, 1.0, false), cost("memorystore-redis", 3.0, 1.0, 1.0, false), cost("memorystore-redis", 5.1, 1.0, 1.0, false)), (plan(71.54, "M1"), plan(98.55, "M2"), plan(118.26, "M2")));
    // Upstash: $0.20 for 100,000 commands, and traffic is free up to 200 GB.
    assert_eq!((cost("upstash-usage", 0.0, 0.1, 1.0, false), cost("upstash-usage", 1.0, 300.0, 1.0, false)), (by_use(0.2), by_use(603.5)));
    // The free plan stops at 500,000 commands, and a plan has to hold the traffic too.
    assert_eq!((cost("upstash-fixed", 0.2, 0.5, 1.0, false), cost("upstash-fixed", 0.2, 0.6, 1.0, false), cost("upstash-fixed", 0.2, 60.0, 1.0, false)), (plan(0.0, "Free"), plan(10.0, "Fixed 250 MB"), plan(20.0, "Fixed 1 GB")));
    // A standby takes half of a Redis Cloud plan, and the free plan has none.
    assert_eq!((cost("redis-cloud", 0.5, 1.0, 1.0, true), cost("redis-cloud", 0.51, 1.0, 1.0, true), cost("redis-cloud", 0.01, 1.0, 1.0, true)), (plan(20.0, "1 GB"), plan(40.0, "2.5 GB"), plan(7.0, "250 MB")));
    // Railway's Hobby plan costs $5 at least.
    assert_eq!((cost("railway-redis", 0.1, 1.0, 1.0, false), cost("railway-redis", 1.0, 1.0, 1.0, true)), (by_use(5.0), by_use(30.45)));
    // No standby at Render, and no plan for so much data.
    assert_eq!((cost("render-key-value", 1.0, 1.0, 1.0, true), cost("render-key-value", 51.0, 1.0, 1.0, false), cost("upstash-usage", 101.0, 1.0, 1.0, false)), (None, None, None));
}

#[test]
fn redis_records_are_checked() {
    let broken = |change: &dyn Fn(&mut Dataset)| {
        let mut data = ds();
        change(&mut data);
        validate_dataset(&data).is_err()
    };
    let first_with_plans = ds().redis_hosts.iter().position(|h| h.plans.len() > 1).unwrap();
    assert!(!broken(&|_| {}));
    assert!(broken(&|d| d.redis_hosts[1].id = d.redis_hosts[0].id.clone()));
    assert!(broken(&|d| d.redis_hosts[0].service_id = Some("gone".into())));
    assert!(broken(&|d| d.redis_hosts[0].sources.clear()));
    assert!(broken(&|d| d.redis_hosts[first_with_plans].plans.clear()));
    assert!(broken(&|d| d.redis_hosts[first_with_plans].usage = d.redis_hosts.iter().find_map(|h| h.usage.clone())));
    assert!(broken(&|d| d.redis_hosts[first_with_plans].plans[1].data_gb = 1e6));
    assert!(broken(&|d| d.redis_hosts[first_with_plans].plans[1].pair_data_gb = None));
    assert!(broken(&|d| d.redis_hosts[first_with_plans].plans[1].pair_usd = Some(0.01)));
    assert!(broken(&|d| d.redis_extended_support.versions[0].third = None));
    assert!(broken(&|d| d.redis_extended_support.nodes[0].first_usd += 0.01));
    assert!(broken(&|d| d.redis_extended_support.nodes[0].valkey_usd = d.redis_extended_support.nodes[0].redis_usd));
}

#[test]
fn support_records_are_checked() {
    use tierledge_engine::loader::validate_dataset;
    use tierledge_engine::schema::Dataset;
    let broken = |change: &dyn Fn(&mut Dataset)| {
        let mut data = ds();
        change(&mut data);
        validate_dataset(&data).is_err()
    };
    assert!(!broken(&|_| {}));
    assert!(broken(&|d| d.support_plans[1].id = d.support_plans[0].id.clone()));
    assert!(broken(&|d| d.support_plans[0].plans[2].rates.swap(0, 1)));
    assert!(broken(&|d| { d.support_plans[0].plans[2].rates.pop(); }));
    assert!(broken(&|d| for p in &mut d.support_plans[2].plans { p.ended = Some("2027-01-01".into()) }));
    assert!(broken(&|d| d.support_plans[0].plans[1].name = d.support_plans[0].plans[0].name.clone()));
    assert!(broken(&|d| d.support_included[0].service_id = Some("gone".into())));
    assert!(broken(&|d| d.support_included[0].sources.clear()));
}

#[test]
fn job_records_are_checked() {
    use tierledge_engine::loader::validate_dataset;
    use tierledge_engine::schema::Dataset;
    let broken = |change: &dyn Fn(&mut Dataset)| {
        let mut data = ds();
        change(&mut data);
        validate_dataset(&data).is_err()
    };
    let at = |d: &Dataset, id: &str| d.job_services.iter().position(|j| j.id == id).unwrap();
    assert!(!broken(&|_| {}));
    assert!(broken(&|d| d.job_services[1].id = d.job_services[0].id.clone()));
    assert!(broken(&|d| d.job_services[0].units_one = None));
    assert!(broken(&|d| { let i = at(d, "inngest"); d.job_services[i].units_step = None }));
    assert!(broken(&|d| { let i = at(d, "inngest"); d.job_services[i].job_unit = None }));
    assert!(broken(&|d| { let i = at(d, "trigger-dev"); d.job_services[i].plans[0].credit_usd = 0.0 }));
    assert!(broken(&|d| { let i = at(d, "temporal-cloud"); d.job_services[i].plans[1].prices.swap(0, 1) }));
    assert!(broken(&|d| { let i = at(d, "inngest"); d.job_services[i].min_seconds = 1.0 }));
    assert!(broken(&|d| d.cron_services[0].free.clear()));
    assert!(broken(&|d| d.cron_services[0].sources.clear()));
}
