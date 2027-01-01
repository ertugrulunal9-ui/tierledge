use std::collections::HashSet;
use std::fs;
use std::path::Path;

use crate::schema::{ActionsRules, AppHost, AppHostKind, ChangelogEntry, ClosingModel, CodingBuyer, CodingTool, ComingChange, CopilotRules, CreditProgram, CronService, Dataset, EmbeddingModel, ImageModel, JobService, KubernetesHost, LlmModel, LogRule, ModelHost, OldVersionHost, OldVersionOffer, OpenModel, PaymentService, Preset, PriceStep, ProjectBilling, ProjectRule, RecordUpdate, RedisExtendedSupport, RedisHost, Sandbox, SandboxSize, SearchApi, ServerList, Service, SpeechModel, SpendControl, SpendLimit, StorageService, SupportIncluded, SupportVendor, TranscriptionModel, VectorStore};

pub fn load_dataset(data_dir: &Path) -> Result<Dataset, String> {
    let mut services: Vec<Service> = load_dir(&data_dir.join("services"))?;
    services.sort_by(|a, b| a.id.cmp(&b.id));
    let mut storage: Vec<StorageService> = load_dir(&data_dir.join("storage"))?;
    storage.sort_by(|a, b| a.id.cmp(&b.id));
    let mut payments: Vec<PaymentService> = load_dir(&data_dir.join("payments"))?;
    payments.sort_by(|a, b| a.id.cmp(&b.id));
    let mut credits: Vec<CreditProgram> = load_dir(&data_dir.join("credits"))?;
    credits.sort_by(|a, b| a.id.cmp(&b.id));
    let models: Vec<LlmModel> = load_file(&data_dir.join("models.json"))?;
    let older_models: Vec<LlmModel> = load_file(&data_dir.join("older_models.json"))?;
    let closing_models: Vec<ClosingModel> = load_file(&data_dir.join("closing_models.json"))?;
    let coming_changes: Vec<ComingChange> = load_file(&data_dir.join("coming_changes.json"))?;
    let spend_limits: Vec<SpendLimit> = load_file(&data_dir.join("spend_limits.json"))?;
    let project_rules: Vec<ProjectRule> = load_file(&data_dir.join("project_rules.json"))?;
    let copilot: CopilotRules = load_file(&data_dir.join("copilot.json"))?;
    let github_actions: ActionsRules = load_file(&data_dir.join("github_actions.json"))?;
    let log_costs: Vec<LogRule> = load_file(&data_dir.join("log_costs.json"))?;
    let transcription: Vec<TranscriptionModel> = load_file(&data_dir.join("transcription.json"))?;
    let text_to_speech: Vec<SpeechModel> = load_file(&data_dir.join("text_to_speech.json"))?;
    let image_generation: Vec<ImageModel> = load_file(&data_dir.join("image_generation.json"))?;
    let embeddings: Vec<EmbeddingModel> = load_file(&data_dir.join("embeddings.json"))?;
    let vector_stores: Vec<VectorStore> = load_file(&data_dir.join("vector_stores.json"))?;
    let sandboxes: Vec<Sandbox> = load_file(&data_dir.join("sandboxes.json"))?;
    let search_apis: Vec<SearchApi> = load_file(&data_dir.join("search_apis.json"))?;
    let presets: Vec<Preset> = load_file(&data_dir.join("presets.json"))?;
    let changelog: Vec<ChangelogEntry> = load_file(&data_dir.join("changelog.json"))?;
    let app_hosts: Vec<AppHost> = load_file(&data_dir.join("app_hosts.json"))?;
    let server_lists: Vec<ServerList> = load_file(&data_dir.join("server_lists.json"))?;
    let open_models: Vec<OpenModel> = load_file(&data_dir.join("open_models.json"))?;
    let model_hosts: Vec<ModelHost> = load_file(&data_dir.join("model_hosts.json"))?;
    let coding_plans: Vec<CodingTool> = load_file(&data_dir.join("coding_plans.json"))?;
    let job_services: Vec<JobService> = load_file(&data_dir.join("job_services.json"))?;
    let cron_services: Vec<CronService> = load_file(&data_dir.join("cron_services.json"))?;
    let support_plans: Vec<SupportVendor> = load_file(&data_dir.join("support_plans.json"))?;
    let support_included: Vec<SupportIncluded> = load_file(&data_dir.join("support_included.json"))?;
    let old_versions: Vec<OldVersionOffer> = load_file(&data_dir.join("old_versions.json"))?;
    let old_version_hosts: Vec<OldVersionHost> = load_file(&data_dir.join("old_version_hosts.json"))?;
    let redis_hosts: Vec<RedisHost> = load_file(&data_dir.join("redis_hosts.json"))?;
    let redis_extended_support: RedisExtendedSupport = load_file(&data_dir.join("redis_extended_support.json"))?;
    let kubernetes_hosts: Vec<KubernetesHost> = load_file(&data_dir.join("kubernetes_hosts.json"))?;
    let mut updates: Vec<RecordUpdate> = load_file(&data_dir.join("updates.json"))?;
    updates.sort_by(|a, b| b.date.cmp(&a.date));
    let ds = Dataset { services, storage, payments, models, older_models, closing_models, coming_changes, spend_limits, project_rules, copilot, github_actions, log_costs, transcription, text_to_speech, image_generation, embeddings, vector_stores, sandboxes, search_apis, app_hosts, server_lists, open_models, model_hosts, coding_plans, job_services, cron_services, support_plans, support_included, old_versions, old_version_hosts, redis_hosts, redis_extended_support, kubernetes_hosts, credits, presets, changelog, updates };
    validate_dataset(&ds)?;
    Ok(ds)
}

fn load_file<T: serde::de::DeserializeOwned>(path: &Path) -> Result<T, String> {
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("failed reading {}: {}", path.display(), e))?;
    serde_json::from_str(&raw).map_err(|e| format!("invalid schema in {}: {}", path.display(), e))
}

fn load_dir<T: serde::de::DeserializeOwned>(dir: &Path) -> Result<Vec<T>, String> {
    let mut out = Vec::new();
    let entries = fs::read_dir(dir)
        .map_err(|e| format!("failed reading dir {}: {}", dir.display(), e))?;
    for entry in entries {
        let path = entry.map_err(|e| e.to_string())?.path();
        if path.extension().and_then(|s| s.to_str()) == Some("json") {
            out.push(load_file(&path)?);
        }
    }
    Ok(out)
}

/// Parts of the world by which servers are compared. Asia includes Australia.
const SERVER_AREAS: [&str; 4] = ["usa", "europe", "asia", "other"];

pub fn validate_date(s: &str, ctx: &str) -> Result<(), String> {
    let b = s.as_bytes();
    let ok = b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit());
    if !ok {
        return Err(format!("invalid YYYY-MM-DD date '{}' in {}", s, ctx));
    }
    Ok(())
}

/// Steps in order, where the last one costs something and has no end.
fn paid_to_the_end(steps: &[PriceStep]) -> bool {
    let ends: Vec<u64> = steps.iter().map(|s| if s.up_to == 0 { u64::MAX } else { s.up_to }).collect();
    ends.last() == Some(&u64::MAX) && ends.windows(2).all(|w| w[0] < w[1]) && steps.last().is_some_and(|s| s.usd > 0.0)
}

fn validate_closing(ds: &Dataset, day: &str, id: &str, api_name: &str) -> Result<(), String> {
    validate_date(day, id)?;
    if !ds.closing_models.iter().any(|c| c.date == day && c.api_names.iter().any(|n| n == api_name)) {
        return Err(format!("model {id} closes on a day that closing_models.json does not have"));
    }
    Ok(())
}

pub fn validate_dataset(ds: &Dataset) -> Result<(), String> {
    let mut svc_ids = HashSet::new();
    for s in &ds.services {
        validate_date(&s.last_verified, &s.id)?;
        if s.tiers.is_empty() {
            return Err(format!("service {} has no tiers", s.id));
        }
        if !s.official_url.starts_with("https://") {
            return Err(format!("service {} URL must use https://", s.id));
        }
        if !svc_ids.insert(s.id.as_str()) {
            return Err(format!("duplicate service id {}", s.id));
        }
    }
    for s in &ds.services {
        if (s.category == "auth") != s.sso.is_some() {
            return Err(format!("service {} needs SSO prices exactly when it is an auth service", s.id));
        }
        if (s.category == "auth") != s.tiers.iter().any(|t| t.mfa_included) {
            return Err(format!("service {} needs a plan with MFA exactly when it is an auth service", s.id));
        }
        for p in s.sso.iter().flat_map(|x| &x.plans) {
            let last = p.connection_steps.last().map_or(p.included_connections, |x| x.up_to);
            let rising = p.connection_steps.windows(2).all(|w| w[0].up_to < w[1].up_to);
            if !rising || last != p.max_connections || p.base_usd < 0.0 || p.user_usd < 0.0 {
                return Err(format!("service {} SSO plan {} must price every connection up to its limit", s.id, p.name));
            }
        }
        if (s.category == "database") != s.database_engine.is_some() {
            return Err(format!("service {} needs a database engine exactly when it is a database", s.id));
        }
        for t in &s.tiers {
            if t.usage_credit_is_cap && t.usage_credit_usd == 0.0 {
                return Err(format!("tier {} of {} stops at a usage credit it does not have", t.id, s.id));
            }
            if t.db_cap_gb > 0.0 && (t.db_cap_gb < t.max_db_gb || t.db_overage_per_gb_usd == 0.0) {
                return Err(format!("tier {} of {} caps its storage below what it includes, or without selling more", t.id, s.id));
            }
            let mut previous = (t.db_memory_gb, 0.0);
            for size in &t.db_sizes {
                if previous.0 == 0.0 || size.memory_gb <= previous.0 || size.extra_usd <= previous.1 {
                    return Err(format!("tier {} of {} needs a base memory and database sizes in rising order", t.id, s.id));
                }
                previous = (size.memory_gb, size.extra_usd);
            }
        }
        if let Some(alt) = &s.cheaper_alternative_id {
            if !svc_ids.contains(alt.as_str()) {
                return Err(format!("service {} references missing alt {}", s.id, alt));
            }
        }
        if let Some(host) = &s.bundled_with_id {
            if !ds.services.iter().any(|h| h.id == *host && h.category == "database") {
                return Err(format!("service {} must be bundled with a tracked database, not {}", s.id, host));
            }
        }
    }
    for s in &ds.services {
        let host = s.shares_workspace_with_id.as_ref();
        if host.is_some_and(|id| !ds.services.iter().any(|h| h.id == *id && h.category == "hosting")) {
            return Err(format!("service {} must share a workspace with a tracked host", s.id));
        }
        for t in &s.tiers {
            if t.workspace_fee_usd < 0.0 || t.workspace_fee_usd > t.base_usd || (t.workspace_fee_usd > 0.0 && host.is_none()) {
                return Err(format!("tier {} of {} has a workspace fee that is not part of a shared base price", t.id, s.id));
            }
        }
    }
    let c = &ds.copilot;
    validate_date(&c.last_verified, "copilot")?;
    if c.credit_usd <= 0.0 || c.plans.is_empty() || c.models.is_empty() {
        return Err("copilot needs a credit price, plans and models".into());
    }
    let s = &c.sources;
    if [&s.models, &s.plans, &s.individuals, &s.organizations, &s.reviews, &s.review_default].iter().any(|u| !u.starts_with("https://")) {
        return Err("copilot has a source that is not https://".into());
    }
    if c.reviews.iter().map(|r| r.id.as_str()).ne(["lite", "balanced", "max"]) || c.reviews.iter().any(|r| r.low_usd > r.average_usd || r.average_usd > r.high_usd) {
        return Err("copilot reviews must be lite, balanced and max, each with its average inside its range".into());
    }
    if let Some(p) = c.plans.iter().find(|p| p.price_usd < 0.0 || (p.price_usd == 0.0 && p.credits > 0.0) || p.flex_credits > p.credits || !matches!(p.sold_to.as_str(), "person" | "seat")) {
        return Err(format!("copilot plan {} has an invalid price, credits or buyer", p.id));
    }
    let mut copilot_ids = HashSet::new();
    for m in &c.models {
        let long = [m.long_context_input_per_1m_usd, m.long_context_cached_input_per_1m_usd, m.long_context_output_per_1m_usd];
        let rates = m.cached_input_per_1m_usd > 0.0 && m.cached_input_per_1m_usd < m.input_per_1m_usd && m.input_per_1m_usd < m.output_per_1m_usd;
        if !copilot_ids.insert(m.id.as_str()) || !rates || long.iter().any(|r| r.is_some() != m.long_context_threshold_tokens.is_some()) {
            return Err(format!("copilot model {} is a duplicate or has inconsistent rates", m.id));
        }
        if m.plans.is_empty() || m.plans.iter().any(|id| !c.plans.iter().any(|p| p.id == *id)) {
            return Err(format!("copilot model {} has no plan or an unknown one", m.id));
        }
        if m.model_id.as_ref().is_some_and(|id| !ds.models.iter().chain(&ds.older_models).any(|x| x.id == *id)) {
            return Err(format!("copilot model {} names an unknown model", m.id));
        }
    }

    let mut log_ids = HashSet::new();
    let a = &ds.github_actions;
    validate_date(&a.last_verified, "github actions")?;
    let s = &a.sources;
    if [&s.rates, &s.billing, &s.runners, &s.limits, &s.budgets, &s.artifacts].iter().any(|u| !u.starts_with("https://")) {
        return Err("github actions has a source that is not https://".into());
    }
    if a.storage_usd_per_gb_month <= 0.0 || a.cache_usd_per_gb_month <= 0.0 || a.artifact_days_default == 0 || a.artifact_days_default > a.artifact_days_max {
        return Err("github actions needs a storage price and a retention inside its limit".into());
    }
    let mut action_ids = HashSet::new();
    if a.plans.is_empty() || a.plans.iter().any(|p| !action_ids.insert(p.id.as_str()) || p.included_usd <= 0.0 || p.storage_mb == 0) {
        return Err("github actions has a duplicate plan, or one that includes nothing".into());
    }
    if a.runners.is_empty() || a.runners.iter().any(|r| !action_ids.insert(r.id.as_str()) || r.usd_per_minute <= 0.0 || r.max_minutes == 0 || r.label.is_none() != r.larger) {
        return Err("github actions has a duplicate runner, or one without a price, limit or label".into());
    }
    for r in &ds.log_costs {
        validate_date(&r.last_verified, &r.id)?;
        if !log_ids.insert(r.id.as_str()) || r.plans.is_empty() || r.sources.is_empty() || r.sources.iter().any(|u| !u.starts_with("https://")) || !matches!(r.kind.as_str(), "platform" | "tool") {
            return Err(format!("log rule {} is a duplicate, or has no plan, no https:// source or no known kind", r.id));
        }
        if r.service_id.as_ref().is_some_and(|id| !ds.services.iter().any(|s| s.id == *id)) {
            return Err(format!("log rule {} names an unknown service", r.id));
        }
        for p in &r.plans {
            for steps in [&p.gb_steps, &p.gb_month_steps, &p.error_steps] {
                let ends: Vec<u64> = steps.iter().map(|s| if s.up_to == 0 { u64::MAX } else { s.up_to }).collect();
                if ends.windows(2).any(|w| w[0] >= w[1]) || ends.last().is_some_and(|e| (*e == u64::MAX) == p.stops_at_included) {
                    return Err(format!("log rule {} plan {} has steps out of order or without the right end", r.id, p.name));
                }
            }
            if (p.kept_days > 0.0) == p.gb_month_steps.is_empty() {
                return Err(format!("log rule {} plan {} needs the days it bills for", r.id, p.name));
            }
        }
    }

    let mut transcription_ids = HashSet::new();
    for m in &ds.transcription {
        validate_date(&m.last_verified, &m.id)?;
        if !transcription_ids.insert(m.id.as_str()) || !m.source_url.starts_with("https://") {
            return Err(format!("speech-to-text model {} is a duplicate or has no https:// source", m.id));
        }
        if !paid_to_the_end(&m.minute_steps) {
            return Err(format!("speech-to-text model {} needs price steps in order, the last one paid and without an end", m.id));
        }
        if m.plan_usd < 0.0 || (m.plan_usd > 0.0 && m.minute_steps[0].usd > 0.0) || [m.speaker_labels_usd_per_minute, m.translation_usd_per_minute].iter().flatten().any(|usd| *usd < 0.0) {
            return Err(format!("speech-to-text model {} has a negative price, or a plan without free minutes", m.id));
        }
        if m.translation_timestamps.is_some() && m.translation_usd_per_minute.is_none() {
            return Err(format!("speech-to-text model {} has times for a translation it does not make", m.id));
        }
        if let Some(day) = &m.closes {
            validate_closing(ds, day, &m.id, &m.name)?;
        }
    }

    let mut speech_ids = HashSet::new();
    for m in &ds.text_to_speech {
        validate_date(&m.last_verified, &m.id)?;
        if !speech_ids.insert(m.id.as_str()) || !m.source_url.starts_with("https://") {
            return Err(format!("text-to-speech model {} is a duplicate or has no https:// source", m.id));
        }
        if !paid_to_the_end(&m.million_character_steps) {
            return Err(format!("text-to-speech model {} needs price steps in order, the last one paid and without an end", m.id));
        }
        if m.usd_per_audio_minute < 0.0 || m.plan_usd < 0.0 || (m.plan_usd > 0.0 && m.million_character_steps[0].usd > 0.0) {
            return Err(format!("text-to-speech model {} has a negative price, or a plan without free characters", m.id));
        }
        if let Some(day) = &m.closes {
            validate_closing(ds, day, &m.id, &m.name)?;
        }
    }

    let mut image_ids = HashSet::new();
    for m in &ds.image_generation {
        validate_date(&m.last_verified, &m.id)?;
        if !image_ids.insert(m.id.as_str()) || !m.source_url.starts_with("https://") || m.api_names.is_empty() {
            return Err(format!("image model {} is a duplicate or has no API name or https:// source", m.id));
        }
        let prices: Vec<f64> = [m.usd_1k, m.usd_2k, m.usd_4k].into_iter().flatten().collect();
        if prices.is_empty() || prices.iter().any(|usd| *usd <= 0.0) {
            return Err(format!("image model {} needs a price for one size, and only prices above zero", m.id));
        }
        if m.free_usd_per_day < 0.0 || m.plan_usd < 0.0 || (m.plan_usd > 0.0 && m.free_usd_per_day == 0.0) || m.batch_discount_pct.is_some_and(|pct| !(pct > 0.0 && pct < 100.0)) {
            return Err(format!("image model {} has a plan without free pictures, or a discount outside 0 to 100", m.id));
        }
        if let Some(day) = &m.closes {
            validate_closing(ds, day, &m.id, &m.api_names[0])?;
        }
    }

    let mut embedding_ids = HashSet::new();
    for m in &ds.embeddings {
        validate_date(&m.last_verified, &m.id)?;
        if !embedding_ids.insert(m.id.as_str()) || !m.source_url.starts_with("https://") || m.api_name.is_empty() {
            return Err(format!("embedding model {} is a duplicate or has no API name or https:// source", m.id));
        }
        if m.usd_per_1m_tokens <= 0.0 || m.dimensions == 0 || m.max_input_tokens == Some(0) {
            return Err(format!("embedding model {} needs a price, a vector length and an input limit above zero", m.id));
        }
        if m.free_usd_per_day < 0.0 || m.free_tokens_once < 0.0 || m.plan_usd < 0.0 || (m.plan_usd > 0.0 && m.free_usd_per_day == 0.0) || m.batch_discount_pct.is_some_and(|pct| !(pct > 0.0 && pct < 100.0)) {
            return Err(format!("embedding model {} has a plan without free tokens, or a discount outside 0 to 100", m.id));
        }
        if let Some(day) = &m.closes {
            validate_closing(ds, day, &m.id, &m.api_name)?;
        }
    }

    let mut store_ids = HashSet::new();
    for s in &ds.vector_stores {
        validate_date(&s.last_verified, &s.id)?;
        if !store_ids.insert(s.id.as_str()) || s.plans.is_empty() || s.sources.is_empty() || s.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("vector database {} is a duplicate or has no plans or https:// source", s.id));
        }
        let ordered = |ends: &[u64]| ends.last() == Some(&0) && ends[..ends.len() - 1].iter().all(|end| *end > 0) && ends[..ends.len() - 1].windows(2).all(|w| w[0] < w[1]);
        let scan: Vec<u64> = s.scan.steps.iter().map(|step| step.up_to).collect();
        if !ordered(&scan) || s.scan.minimum_gb < 0.0 || s.scan.steps.iter().any(|step| !(step.share > 0.0 && step.share <= 1.0)) {
            return Err(format!("vector database {} needs search steps in order, the last one without an end, with shares up to 1", s.id));
        }
        for p in &s.plans {
            if p.base_usd < 0.0 || p.minimum_usd < 0.0 || p.meters.iter().any(|m| !ordered(&m.steps.iter().map(|step| step.up_to).collect::<Vec<_>>()) || m.steps.iter().any(|step| step.usd < 0.0) || m.limit.is_some_and(|most| most <= 0.0)) {
                return Err(format!("plan {} of {} has a negative price, a limit of zero, or price steps out of order", p.name, s.id));
            }
            for server in &p.servers {
                if server.extra_usd < 0.0 || server.holds.is_empty() || server.holds.windows(2).any(|w| w[0].dimensions >= w[1].dimensions || w[0].vectors < w[1].vectors) {
                    return Err(format!("server {} of {} needs vector lengths in order, longer ones with no more vectors", server.name, s.id));
                }
            }
            if p.servers.windows(2).any(|w| w[0].extra_usd >= w[1].extra_usd) {
                return Err(format!("servers of {} are not in order of price", s.id));
            }
        }
    }

    let mut open_ids = HashSet::new();
    for m in &ds.open_models {
        if !open_ids.insert(m.id.as_str()) || m.name.is_empty() || m.family.is_empty() || !m.family.chars().all(|c| c.is_ascii_lowercase() || c == '-') {
            return Err(format!("open model {} is a duplicate or has no name or family", m.id));
        }
        if !ds.model_hosts.iter().any(|h| h.prices.iter().any(|p| p.model == m.id)) {
            return Err(format!("no host sells open model {}", m.id));
        }
    }
    let mut job_ids = HashSet::new();
    for j in &ds.job_services {
        validate_date(&j.last_verified, &j.id)?;
        if !job_ids.insert(j.id.as_str()) || j.name.is_empty() || j.unit.is_empty() || j.counts.is_empty() || j.retry.is_empty() || j.runs_on.is_empty() || j.plans.is_empty() {
            return Err(format!("job service {} is a duplicate, has no plans, or does not say what it counts or where the code runs", j.id));
        }
        if j.sources.is_empty() || j.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("job service {} has no https:// source", j.id));
        }
        if j.units_run.is_some() != j.units_step.is_some() || (j.units_one.is_none() && j.units_run.is_none()) || [j.units_one, j.units_run, j.units_step].iter().flatten().any(|n| *n < 0.0) {
            return Err(format!("job service {} does not say what a job counts", j.id));
        }
        if j.hour_usd.is_some_and(|usd| usd <= 0.0) || j.min_seconds < 0.0 || (j.hour_usd.is_none() && j.min_seconds > 0.0) || (j.job_unit.is_none() && j.plans.iter().any(|p| p.job_usd_per_million.is_some())) {
            return Err(format!("job service {} has a machine for nothing, or a price for something it does not name", j.id));
        }
        for p in &j.plans {
            if p.name.is_empty() || [p.base_usd, p.units, p.credit_usd, p.fee_pct, p.fee_credit_usd, p.jobs, p.job_usd_per_million.unwrap_or(0.0)].iter().any(|n| *n < 0.0) {
                return Err(format!("plan {} of {} has no name or a negative number", p.name, j.id));
            }
            if p.stops && p.credit_usd <= 0.0 || p.prices.windows(2).any(|w| w[0].up_to.is_none_or(|a| w[1].up_to.is_some_and(|b| b <= a))) || p.prices.iter().any(|x| x.usd_per_million <= 0.0) {
                return Err(format!("plan {} of {} stops without a credit, or has price steps out of order", p.name, j.id));
            }
        }
    }
    let mut cron_ids = HashSet::new();
    for c in &ds.cron_services {
        validate_date(&c.last_verified, &c.id)?;
        if !cron_ids.insert(c.id.as_str()) || [&c.name, &c.free, &c.paid, &c.often, &c.runs_on].iter().any(|text| text.is_empty()) {
            return Err(format!("cron service {} is a duplicate or has an empty field", c.id));
        }
        if c.sources.is_empty() || c.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("cron service {} has no https:// source", c.id));
        }
    }
    let mut support_ids = HashSet::new();
    for v in &ds.support_plans {
        validate_date(&v.last_verified, &v.id)?;
        if !support_ids.insert(v.id.as_str()) || [&v.name, &v.free, &v.counts, &v.note].iter().any(|text| text.is_empty()) || v.plans.iter().all(|p| p.ended.is_some()) {
            return Err(format!("support of {} is a duplicate, has an empty field or sells no plan", v.id));
        }
        if v.sources.is_empty() || v.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("support of {} has no https:// source", v.id));
        }
        let mut names = HashSet::new();
        for p in &v.plans {
            if !names.insert(p.name.as_str()) || p.name.is_empty() || p.answer.is_empty() || p.min_usd < 0.0 || p.urgent_minutes <= 0.0 {
                return Err(format!("support plan {} of {} is a duplicate, has no price or says nothing about the answer", p.name, v.id));
            }
            if let Some(day) = &p.ended {
                validate_date(day, &v.id)?;
            }
            // Each step starts where the one before it ends, and the last one covers every bill.
            let rising = p.rates.windows(2).all(|w| w[0].up_to_usd.is_some_and(|a| w[1].up_to_usd.is_none_or(|b| b > a)));
            if !rising || p.rates.last().is_some_and(|r| r.up_to_usd.is_some()) || p.rates.iter().any(|r| r.pct <= 0.0 || r.pct >= 100.0) {
                return Err(format!("support plan {} of {} has steps out of order, or none for a large bill", p.name, v.id));
            }
        }
    }
    let mut included_ids = HashSet::new();
    for h in &ds.support_included {
        validate_date(&h.last_verified, &h.id)?;
        if !included_ids.insert(h.id.as_str()) || [&h.name, &h.plan, &h.answer].iter().any(|text| text.is_empty()) {
            return Err(format!("included support of {} is a duplicate or has an empty field", h.id));
        }
        if h.service_id.as_deref().is_some_and(|id| !svc_ids.contains(id)) {
            return Err(format!("included support of {} names a service that does not exist", h.id));
        }
        if h.sources.is_empty() || h.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("included support of {} has no https:// source", h.id));
        }
    }

    let mut offer_ids = HashSet::new();
    for o in &ds.old_versions {
        validate_date(&o.last_verified, &o.id)?;
        if !offer_ids.insert(o.id.as_str()) || [&o.service, &o.engine, &o.standby, &o.opt_out, &o.after].iter().any(|text| text.is_empty()) || o.versions.is_empty() {
            return Err(format!("old versions of {} are a duplicate or have an empty field", o.id));
        }
        if o.regions.iter().map(|r| r.id.as_str()).ne(["us", "eu"]) || o.regions.iter().any(|r| r.name.is_empty() || r.first_usd <= 0.0 || r.third_usd.is_some_and(|t| t <= r.first_usd)) {
            return Err(format!("old versions of {} need a price in the US and in Europe, and a higher one in the third year", o.id));
        }
        if o.service_id.as_deref().is_some_and(|id| !svc_ids.contains(id)) {
            return Err(format!("old versions of {} name a service that does not exist", o.id));
        }
        if o.sources.is_empty() || o.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("old versions of {} have no https:// source", o.id));
        }
        let mut names = HashSet::new();
        for v in &o.versions {
            for day in [Some(&v.from), v.third.as_ref(), Some(&v.end)].into_iter().flatten() {
                validate_date(day, &o.id)?;
            }
            let ordered = v.from < v.end && v.third.as_ref().is_none_or(|t| *t > v.from && *t < v.end);
            if !names.insert(v.version.as_str()) || !ordered || (v.third.is_some() && o.regions.iter().any(|r| r.third_usd.is_none())) {
                return Err(format!("version {} of {} is a duplicate, has days out of order or no price for its third year", v.version, o.id));
            }
        }
    }
    let mut old_host_ids = HashSet::new();
    for h in &ds.old_version_hosts {
        validate_date(&h.last_verified, &h.id)?;
        if !old_host_ids.insert(h.id.as_str()) || [&h.name, &h.policy, &h.dates].iter().any(|text| text.is_empty()) {
            return Err(format!("old versions at {} are a duplicate or have an empty field", h.id));
        }
        if h.service_id.as_deref().is_some_and(|id| !svc_ids.contains(id)) {
            return Err(format!("old versions at {} name a service that does not exist", h.id));
        }
        if h.sources.is_empty() || h.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("old versions at {} have no https:// source", h.id));
        }
    }

    let mut kubernetes_ids = HashSet::new();
    for h in &ds.kubernetes_hosts {
        validate_date(&h.last_verified, &h.id)?;
        if !kubernetes_ids.insert(h.id.as_str()) || [&h.name, &h.vendor, &h.promise, &h.extras, &h.old, &h.note].iter().any(|text| text.is_empty()) {
            return Err(format!("the Kubernetes of {} is a duplicate or has an empty field", h.id));
        }
        if h.service_id.as_deref().is_some_and(|id| !svc_ids.contains(id)) {
            return Err(format!("the Kubernetes of {} names a service that does not exist", h.id));
        }
        if h.sources.is_empty() || h.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("the Kubernetes of {} has no https:// source", h.id));
        }
        let mut names = HashSet::new();
        if !h.tiers.iter().any(|t| t.safe) || h.tiers.iter().any(|t| t.name.is_empty() || !names.insert(t.name.as_str()) || t.usd < 0.0 || t.credit_usd < 0.0 || t.old_usd.is_some_and(|usd| usd < 0.0)) {
            return Err(format!("the Kubernetes of {} has no tier for production, two with one name, or a price below 0", h.id));
        }
        names.clear();
        if h.nodes.iter().any(|n| !names.insert(n.name.as_str()) || n.usd <= 0.0 || n.vcpus == 0 || n.memory_gb <= 0.0) || !h.nodes.iter().any(|n| n.system && !n.shared) {
            return Err(format!("the nodes of the Kubernetes of {} have a duplicate or an empty one, or none for the system", h.id));
        }
        if h.disks.first().is_some_and(|d| d.from_vcpus > 1) || h.disks.iter().any(|d| d.usd <= 0.0) || h.disks.windows(2).any(|w| w[0].from_vcpus >= w[1].from_vcpus) {
            return Err(format!("the disks of the Kubernetes of {} are free, out of order or leave out the small nodes", h.id));
        }
        if h.address_usd < 0.0 || h.balancer_usd <= 0.0 {
            return Err(format!("the Kubernetes of {} has a price below 0, or no load balancer", h.id));
        }
        for v in &h.versions {
            validate_date(&v.normal_until, &h.id)?;
            validate_date(&v.ends, &h.id)?;
        }
        if h.versions.iter().any(|v| v.normal_until >= v.ends) || h.versions.windows(2).any(|w| w[0].normal_until <= w[1].normal_until || w[0].ends <= w[1].ends) {
            return Err(format!("the versions of the Kubernetes of {} are out of order", h.id));
        }
    }
    let mut redis_ids = HashSet::new();
    for h in &ds.redis_hosts {
        validate_date(&h.last_verified, &h.id)?;
        if !redis_ids.insert(h.id.as_str()) || [&h.name, &h.variant, &h.engine, &h.room, &h.standby, &h.disk, &h.full].iter().any(|text| text.is_empty()) {
            return Err(format!("the Redis of {} is a duplicate or has an empty field", h.id));
        }
        if h.service_id.as_deref().is_some_and(|id| !svc_ids.contains(id)) {
            return Err(format!("the Redis of {} names a service that does not exist", h.id));
        }
        if h.sources.is_empty() || h.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("the Redis of {} has no https:// source", h.id));
        }
        if h.plans.is_empty() == h.usage.is_none() {
            return Err(format!("the Redis of {} needs either plans or a price for use", h.id));
        }
        if h.usage.as_ref().is_some_and(|u| u.usd_per_gb <= 0.0 || u.pair_usd_per_gb.is_some_and(|usd| usd < u.usd_per_gb) || u.max_gb.is_some_and(|gb| gb <= u.min_gb)) {
            return Err(format!("the Redis of {} has no price for its memory, a copy that makes it cheaper, or no room", h.id));
        }
        let mut names = HashSet::new();
        for p in &h.plans {
            let room = if p.per_gb { p.data_gb >= p.memory_gb } else { p.data_gb <= p.memory_gb };
            let pair = p.pair_usd.is_some() == p.pair_data_gb.is_some() && p.pair_usd.is_none_or(|usd| usd >= p.usd) && p.pair_data_gb.is_none_or(|gb| gb > 0.0 && gb <= p.data_gb);
            if !names.insert(p.name.as_str()) || p.usd < 0.0 || p.data_gb <= 0.0 || !room || !pair {
                return Err(format!("plan {} of the Redis of {} is a duplicate, or its sizes or prices do not fit together", p.name, h.id));
            }
        }
    }
    let old = &ds.redis_extended_support;
    validate_date(&old.last_verified, "redis_extended_support")?;
    if old.place.is_empty() || old.versions.is_empty() || old.sources.is_empty() || old.sources.iter().any(|url| !url.starts_with("https://")) {
        return Err("the extended support of Redis has an empty field or no https:// source".into());
    }
    for v in &old.versions {
        for day in [Some(&v.from), v.third.as_ref(), Some(&v.end)].into_iter().flatten() {
            validate_date(day, "redis_extended_support")?;
        }
        if v.from >= v.end || v.third.as_ref().is_none_or(|t| *t <= v.from || *t >= v.end) {
            return Err(format!("the days of Redis OSS {} are out of order", v.version));
        }
    }
    for n in &old.nodes {
        // AWS rounds the charge of an hour to a tenth of a cent.
        let share = |usd: f64, pct: f64| (usd - n.redis_usd * pct / 100.0).abs() < 0.0011;
        if !share(n.first_usd, old.first_pct) || !share(n.third_usd, old.third_pct) || n.valkey_usd >= n.redis_usd || n.memory_gb <= 0.0 {
            return Err(format!("the extra charge of {} is not its share of the normal price, or Valkey is not cheaper", n.name));
        }
    }

    let mut host_ids = HashSet::new();
    let mut tool_ids = HashSet::new();
    let mut plan_ids = HashSet::new();
    for t in &ds.coding_plans {
        validate_date(&t.last_verified, &t.id)?;
        if !tool_ids.insert(t.id.as_str()) || t.plans.is_empty() || t.models.is_empty() || t.after.is_empty() {
            return Err(format!("coding tool {} is a duplicate, has no plans, or does not say which models it runs or what happens after the included usage", t.id));
        }
        if t.sources.is_empty() || t.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("coding tool {} has no https:// source", t.id));
        }
        if !(0.0..=100.0).contains(&t.model_fee_pct) {
            return Err(format!("coding tool {} adds an impossible fee to the models", t.id));
        }
        for p in &t.plans {
            if !plan_ids.insert(p.id.as_str()) || p.name.is_empty() || p.usage.is_empty() || p.monthly_usd < 0.0 || p.api_credit_usd < 0.0 || p.usage_usd.is_some_and(|n| n < 0.0) || p.amount.is_some_and(|n| n <= 0.0) {
                return Err(format!("plan {} of {} is a duplicate, has no name or usage, or has a negative number", p.id, t.id));
            }
            // A year that costs as much as twelve months is no yearly price, unless it is the only one, and one below half of it is a typing error.
            let year = p.monthly_usd * 12.0;
            if if p.yearly_only { p.yearly_usd != Some(year) } else { p.yearly_usd.is_some_and(|y| y >= year || y < year / 2.0) } {
                return Err(format!("plan {} of {} has a yearly price that does not go with its monthly one", p.id, t.id));
            }
            if p.min_people == 0 || p.max_people.is_some_and(|most| most < p.min_people) || (p.sold_to == CodingBuyer::Person && (p.flat || p.min_people > 1 || p.max_people.is_some())) {
                return Err(format!("plan {} of {} has a number of people that cannot be", p.id, t.id));
            }
            if p.usage_extra && (p.amount.is_some() || p.usage_usd.is_some_and(|n| n > 0.0)) || p.api_credit_team_cap_usd.is_some_and(|cap| p.sold_to == CodingBuyer::Person || p.api_credit_usd <= 0.0 || cap < p.api_credit_usd) {
                return Err(format!("plan {} of {} includes usage that it bills on top, or caps a credit that it does not give", p.id, t.id));
            }
            // The Copilot page has the same plans in data/copilot.json.
            if let Some(c) = p.id.strip_prefix("copilot-").and_then(|id| ds.copilot.plans.iter().find(|c| c.id == id)) {
                if c.price_usd != p.monthly_usd || Some(c.credits / 100.0) != p.usage_usd {
                    return Err(format!("plan {} differs from data/copilot.json", p.id));
                }
            }
        }
        for f in t.former.iter().flat_map(|f| &f.plans) {
            if f.monthly_usd < 0.0 || !t.plans.iter().any(|p| p.id == f.now) {
                return Err(format!("the former plan {} of {} has a negative price or points to no plan", f.name, t.id));
            }
        }
    }

    for h in &ds.model_hosts {
        validate_date(&h.last_verified, &h.id)?;
        if !host_ids.insert(h.id.as_str()) || h.prices.is_empty() || h.sources.is_empty() || h.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("model host {} is a duplicate or has no prices or https:// source", h.id));
        }
        if h.makes.as_ref().is_some_and(|maker| !ds.open_models.iter().any(|m| m.maker == *maker)) {
            return Err(format!("model host {} makes none of the open models", h.id));
        }
        if h.free_models.iter().any(|id| h.free.is_none() || !h.prices.iter().any(|p| p.model == *id)) {
            return Err(format!("{} gives away a model that it does not sell, or does not say how much", h.id));
        }
        let mut offers = HashSet::new();
        for p in &h.prices {
            if !open_ids.contains(p.model.as_str()) || !offers.insert((p.model.as_str(), p.when.as_deref())) {
                return Err(format!("{} lists {} twice, or it is not an open model", h.id, p.model));
            }
            if p.input_per_1m_usd <= 0.0 || p.output_per_1m_usd <= 0.0 || p.max_tokens == Some(0) || p.cached_input_per_1m_usd.is_some_and(|usd| !(usd > 0.0 && usd < p.input_per_1m_usd)) {
                return Err(format!("{} on {} needs prices above zero, and repeated input below new input", p.model, h.id));
            }
            if p.cached_at_most && p.note.is_none() || p.max_output_tokens == Some(0) {
                return Err(format!("{} on {} does not explain its price for repeated input, or allows no answer", p.model, h.id));
            }
            if p.long.as_ref().is_some_and(|l| l.above_tokens == 0 || l.input_per_1m_usd <= p.input_per_1m_usd || l.output_per_1m_usd < p.output_per_1m_usd || l.cached_input_per_1m_usd.is_some_and(|usd| !(usd > 0.0 && usd < l.input_per_1m_usd))) {
                return Err(format!("{} on {} needs a higher price for long prompts", p.model, h.id));
            }
        }
    }

    let mut search_ids = HashSet::new();
    for a in &ds.search_apis {
        validate_date(&a.last_verified, &a.id)?;
        if let Some(day) = &a.closes {
            validate_date(day, &a.id)?;
        }
        if !search_ids.insert(a.id.as_str()) || a.plans.is_empty() || a.returns.is_empty() || a.once_usd < 0.0 || a.once_searches < 0.0 {
            return Err(format!("search API {} is a duplicate, has no plans, does not say what it returns, or has a negative credit", a.id));
        }
        if a.sources.is_empty() || a.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("search API {} has no https:// source", a.id));
        }
        for p in &a.plans {
            if p.name.is_empty() || p.base_usd < 0.0 || p.credit_usd < 0.0 || p.searches < 0.0 || p.months < 1.0 || p.max_searches.is_some_and(|most| most <= 0.0) {
                return Err(format!("plan {} of {} has no name, a negative number or no time", p.name, a.id));
            }
            match &p.extra {
                Some(x) if x.usd < 0.0 || x.searches <= 0.0 => return Err(format!("plan {} of {} has a price for no searches", p.name, a.id)),
                // Without searches, a plan that is bought again would never be enough.
                None if p.searches <= 0.0 || p.credit_usd > 0.0 => return Err(format!("plan {} of {} includes no searches, or credit without a price", p.name, a.id)),
                Some(_) if p.months > 1.0 => return Err(format!("plan {} of {} is a pack and cannot have a price beyond it", p.name, a.id)),
                _ => {}
            }
        }
    }

    let mut listed_vendors = HashSet::new();
    for l in &ds.server_lists {
        validate_date(&l.last_verified, &l.id)?;
        let service = l.service_id.as_ref().map(|id| ds.services.iter().find(|s| s.id == *id));
        if service.is_some_and(|s| s.is_none()) || l.plan_region.is_some() != l.service_id.is_some() {
            return Err(format!("server list {} belongs to a service that is not tracked", l.id));
        }
        if !["TB", "GB", "GiB"].contains(&l.traffic_unit.as_str()) || l.ipv4_usd < 0.0 || l.free_traffic < 0.0 || l.regions.iter().any(|r| r.extra_traffic_usd.is_some_and(|usd| usd <= 0.0)) {
            return Err(format!("server list {} has a wrong unit or price for traffic or addresses", l.id));
        }
        if l.hourly.as_ref().is_some_and(|h| [h.shared_vcpu_usd, h.dedicated_vcpu_usd, h.memory_gb_usd, h.disk_gb_usd].iter().any(|usd| *usd <= 0.0)) {
            return Err(format!("server list {} has an hourly price that is missing", l.id));
        }
        let regions: HashSet<_> = l.regions.iter().map(|r| r.id.as_str()).collect();
        if regions.len() != l.regions.len() || l.plan_region.as_ref().is_some_and(|id| !regions.contains(id.as_str())) || l.regions.iter().any(|r| r.name.is_empty() || r.cities.is_empty() || r.areas.is_empty() || r.areas.iter().any(|a| !SERVER_AREAS.contains(&a.as_str())) || !l.servers.iter().any(|s| s.prices.iter().any(|p| p.region == r.id))) {
            return Err(format!("server list {} has a region that is doubled, unnamed or without a server", l.id));
        }
        let nameless = [&l.name, &l.rules.stopped, &l.rules.billed, &l.rules.backup].iter().any(|text| text.is_empty());
        if !listed_vendors.insert(l.vendor.as_str()) || l.vendor.is_empty() || l.backups.iter().any(|b| b.name.is_empty() || b.pct <= 0.0) || nameless {
            return Err(format!("server list {} is the second one of its vendor, or has no name, rule or price for backups", l.id));
        }
        if l.regions.is_empty() || l.servers.is_empty() || l.sources.is_empty() || l.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("server list {} has no region, server or https:// source", l.id));
        }
        let mut names = HashSet::new();
        for s in &l.servers {
            if s.name.is_empty() || !names.insert(s.name.as_str()) || s.line.is_empty() || s.cpu.as_ref().is_some_and(|c| c.is_empty()) || s.vcpus == 0 || s.memory_gb <= 0.0 || s.disk_gb <= 0.0 || s.prices.is_empty() {
                return Err(format!("server {} of {} is a duplicate or has a missing value", s.name, l.id));
            }
            let mut regions = HashSet::new();
            if s.prices.iter().any(|p| p.usd <= 0.0 || p.eur.is_some_and(|eur| eur <= 0.0) || p.included_traffic.is_some_and(|n| n <= 0.0) || !regions.insert(p.region.as_str()) || !l.regions.iter().any(|r| r.id == p.region)) {
                return Err(format!("server {} of {} has a price that is missing, doubled or in an unknown region", s.name, l.id));
            }
        }
        if l.servers.iter().any(|s| s.prices.iter().any(|p| p.sold_out) && s.available != s.prices.iter().any(|p| !p.sold_out)) {
            return Err(format!("server list {} has a server that is sold out in every region and still available, or on sale somewhere and not available", l.id));
        }
        let (Some(service), Some(plan_region)) = (service.flatten(), &l.plan_region) else { continue };
        // The calculators use the plans of the service, so both have to name the same price. Names like CPX22 have to agree too.
        let coded = l.servers.iter().all(|s| s.name.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit()));
        for t in &service.tiers {
            let listed = l.servers.iter().any(|s| {
                s.available && (!coded || t.name.split(' ').next() == Some(s.name.as_str())) && t.name.contains(&format!("({} vCPU / {} GB)", s.vcpus, s.memory_gb)) && s.prices.iter().any(|p| p.region == *plan_region && (p.usd - t.base_usd).abs() < 1e-9)
            });
            if !listed {
                return Err(format!("plan {} of {} is not in the server list at its price, or is sold out", t.name, service.id));
            }
        }
    }

    let mut app_ids = HashSet::new();
    for h in &ds.app_hosts {
        validate_date(&h.last_verified, &h.id)?;
        if !app_ids.insert(h.id.as_str()) || h.name.is_empty() || h.plans.is_empty() || h.sources.is_empty() || h.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("app host {} is a duplicate or has no name, plan or https:// source", h.id));
        }
        if h.service_id.as_ref().is_some_and(|id| !ds.services.iter().any(|s| s.id == *id && s.category == "hosting")) {
            return Err(format!("app host {} belongs to a hosting service that is not tracked", h.id));
        }
        if (h.kind == AppHostKind::Server) != (h.system_gb > 0.0) || h.system_gb < 0.0 {
            return Err(format!("app host {} has to leave memory for the system of a server, and only there", h.id));
        }
        // Without a size or a meter, an app would look free.
        if h.sizes.is_empty() != h.metered.is_some() {
            return Err(format!("app host {} needs either sizes or a price for use", h.id));
        }
        if h.sizes.windows(2).any(|w| w[0].memory_gb > w[1].memory_gb) || h.sizes.iter().any(|s| s.memory_gb <= 0.0 || s.usd <= 0.0 || s.included_gb < 0.0 || s.cpu.is_empty()) {
            return Err(format!("app host {} has a size without memory, CPU or price, or not from small to big", h.id));
        }
        if h.metered.as_ref().is_some_and(|m| m.memory_usd_per_gb <= 0.0 || m.cpu_usd <= 0.0) {
            return Err(format!("app host {} has a meter without a price", h.id));
        }
        if h.plans.iter().any(|p| p.name.is_empty() || p.fee_usd < 0.0 || p.credit_usd < 0.0 || p.included_gb < 0.0 || p.egress_usd_per_gb.is_some_and(|usd| usd <= 0.0) || (p.hard_stop && p.credit_usd == 0.0)) {
            return Err(format!("app host {} has a plan with a negative or missing value", h.id));
        }
        for p in h.plans.iter().filter(|p| !p.egress_steps.is_empty()) {
            let steps = &p.egress_steps;
            let rising = steps.windows(2).all(|w| w[0].up_to_gb > 0 && (w[1].up_to_gb == 0 || w[0].up_to_gb < w[1].up_to_gb));
            let first = steps.iter().map(|s| s.usd_per_gb).find(|usd| *usd > 0.0);
            if !rising || steps.last().is_some_and(|s| s.up_to_gb != 0) || first != p.egress_usd_per_gb {
                return Err(format!("app host {} has traffic steps out of order, with an end, or with another first price", h.id));
            }
        }
    }
    let mut sandbox_ids = HashSet::new();
    for b in &ds.sandboxes {
        validate_date(&b.last_verified, &b.id)?;
        if !sandbox_ids.insert(b.id.as_str()) || b.plans.is_empty() || b.sources.is_empty() || b.sources.iter().any(|url| !url.starts_with("https://")) {
            return Err(format!("sandbox {} is a duplicate or has no plans or https:// source", b.id));
        }
        let share = |s: f64| (0.0..=1.0).contains(&s);
        let prices = [b.cpu.usd_per_hour, b.cpu.kept_min, b.memory.usd_per_hour, b.memory.kept_min, b.disk.usd_per_gb, b.disk.free_gb, b.start_usd, b.once_usd];
        if prices.iter().any(|n| *n < 0.0) || !share(b.cpu.kept_share) || !share(b.memory.kept_share) || b.cpu.vcpus <= 0.0 || b.disk.hours <= 0.0 {
            return Err(format!("sandbox {} has a negative price, a share outside 0 to 1, or a price for no vCPU or no time", b.id));
        }
        for p in &b.plans {
            let limits = [p.max_vcpu, p.max_memory_gb, p.max_minutes, p.max_open, p.pool_vcpu, p.pool_memory_gb];
            if p.name.is_empty() || p.base_usd < 0.0 || p.credit_usd < 0.0 || p.min_minutes < 0.0 || limits.iter().flatten().any(|most| *most <= 0.0) {
                return Err(format!("plan {} of {} has no name, a negative price or a limit of zero", p.name, b.id));
            }
            // The first size that is big enough has to be the cheapest one.
            let bigger = |w: &[SandboxSize]| w[1].memory_gb >= w[0].memory_gb && w[1].vcpu >= w[0].vcpu && w[1].usd_per_hour >= w[0].usd_per_hour && w[1].cpu_usd_per_hour >= w[0].cpu_usd_per_hour;
            if p.sizes.windows(2).any(|w| !bigger(w)) {
                return Err(format!("sizes of {} on {} are not in order", b.id, p.name));
            }
            // Without a price for an hour or for the processor, a sandbox would look free.
            if p.sizes.iter().any(|s| s.usd_per_hour.is_none() && s.cpu_usd_per_hour.is_none() && b.cpu.usd_per_hour == 0.0) || (p.sizes.is_empty() && b.cpu.usd_per_hour == 0.0) {
                return Err(format!("a size of {} on {} has no price", b.id, p.name));
            }
        }
    }

    let mut rule_ids = HashSet::new();
    for r in &ds.project_rules {
        validate_date(&r.last_verified, &r.service_id)?;
        let Some(svc) = ds.services.iter().find(|s| s.id == r.service_id) else {
            return Err(format!("project rule for unknown service {}", r.service_id));
        };
        if !rule_ids.insert(r.service_id.as_str()) || r.plans.is_empty() || r.sources.is_empty() || r.sources.iter().any(|u| !u.starts_with("https://")) {
            return Err(format!("project rule {} is a duplicate, or has no plan or no https:// source", r.service_id));
        }
        let servers = r.plans.iter().filter(|p| p.billing == ProjectBilling::Server).count();
        if servers > 0 && servers < r.plans.len() {
            return Err(format!("project rule {} mixes servers with other plans", r.service_id));
        }
        for p in &r.plans {
            let Some(tier) = svc.tiers.iter().find(|t| t.id == p.tier_id) else {
                return Err(format!("project rule {} names unknown plan {}", r.service_id, p.tier_id));
            };
            let ok = match p.billing {
                ProjectBilling::Pooled => p.fee_usd == 0.0 && p.hour_usd == 0.0,
                ProjectBilling::Each => p.fee_usd <= tier.base_usd && p.hour_usd == 0.0,
                ProjectBilling::Hourly => p.hour_usd > 0.0,
                ProjectBilling::Server => p.max_projects > 0 && p.fee_usd == 0.0,
            };
            if !ok || (p.beside_paid && p.billing != ProjectBilling::Each) || p.fee_usd < 0.0 || p.credit_usd < 0.0 || p.storage_per_gb_usd < 0.0 {
                return Err(format!("project rule {} plan {} has a value that does not go with its billing", r.service_id, p.tier_id));
            }
        }
    }
    let mut limit_ids = HashSet::new();
    for l in &ds.spend_limits {
        validate_date(&l.last_verified, &l.id)?;
        if !limit_ids.insert(l.id.as_str()) {
            return Err(format!("duplicate spending limit {}", l.id));
        }
        if !["hosting", "database", "llm", "cloud", "auth", "email"].contains(&l.group.as_str()) {
            return Err(format!("spending limit {} has an unknown group {}", l.id, l.group));
        }
        if l.sources.is_empty() || l.sources.iter().any(|u| !u.starts_with("https://")) {
            return Err(format!("spending limit {} needs https:// sources", l.id));
        }
        for id in &l.covers {
            let known = svc_ids.contains(id.as_str()) || ds.storage.iter().any(|s| s.id == *id) || ds.models.iter().any(|m| m.provider == *id);
            if !known || ds.spend_limits.iter().filter(|x| x.covers.contains(id)).count() > 1 {
                return Err(format!("spending limit {} covers {}, which is not tracked or has two records", l.id, id));
            }
        }
        // A limit that acts has to say whether it is on, and one that is off where to set it.
        let on = l.on_by_default;
        if (l.control == SpendControl::Stops && on.is_none()) || (on == Some(false) && l.setup.is_none()) {
            return Err(format!("spending limit {} does not say how to switch it on", l.id));
        }
        if on.is_some() && !matches!(l.control, SpendControl::Stops | SpendControl::Partly | SpendControl::Prepaid) {
            return Err(format!("spending limit {} cannot be on, because nothing stops", l.id));
        }
    }
    let mut storage_ids = HashSet::new();
    for s in &ds.storage {
        validate_date(&s.last_verified, &s.id)?;
        if !storage_ids.insert(s.id.as_str()) || svc_ids.contains(s.id.as_str()) {
            return Err(format!("duplicate storage id {}", s.id));
        }
        if !s.official_url.starts_with("https://") {
            return Err(format!("storage {} URL must use https://", s.id));
        }
        if s.service_id.as_ref().is_some_and(|id| !svc_ids.contains(id.as_str())) {
            return Err(format!("storage {} belongs to a service that is not tracked", s.id));
        }
        // The page prices any size, so one plan must have no upper limit. A policy that ties traffic
        // to the data stored is not a size limit, and neither is a price list that ends at a size.
        if !s.plans.iter().any(|p| !p.stops_at_included && p.max_egress_gb == 0 && p.max_reads == 0) {
            return Err(format!("storage {} has no plan for every size", s.id));
        }
        for p in &s.plans {
            for steps in [&p.stored_steps, &p.egress_steps] {
                let rising = steps.windows(2).all(|w| w[1].up_to_gb == 0 || w[0].up_to_gb < w[1].up_to_gb);
                if !rising || steps.iter().rev().skip(1).any(|x| x.up_to_gb == 0) || steps.last().is_some_and(|x| x.up_to_gb != 0) {
                    return Err(format!("storage {} plan {} must price every GB, in rising steps", s.id, p.name));
                }
            }
            if p.stored_steps.is_empty() != p.stops_at_included || p.cached_pct > 100 || p.base_usd < 0.0 || p.usage_credit_usd < 0.0 {
                return Err(format!("storage {} plan {} has no storage price, or a value out of range", s.id, p.name));
            }
        }
    }
    let mut payment_ids = HashSet::new();
    for s in &ds.payments {
        validate_date(&s.last_verified, &s.id)?;
        if !payment_ids.insert(s.id.as_str()) {
            return Err(format!("duplicate payment service {}", s.id));
        }
        if s.sources.is_empty() || s.sources.iter().chain([&s.official_url]).any(|u| !u.starts_with("https://")) {
            return Err(format!("payment service {} needs https:// sources", s.id));
        }
        let off = s.moving_offer.as_ref().map_or(0.0, |o| o.pct_off);
        if s.plans.is_empty() || s.plans.iter().any(|p| p.pct <= off || p.pct >= 100.0 || p.fixed_usd < 0.0 || p.monthly_usd < 0.0) {
            return Err(format!("payment service {} has no plan, or a rate out of range", s.id));
        }
        for d in s.closes_on.iter().chain(s.moving_offer.iter().filter_map(|o| o.until.as_ref())) {
            validate_date(d, &s.id)?;
        }
    }
    let mut model_ids = HashSet::new();
    for m in ds.models.iter().chain(&ds.older_models) {
        validate_date(&m.last_verified, &m.id)?;
        if !model_ids.insert(m.id.as_str()) {
            return Err(format!("duplicate model id {}", m.id));
        }
        let most = m.max_input_tokens.or(m.context_window_tokens);
        if most.is_none_or(|n| n < 1_000 || m.long_context_threshold_tokens.is_some_and(|t| t >= n)) || m.context_window_tokens.is_some_and(|all| most > Some(all)) || !m.context_source_url.starts_with("https://") {
            return Err(format!("model {} needs a limit for its prompts above its long-context threshold, and the page that states it", m.id));
        }
        if m.cache_write_per_1m_usd.is_some_and(|w| w < m.input_per_1m_usd) {
            return Err(format!("model {} has a cache-write rate below its input rate", m.id));
        }
        if m.cache_write_per_1m_usd.is_some() != m.cache_write_ttl_minutes.is_some() {
            return Err(format!("model {} needs both a cache-write rate and its lifetime, or neither", m.id));
        }
        let writes_long = m.cache_write_per_1m_usd.is_some() && m.long_context_threshold_tokens.is_some();
        if writes_long != m.long_context_cache_write_per_1m_usd.is_some() {
            return Err(format!("model {} needs a long-context cache-write rate exactly when it has both a write rate and a threshold", m.id));
        }
        if m.batch_discount_pct.is_some_and(|p| p <= 0.0 || p >= 100.0) {
            return Err(format!("model {} has a batch discount outside 0 to 100 percent", m.id));
        }
        if let Some(w) = &m.scheduled_cache_write {
            validate_date(&w.effective_date, &format!("{} scheduled_cache_write", m.id))?;
            if w.cache_write_per_1m_usd < m.input_per_1m_usd || m.cache_write_per_1m_usd.is_some() {
                return Err(format!("model {} has a scheduled cache-write rate below its input rate, or next to a current one", m.id));
            }
        }
        if let Some(p) = &m.scheduled_price {
            validate_date(&p.effective_date, &format!("{} scheduled_price", m.id))?;
        }
    }
    if let Some(m) = ds.models.iter().find(|m| m.successor_id.is_some() || m.successor_extra_tokens_pct.is_some() || m.shutdown.is_some()) {
        return Err(format!("model {} has a successor, so it belongs in older_models.json", m.id));
    }
    for m in &ds.older_models {
        let next = ds.models.iter().find(|x| Some(&x.id) == m.successor_id.as_ref());
        if next.is_none_or(|x| x.provider != m.provider) {
            return Err(format!("older model {} needs a successor_id among the current models of its vendor", m.id));
        }
        if let Some(s) = &m.shutdown {
            validate_date(&s.date, &format!("{} shutdown", m.id))?;
            if s.api_names.is_empty() || !s.source_url.starts_with("https://") || !m.successor_recommended {
                return Err(format!("the shutdown of {} needs its API names, a source and the replacement its vendor recommends", m.id));
            }
        }
    }
    let mut closing = HashSet::new();
    for c in &ds.closing_models {
        validate_date(&c.last_verified, &c.id)?;
        validate_date(&c.date, &c.id)?;
        if !closing.insert(c.id.as_str()) {
            return Err(format!("duplicate closing model id {}", c.id));
        }
        if c.api_names.is_empty() || !c.source_url.starts_with("https://") || (c.replacement.is_empty() && c.note.is_empty()) {
            return Err(format!("closing model {} needs its API names, a source and a replacement or a note", c.id));
        }
    }
    let mut coming = HashSet::new();
    for c in &ds.coming_changes {
        validate_date(&c.last_verified, &c.id)?;
        if !coming.insert(c.id.as_str()) {
            return Err(format!("duplicate coming change {}", c.id));
        }
        match &c.date {
            Some(d) if c.when.is_empty() => validate_date(d, &c.id)?,
            None if !c.when.is_empty() => {}
            _ => return Err(format!("coming change {} needs either a day or words for when", c.id)),
        }
        if let Some(last) = &c.until {
            validate_date(last, &c.id)?;
            if c.date.as_ref().is_none_or(|first| first >= last) {
                return Err(format!("coming change {} ends before it starts", c.id));
            }
        }
        if !matches!(c.kind.as_str(), "price" | "billing" | "surcharge" | "offer" | "closes" | "terms") {
            return Err(format!("invalid kind '{}' on coming change {}", c.kind, c.id));
        }
        if c.vendor.is_empty() || c.title.is_empty() || c.change.is_empty() || c.who.is_empty() || !(c.path.is_empty() || c.path.starts_with('/')) {
            return Err(format!("coming change {} needs a vendor, a title, what changes and for whom, and its path one of our pages", c.id));
        }
        if c.sources.is_empty() || c.sources.iter().any(|u| !u.starts_with("https://")) {
            return Err(format!("coming change {} needs the vendor's page", c.id));
        }
        if let Some(id) = c.service_ids.iter().find(|id| !ds.services.iter().any(|s| s.id == **id)) {
            return Err(format!("coming change {} names an unknown service {}", c.id, id));
        }
        // What was free and what comes on top of the bill start at 0, and nothing else does.
        if c.prices.iter().any(|p| p.unit.is_empty() || p.after_usd <= 0.0 || p.after_usd == p.before_usd || (p.before_usd == 0.0) != matches!(c.kind.as_str(), "billing" | "surcharge")) {
            return Err(format!("coming change {} has a price that does not change or does not fit its kind", c.id));
        }
    }
    // A price that a model changes by itself on a day has to be announced there too.
    for m in ds.models.iter().chain(&ds.older_models) {
        let days = [m.scheduled_price.as_ref().map(|s| &s.effective_date), m.scheduled_cache_write.as_ref().map(|s| &s.effective_date)];
        for day in days.into_iter().flatten() {
            if !ds.coming_changes.iter().any(|c| c.vendor == m.provider && c.date.as_ref() == Some(day)) {
                return Err(format!("{} changes on {} and coming_changes.json does not say so", m.id, day));
            }
        }
    }
    let mut names = HashSet::new();
    for n in ds.closing_models.iter().flat_map(|c| &c.api_names).chain(ds.older_models.iter().filter_map(|m| m.shutdown.as_ref()).flat_map(|s| &s.api_names)) {
        if !names.insert(n.as_str()) {
            return Err(format!("the closing model name {} is listed twice", n));
        }
    }
    for m in ds.models.iter().chain(&ds.older_models) {
        if let Some(alt) = &m.cheaper_alternative_id {
            // The swap looks among the current models only.
            if !ds.models.iter().any(|x| &x.id == alt) {
                return Err(format!("model {} references missing alt {}", m.id, alt));
            }
        }
    }
    for c in &ds.credits {
        validate_date(&c.last_verified, &c.id)?;
        if !matches!(c.status.as_str(), "open" | "paused" | "waitlist" | "unconfirmed") {
            return Err(format!("invalid status '{}' on credit {}", c.status, c.id));
        }
        if !matches!(c.company_requirement.as_str(), "none" | "any_registered" | "us_or_eu" | "not_stated") {
            return Err(format!("invalid company_requirement on {}", c.id));
        }
        if !matches!(c.funding_requirement.as_str(), "bootstrapped" | "accelerator_or_vc" | "vc_funded" | "not_stated") {
            return Err(format!("invalid funding_requirement on {}", c.id));
        }
        for target in &c.covers_service_ids {
            if !svc_ids.contains(target.as_str()) && !model_ids.contains(target.as_str()) {
                return Err(format!("credit {} references missing target {}", c.id, target));
            }
        }
    }
    for p in &ds.presets {
        for sid in [&p.hosting_id, &p.database_id, &p.auth_id, &p.email_id] {
            if !svc_ids.contains(sid.as_str()) {
                return Err(format!("preset {} references missing service {}", p.id, sid));
            }
        }
        if p.llm_model_id != "none" && !model_ids.contains(p.llm_model_id.as_str()) {
            return Err(format!("preset {} references missing model {}", p.id, p.llm_model_id));
        }
    }
    for ch in &ds.changelog {
        validate_date(&ch.date, &ch.scope)?;
    }
    // The other sets repeat ids of these, so their records are written as "set:id". Mirrored in web/src/lib/records.ts.
    let within = |set: &'static str| move |id: &String| format!("{set}:{id}");
    let record_ids: HashSet<String> = (ds.services.iter().map(|x| x.id.clone()))
        .chain(ds.storage.iter().map(|x| x.id.clone()))
        .chain(ds.payments.iter().map(|x| x.id.clone()))
        .chain(ds.models.iter().chain(&ds.older_models).map(|x| x.id.clone()))
        .chain(ds.credits.iter().map(|x| x.id.clone()))
        .chain(ds.closing_models.iter().map(|x| &x.id).map(within("closing_models")))
        .chain(ds.coming_changes.iter().map(|x| &x.id).map(within("coming_changes")))
        .chain(ds.image_generation.iter().map(|x| &x.id).map(within("image_generation")))
        .chain(ds.transcription.iter().map(|x| &x.id).map(within("transcription")))
        .chain(ds.text_to_speech.iter().map(|x| &x.id).map(within("text_to_speech")))
        .chain(ds.embeddings.iter().map(|x| &x.id).map(within("embeddings")))
        .chain(ds.vector_stores.iter().map(|x| &x.id).map(within("vector_stores")))
        .chain(ds.sandboxes.iter().map(|x| &x.id).map(within("sandboxes")))
        .chain(ds.search_apis.iter().map(|x| &x.id).map(within("search_apis")))
        .chain(ds.app_hosts.iter().map(|x| &x.id).map(within("app_hosts")))
        .chain(ds.server_lists.iter().map(|x| &x.id).map(within("server_lists")))
        .chain(ds.model_hosts.iter().map(|x| &x.id).map(within("model_hosts")))
        .chain(ds.coding_plans.iter().map(|x| &x.id).map(within("coding_plans")))
        .chain(ds.job_services.iter().map(|x| &x.id).map(within("job_services")))
        .chain(ds.cron_services.iter().map(|x| &x.id).map(within("cron_services")))
        .chain(ds.support_plans.iter().map(|x| &x.id).map(within("support_plans")))
        .chain(ds.support_included.iter().map(|x| &x.id).map(within("support_included")))
        .chain(ds.old_versions.iter().map(|x| &x.id).map(within("old_versions")))
        .chain(ds.old_version_hosts.iter().map(|x| &x.id).map(within("old_version_hosts")))
        .chain(ds.redis_hosts.iter().map(|x| &x.id).map(within("redis_hosts")))
        .chain(ds.kubernetes_hosts.iter().map(|x| &x.id).map(within("kubernetes_hosts")))
        .chain(ds.log_costs.iter().map(|x| &x.id).map(within("log_costs")))
        .chain(ds.spend_limits.iter().map(|x| &x.id).map(within("spend_limits")))
        .chain(ds.project_rules.iter().map(|x| &x.service_id).map(within("project_rules")))
        .chain(["copilot".to_string(), "github_actions".to_string(), "redis_extended_support".to_string()])
        .collect();
    let mut seen = HashSet::new();
    for u in &ds.updates {
        validate_date(&u.date, &u.record_id)?;
        if !record_ids.contains(u.record_id.as_str()) {
            return Err(format!("update of {} references a missing record {}", u.date, u.record_id));
        }
        if u.before.trim().is_empty() || u.after.trim().is_empty() {
            return Err(format!("update of {} on {} must say what it was and what it is", u.record_id, u.date));
        }
        // Links and feed entries are built from the date and the record.
        if !seen.insert((u.date.as_str(), u.record_id.as_str())) {
            return Err(format!("two updates of {} on {}: write them as one", u.record_id, u.date));
        }
    }
    Ok(())
}
