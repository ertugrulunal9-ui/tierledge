use std::env;
use std::fs;
use std::path::PathBuf;
use std::process;

use serde::{Deserialize, Serialize};
use tierledge_watcher::freshness::{check_freshness, utc_today};
use tierledge_watcher::normalize::{diff_signals, extract_price_signals, html_to_lines, sha256_hex};
use tierledge_watcher::rss::scan_feed;

#[derive(Debug, Deserialize)]
struct TargetEntry {
    id: String,
    official_url: String,
    rss_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Snapshot {
    sha256: String,
    signals: Vec<String>,
}

fn arg_val(args: &[String], flag: &str) -> Option<String> {
    args.windows(2).find(|w| w[0] == flag).map(|w| w[1].clone())
}

fn load_targets(data_dir: &PathBuf) -> Result<Vec<TargetEntry>, String> {
    let mut out: Vec<TargetEntry> = Vec::new();
    for sub in ["services", "storage", "credits"] {
        for e in fs::read_dir(data_dir.join(sub)).map_err(|e| e.to_string())? {
            let p = e.map_err(|e| e.to_string())?.path();
            if p.extension().and_then(|s| s.to_str()) == Some("json") {
                let raw = fs::read_to_string(&p).map_err(|e| e.to_string())?;
                out.push(serde_json::from_str(&raw).map_err(|e| e.to_string())?);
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
    resp.into_string().map_err(|e| e.to_string())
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
                        let lines = html_to_lines(&html);
                        let sigs = extract_price_signals(&lines);
                        let next = Snapshot { sha256: sha256_hex(&sigs), signals: sigs };
                        let p = snap_dir.join(format!("{}.json", t.id));
                        if p.exists() {
                            let prev: Snapshot = serde_json::from_str(&fs::read_to_string(&p).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
                            if prev.sha256 != next.sha256 {
                                changed += 1;
                                let (rem, add) = diff_signals(&prev.signals, &next.signals);
                                println!("CHANGED [{}] {} (-{} / +{} lines)", t.id, t.official_url, rem.len(), add.len());
                                // policy-watch-issue.cjs copies these lines into the issue.
                                for l in &rem { println!("  - {}", l); }
                                for l in &add { println!("  + {}", l); }
                            }
                        } else {
                            println!("BASELINE [{}] recorded ({} signals)", t.id, next.signals.len());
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
            for t in targets {
                let url = t.rss_url.unwrap_or_default();
                if let Ok(xml) = fetch_text(&url) {
                    for a in scan_feed(&xml) {
                        println!("RSS [{}] {} ({:?}) {}", t.id, a.title, a.matched_keywords, a.link);
                    }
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
