use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
struct Stamp {
    id: String,
    last_verified: String,
}

/// An announced change; `date` is empty when the vendor names no day.
#[derive(Deserialize)]
struct ComingStamp {
    id: String,
    date: Option<String>,
    #[serde(default)]
    until: Option<String>,
    last_verified: String,
}

/// The Copilot and Actions records are one file each, with one date.
#[derive(Deserialize)]
struct CopilotStamp {
    last_verified: String,
}

/// A project rule is named after its service, and storage records have both names.
#[derive(Deserialize)]
struct RuleStamp {
    service_id: String,
    last_verified: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct FreshnessRow {
    pub kind: String,
    pub id: String,
    pub last_verified: String,
    pub age_days: i64,
    pub stale: bool,
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = y - if m <= 2 { 1 } else { 0 };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

pub fn unix_days_to_ymd(days: i64) -> String {
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let y = y + if m <= 2 { 1 } else { 0 };
    format!("{:04}-{:02}-{:02}", y, m, d)
}

pub fn utc_today() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    unix_days_to_ymd(secs.div_euclid(86_400))
}

pub fn parse_date_days(s: &str) -> Result<i64, String> {
    let parts: Vec<&str> = s.split('-').collect();
    if parts.len() != 3 {
        return Err(format!("invalid date: {}", s));
    }
    let y: i64 = parts[0].parse().map_err(|_| format!("invalid year: {}", s))?;
    let m: i64 = parts[1].parse().map_err(|_| format!("invalid month: {}", s))?;
    let d: i64 = parts[2].parse().map_err(|_| format!("invalid day: {}", s))?;
    Ok(days_from_civil(y, m, d))
}

fn scan_dir(dir: &Path, kind: &str, today_days: i64, max_age: i64, out: &mut Vec<FreshnessRow>) -> Result<(), String> {
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let p = entry.map_err(|e| e.to_string())?.path();
        if p.extension().and_then(|s| s.to_str()) == Some("json") {
            let raw = fs::read_to_string(&p).map_err(|e| e.to_string())?;
            let st: Stamp = serde_json::from_str(&raw).map_err(|e| format!("{}: {}", p.display(), e))?;
            let age_days = (today_days - parse_date_days(&st.last_verified)?).max(0);
            out.push(FreshnessRow {
                kind: kind.into(),
                id: st.id,
                last_verified: st.last_verified,
                age_days,
                stale: age_days > max_age,
            });
        }
    }
    Ok(())
}

pub fn check_freshness(data_dir: &Path, today: &str, max_age_days: i64) -> Result<Vec<FreshnessRow>, String> {
    let today_days = parse_date_days(today)?;
    let mut rows = Vec::new();
    scan_dir(&data_dir.join("services"), "service", today_days, max_age_days, &mut rows)?;
    scan_dir(&data_dir.join("storage"), "storage", today_days, max_age_days, &mut rows)?;
    scan_dir(&data_dir.join("payments"), "payment service", today_days, max_age_days, &mut rows)?;
    scan_dir(&data_dir.join("credits"), "credit", today_days, max_age_days, &mut rows)?;
    let mut models: Vec<Stamp> = Vec::new();
    for file in ["models.json", "older_models.json"] {
        let raw = fs::read_to_string(data_dir.join(file)).map_err(|e| format!("{}: {}", file, e))?;
        models.extend(serde_json::from_str::<Vec<Stamp>>(&raw).map_err(|e| format!("{}: {}", file, e))?);
    }
    let raw = fs::read_to_string(data_dir.join("spend_limits.json")).map_err(|e| format!("spend_limits.json: {}", e))?;
    let limits: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("spend_limits.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("project_rules.json")).map_err(|e| format!("project_rules.json: {}", e))?;
    let rules: Vec<RuleStamp> = serde_json::from_str(&raw).map_err(|e| format!("project_rules.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("log_costs.json")).map_err(|e| format!("log_costs.json: {}", e))?;
    let logs: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("log_costs.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("transcription.json")).map_err(|e| format!("transcription.json: {}", e))?;
    let speech: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("transcription.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("text_to_speech.json")).map_err(|e| format!("text_to_speech.json: {}", e))?;
    let voices: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("text_to_speech.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("image_generation.json")).map_err(|e| format!("image_generation.json: {}", e))?;
    let images: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("image_generation.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("embeddings.json")).map_err(|e| format!("embeddings.json: {}", e))?;
    let embeddings: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("embeddings.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("vector_stores.json")).map_err(|e| format!("vector_stores.json: {}", e))?;
    let stores: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("vector_stores.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("sandboxes.json")).map_err(|e| format!("sandboxes.json: {}", e))?;
    let sandboxes: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("sandboxes.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("search_apis.json")).map_err(|e| format!("search_apis.json: {}", e))?;
    let searches: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("search_apis.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("app_hosts.json")).map_err(|e| format!("app_hosts.json: {}", e))?;
    let apps: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("app_hosts.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("server_lists.json")).map_err(|e| format!("server_lists.json: {}", e))?;
    let servers: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("server_lists.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("model_hosts.json")).map_err(|e| format!("model_hosts.json: {}", e))?;
    let hosts: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("model_hosts.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("coding_plans.json")).map_err(|e| format!("coding_plans.json: {}", e))?;
    let coding: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("coding_plans.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("job_services.json")).map_err(|e| format!("job_services.json: {}", e))?;
    let jobs: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("job_services.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("cron_services.json")).map_err(|e| format!("cron_services.json: {}", e))?;
    let crons: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("cron_services.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("support_plans.json")).map_err(|e| format!("support_plans.json: {}", e))?;
    let support: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("support_plans.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("support_included.json")).map_err(|e| format!("support_included.json: {}", e))?;
    let helped: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("support_included.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("old_versions.json")).map_err(|e| format!("old_versions.json: {}", e))?;
    let old_versions: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("old_versions.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("old_version_hosts.json")).map_err(|e| format!("old_version_hosts.json: {}", e))?;
    let old_hosts: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("old_version_hosts.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("redis_hosts.json")).map_err(|e| format!("redis_hosts.json: {}", e))?;
    let redis: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("redis_hosts.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("closing_models.json")).map_err(|e| format!("closing_models.json: {}", e))?;
    let closing: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("closing_models.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("coming_changes.json")).map_err(|e| format!("coming_changes.json: {}", e))?;
    // What has taken effect is history, and nobody checks it again.
    let coming: Vec<ComingStamp> = serde_json::from_str(&raw).map_err(|e| format!("coming_changes.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("copilot.json")).map_err(|e| format!("copilot.json: {}", e))?;
    let copilot: CopilotStamp = serde_json::from_str(&raw).map_err(|e| format!("copilot.json: {}", e))?;
    let copilot = Stamp { id: "github-copilot".into(), last_verified: copilot.last_verified };
    let raw = fs::read_to_string(data_dir.join("github_actions.json")).map_err(|e| format!("github_actions.json: {}", e))?;
    let actions: CopilotStamp = serde_json::from_str(&raw).map_err(|e| format!("github_actions.json: {}", e))?;
    let actions = Stamp { id: "github-actions".into(), last_verified: actions.last_verified };
    let raw = fs::read_to_string(data_dir.join("kubernetes_hosts.json")).map_err(|e| format!("kubernetes_hosts.json: {}", e))?;
    let kubernetes: Vec<Stamp> = serde_json::from_str(&raw).map_err(|e| format!("kubernetes_hosts.json: {}", e))?;
    let raw = fs::read_to_string(data_dir.join("redis_extended_support.json")).map_err(|e| format!("redis_extended_support.json: {}", e))?;
    let old_redis: CopilotStamp = serde_json::from_str(&raw).map_err(|e| format!("redis_extended_support.json: {}", e))?;
    let old_redis = Stamp { id: "elasticache-redis".into(), last_verified: old_redis.last_verified };
    for (kind, m) in models.into_iter().map(|m| ("model", m)).chain(limits.into_iter().map(|l| ("spending limit", l))).chain(rules.into_iter().map(|r| ("project rule", Stamp { id: r.service_id, last_verified: r.last_verified }))).chain([("copilot", copilot), ("actions", actions)]).chain(logs.into_iter().map(|l| ("log rule", l))).chain(speech.into_iter().map(|m| ("speech-to-text model", m))).chain(voices.into_iter().map(|m| ("text-to-speech model", m))).chain(images.into_iter().map(|m| ("image price", m))).chain(embeddings.into_iter().map(|m| ("embedding model", m))).chain(stores.into_iter().map(|s| ("vector database", s))).chain(sandboxes.into_iter().map(|b| ("sandbox", b))).chain(searches.into_iter().map(|a| ("search API", a))).chain(apps.into_iter().map(|a| ("app host", a))).chain(servers.into_iter().map(|l| ("server list", l))).chain(hosts.into_iter().map(|h| ("model host", h))).chain(coding.into_iter().map(|t| ("coding tool", t))).chain(jobs.into_iter().map(|j| ("job service", j))).chain(crons.into_iter().map(|c| ("cron service", c))).chain(support.into_iter().map(|v| ("support plans", v))).chain(helped.into_iter().map(|h| ("included support", h))).chain(old_versions.into_iter().map(|o| ("old versions", o))).chain(old_hosts.into_iter().map(|h| ("old version host", h))).chain(redis.into_iter().map(|h| ("Redis host", h))).chain(kubernetes.into_iter().map(|h| ("Kubernetes host", h))).chain([("old versions", old_redis)]).chain(closing.into_iter().map(|c| ("closing model", c))).chain(coming.into_iter().filter(|c| c.until.as_deref().or(c.date.as_deref()).is_none_or(|d| d >= today)).map(|c| ("coming change", Stamp { id: c.id, last_verified: c.last_verified }))) {
        let age_days = (today_days - parse_date_days(&m.last_verified)?).max(0);
        rows.push(FreshnessRow {
            kind: kind.into(),
            id: m.id,
            last_verified: m.last_verified,
            age_days,
            stale: age_days > max_age_days,
        });
    }
    rows.sort_by(|a, b| a.kind.cmp(&b.kind).then(a.id.cmp(&b.id)));
    Ok(rows)
}
