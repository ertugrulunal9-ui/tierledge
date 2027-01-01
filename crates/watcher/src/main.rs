use std::collections::BTreeSet;
use std::env;
use std::fs;
use std::io::Read;
use std::path::PathBuf;
use std::process;

use serde::Deserialize;
use tierledge_watcher::freshness::{check_freshness, parse_date_days, utc_today};
use tierledge_watcher::normalize::{compare, extract_price_signals, html_to_lines, Comparison, Snapshot};
use tierledge_watcher::rss::scan_feed;

#[derive(Debug, Deserialize)]
struct TargetEntry {
    id: String,
    official_url: String,
    rss_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ModelEntry {
    provider: String,
    official_url: String,
}

#[derive(Debug, Deserialize)]
struct CopilotEntry {
    sources: std::collections::BTreeMap<String, String>,
}

#[derive(Debug, Deserialize)]
struct LogEntry {
    id: String,
    sources: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct SpeechEntry {
    id: String,
    source_url: String,
}

fn arg_val(args: &[String], flag: &str) -> Option<String> {
    args.windows(2).find(|w| w[0] == flag).map(|w| w[1].clone())
}

fn load_targets(data_dir: &PathBuf) -> Result<Vec<TargetEntry>, String> {
    let mut out: Vec<TargetEntry> = Vec::new();
    for sub in ["services", "storage", "payments", "credits"] {
        for e in fs::read_dir(data_dir.join(sub)).map_err(|e| e.to_string())? {
            let p = e.map_err(|e| e.to_string())?.path();
            if p.extension().and_then(|s| s.to_str()) == Some("json") {
                let raw = fs::read_to_string(&p).map_err(|e| e.to_string())?;
                out.push(serde_json::from_str(&raw).map_err(|e| e.to_string())?);
            }
        }
    }
    // Every model of a vendor is priced on one page.
    for file in ["models.json", "older_models.json"] {
        let raw = fs::read_to_string(data_dir.join(file)).map_err(|e| e.to_string())?;
        for m in serde_json::from_str::<Vec<ModelEntry>>(&raw).map_err(|e| e.to_string())? {
            if !out.iter().any(|t| t.official_url == m.official_url) {
                out.push(TargetEntry { id: format!("llm-{}", m.provider.to_lowercase()), official_url: m.official_url, rss_url: None });
            }
        }
    }
    let raw = fs::read_to_string(data_dir.join("copilot.json")).map_err(|e| e.to_string())?;
    let copilot: CopilotEntry = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    // Announcements on the community board draw comments, which change the page every day.
    for (name, url) in copilot.sources.into_iter().filter(|(name, _)| name != "review_default") {
        out.push(TargetEntry { id: format!("copilot-{}", name), official_url: url, rss_url: None });
    }
    let raw = fs::read_to_string(data_dir.join("github_actions.json")).map_err(|e| e.to_string())?;
    let actions: CopilotEntry = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    for (name, url) in actions.sources {
        out.push(TargetEntry { id: format!("actions-{}", name), official_url: url, rss_url: None });
    }
    for (file, kind) in [("log_costs.json", "logs"), ("vector_stores.json", "vectors"), ("sandboxes.json", "sandbox"), ("search_apis.json", "search"), ("app_hosts.json", "app"), ("server_lists.json", "servers"), ("model_hosts.json", "models"), ("coding_plans.json", "coding"), ("job_services.json", "jobs"), ("cron_services.json", "cron"), ("support_plans.json", "support"), ("support_included.json", "support"), ("old_versions.json", "versions"), ("old_version_hosts.json", "versions"), ("redis_hosts.json", "redis"), ("kubernetes_hosts.json", "kubernetes")] {
        let raw = fs::read_to_string(data_dir.join(file)).map_err(|e| e.to_string())?;
        for rule in serde_json::from_str::<Vec<LogEntry>>(&raw).map_err(|e| format!("{file}: {e}"))? {
            // The first source carries the price. A host's pricing page may be watched already.
            if let Some(url) = rule.sources.into_iter().next().filter(|url| !out.iter().any(|t| t.official_url == *url)) {
                out.push(TargetEntry { id: format!("{kind}-{}", rule.id), official_url: url, rss_url: None });
            }
        }
    }
    for file in ["transcription.json", "text_to_speech.json", "image_generation.json", "embeddings.json"] {
        let raw = fs::read_to_string(data_dir.join(file)).map_err(|e| e.to_string())?;
        for model in serde_json::from_str::<Vec<SpeechEntry>>(&raw).map_err(|e| format!("{file}: {e}"))? {
            if !out.iter().any(|t| t.official_url == model.source_url) {
                out.push(TargetEntry { id: format!("media-{}", model.id), official_url: model.source_url, rss_url: None });
            }
        }
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}

fn fetch_text(url: &str) -> Result<String, String> {
    let resp = ureq::get(url)
        .set("User-Agent", "TierLedgePolicyWatcher/0.1 (+https://tierledge.com)")
        .call()
        .map_err(|e| format!("GET {} failed: {}", url, e))?;
    // `into_string` gives up at 10 MB, and Cloudflare's feed is larger than that.
    let mut text = Vec::new();
    resp.into_reader().take(64 * 1024 * 1024).read_to_end(&mut text).map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&text).into_owned())
}

fn run() -> Result<(), String> {
    let args: Vec<String> = env::args().skip(1).collect();
    let cmd = args.first().map(String::as_str).unwrap_or("help");
    let data_dir = PathBuf::from(arg_val(&args, "--data").unwrap_or_else(|| "data".into()));
    let dry_run = args.iter().any(|a| a == "--dry-run");

    match cmd {
        "freshness" => {
            let max_age: i64 = arg_val(&args, "--max-age-days").and_then(|s| s.parse().ok()).unwrap_or(30);
            let today = arg_val(&args, "--today").unwrap_or_else(utc_today);
            let rows = check_freshness(&data_dir, &today, max_age)?;
            let stale: Vec<_> = rows.iter().filter(|r| r.stale).collect();
            println!("Checked {} records (max age {}d): {} stale", rows.len(), max_age, stale.len());
            for r in &stale {
                println!("  STALE [{}] {} (last_verified={}, age={}d)", r.kind, r.id, r.last_verified, r.age_days);
            }
            if !stale.is_empty() {
                process::exit(2);
            }
        }
        "check" => {
            let snap_dir = PathBuf::from(arg_val(&args, "--snapshots").unwrap_or_else(|| ".watcher-snapshots".into()));
            let targets = load_targets(&data_dir)?;
            if dry_run {
                println!("DRY-RUN: would politely check {} official pages:", targets.len());
                for t in targets { println!("  {} -> {}", t.id, t.official_url); }
                return Ok(());
            }
            fs::create_dir_all(&snap_dir).map_err(|e| e.to_string())?;
            let mut changed = 0usize;
            for t in targets {
                match fetch_text(&t.official_url) {
                    Ok(html) => {
                        let next = Snapshot { url: t.official_url.clone(), signals: extract_price_signals(&html_to_lines(&html)) };
                        let p = snap_dir.join(format!("{}.json", t.id));
                        let prev: Option<Snapshot> = match fs::read_to_string(&p) {
                            Ok(raw) => Some(serde_json::from_str(&raw).map_err(|e| e.to_string())?),
                            Err(_) => None,
                        };
                        match compare(prev.as_ref(), &next) {
                            Comparison::Baseline => println!("BASELINE [{}] recorded ({} signals)", t.id, next.signals.len()),
                            Comparison::Same => {}
                            Comparison::Changed { removed, added } => {
                                changed += 1;
                                println!("CHANGED [{}] {} (-{} / +{} lines)", t.id, t.official_url, removed.len(), added.len());
                                // policy-watch-issue.cjs copies these lines into the issue.
                                for l in &removed { println!("  - {}", l); }
                                for l in &added { println!("  + {}", l); }
                            }
                        }
                        fs::write(&p, serde_json::to_string_pretty(&next).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
                    }
                    Err(e) => eprintln!("WARN [{}] {}", t.id, e),
                }
            }
            println!("Done. {} changed.", changed);
        }
        "check-rss" => {
            let targets: Vec<_> = load_targets(&data_dir)?.into_iter().filter(|t| t.rss_url.is_some()).collect();
            if dry_run {
                println!("DRY-RUN: would scan {} RSS feeds.", targets.len());
                for t in targets { println!("  {} -> {}", t.id, t.rss_url.unwrap_or_default()); }
                return Ok(());
            }
            let today = parse_date_days(&arg_val(&args, "--today").unwrap_or_else(utc_today))?;
            // Two services of one vendor can share a feed.
            let mut read = BTreeSet::new();
            for t in targets {
                let url = t.rss_url.unwrap_or_default();
                if !read.insert(url.clone()) {
                    continue;
                }
                match fetch_text(&url) {
                    Ok(xml) => {
                        for a in scan_feed(&xml, today) {
                            println!("RSS [{}] {} ({:?}) {}", t.id, a.title, a.matched_keywords, a.link);
                        }
                    }
                    Err(e) => eprintln!("WARN [{}] {}", t.id, e),
                }
            }
        }
        "sync-llm" => {
            println!("OpenRouter catalog endpoint: https://openrouter.ai/api/v1/models (dry_run={})", dry_run);
            if !dry_run {
                let body = fetch_text("https://openrouter.ai/api/v1/models")?;
                let v: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
                let count = v.get("data").and_then(|d| d.as_array()).map(|a| a.len()).unwrap_or(0);
                println!("Fetched {} live OpenRouter model pricing entries (review diff before updating data/models.json).", count);
            }
        }
        _ => println!("Usage: tierledge-watcher <freshness|check|check-rss|sync-llm> [--data data] [--dry-run]"),
    }
    Ok(())
}

fn main() {
    if let Err(err) = run() {
        eprintln!("ERROR: {}", err);
        process::exit(1);
    }
}
