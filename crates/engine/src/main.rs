use std::env;
use std::fs;
use std::path::PathBuf;
use std::process;
use std::time::{SystemTime, UNIX_EPOCH};

use tierledge_engine::credits::evaluate_credits;
use tierledge_engine::loader::load_dataset;
use tierledge_engine::pricing::{apply_scheduled_prices, estimate_actions, estimate_agent, estimate_app, estimate_coding, estimate_copilot, estimate_embeddings, estimate_hosted, estimate_images, estimate_jobs, estimate_kubernetes, estimate_logs, estimate_old_version, estimate_payments, estimate_projects, estimate_redis, estimate_sandbox, estimate_search, estimate_server, estimate_speech, estimate_sso, estimate_storage, estimate_support, estimate_transcription, estimate_vectors, simulate_stack};
use tierledge_engine::schema::{ActionsUse, AgentUse, AppUse, CodingUse, CopilotUse, CreditProfile, EmbeddingUse, HostedUse, ImageUse, JobUse, KubernetesUse, LogUse, OldVersionOffer, OldVersionUse, PaymentUse, ProjectUse, RedisUse, SandboxUse, SearchUse, ServerNeed, SpeechUse, StackInput, StorageUse, SupportUse, TranscriptionUse, VectorUse};

fn arg_val(args: &[String], flag: &str) -> Option<String> {
    args.windows(2).find(|w| w[0] == flag).map(|w| w[1].clone())
}

/// Current UTC date as YYYY-MM-DD.
fn today_utc() -> String {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    let z = secs.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{:04}-{:02}-{:02}", year, month, doy - (153 * mp + 2) / 5 + 1)
}

fn run() -> Result<(), String> {
    let args: Vec<String> = env::args().skip(1).collect();
    let cmd = args.first().map(String::as_str).unwrap_or("help");
    let data_dir = PathBuf::from(arg_val(&args, "--data").unwrap_or_else(|| "data".into()));

    match cmd {
        "validate" => {
            let ds = load_dataset(&data_dir)?;
            println!(
                "OK: {} services, {} storage services, {} payment services, {} models, {} older models, {} other closing models, {} announced changes, {} spending limits, {} project rules, {} Copilot models, {} Actions runners, {} log rules, {} speech-to-text models, {} text-to-speech models, {} image prices, {} embedding models, {} vector databases, {} sandboxes, {} search APIs, {} app hosts, {} server lists, {} open models, {} hosts of open models, {} coding tools, {} job services, {} cron services, {} vendors of support, {} hosts with support, {} databases that charge for old versions, {} hosts that do not, {} Redis offers, {} Kubernetes hosts, {} credits, {} presets, {} changelog entries, {} updates",
                ds.services.len(),
                ds.storage.len(),
                ds.payments.len(),
                ds.models.len(),
                ds.older_models.len(),
                ds.closing_models.len(),
                ds.coming_changes.len(),
                ds.spend_limits.len(),
                ds.project_rules.len(),
                ds.copilot.models.len(),
                ds.github_actions.runners.len(),
                ds.log_costs.len(),
                ds.transcription.len(),
                ds.text_to_speech.len(),
                ds.image_generation.len(),
                ds.embeddings.len(),
                ds.vector_stores.len(),
                ds.sandboxes.len(),
                ds.search_apis.len(),
                ds.app_hosts.len(),
                ds.server_lists.len(),
                ds.open_models.len(),
                ds.model_hosts.len(),
                ds.coding_plans.len(),
                ds.job_services.len(),
                ds.cron_services.len(),
                ds.support_plans.len(),
                ds.support_included.len(),
                ds.old_versions.len(),
                ds.old_version_hosts.len(),
                ds.redis_hosts.len(),
                ds.kubernetes_hosts.len(),
                ds.credits.len(),
                ds.presets.len(),
                ds.changelog.len(),
                ds.updates.len()
            );
        }
        "export" => {
            let ds = load_dataset(&data_dir)?;
            let out_path = PathBuf::from(
                arg_val(&args, "--out").unwrap_or_else(|| "web/src/data/bundle.json".into()),
            );
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let json = serde_json::to_string_pretty(&ds).map_err(|e| e.to_string())?;
            fs::write(&out_path, json).map_err(|e| e.to_string())?;
            println!("Exported bundle to {}", out_path.display());
        }
        "simulate" => {
            let mut ds = load_dataset(&data_dir)?;
            apply_scheduled_prices(&mut ds, &arg_val(&args, "--date").unwrap_or_else(today_utc));
            let raw = arg_val(&args, "--input")
                .ok_or_else(|| "--input '<json>' required".to_string())?;
            let inp: StackInput = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let credit = arg_val(&args, "--credit-usd")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(1000.0);
            let months = arg_val(&args, "--credit-months")
                .and_then(|s| s.parse::<u32>().ok())
                .unwrap_or(12);
            let res = simulate_stack(&ds, &inp, credit, months)?;
            println!("{}", serde_json::to_string_pretty(&res).map_err(|e| e.to_string())?);
        }
        "credits" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--profile")
                .ok_or_else(|| "--profile '<json>' required".to_string())?;
            let profile: CreditProfile = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let report = evaluate_credits(&ds, &profile);
            println!("{}", serde_json::to_string_pretty(&report).map_err(|e| e.to_string())?);
        }
        "sso" => {
            let ds = load_dataset(&data_dir)?;
            let number = |flag: &str| arg_val(&args, flag).and_then(|s| s.parse::<u32>().ok()).ok_or_else(|| format!("{} <number> required", flag));
            let (customers, users) = (number("--customers")?, number("--users")?);
            let rows: std::collections::BTreeMap<_, _> = ds.services.iter().filter(|s| s.sso.is_some())
                .map(|s| (s.id.clone(), estimate_sso(s, customers, u64::from(users)))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "storage" => {
            let ds = load_dataset(&data_dir)?;
            let number = |flag: &str| arg_val(&args, flag).and_then(|s| s.parse::<u64>().ok()).ok_or_else(|| format!("{} <number> required", flag));
            let usage = StorageUse { stored_gb: number("--stored")?, egress_gb: number("--egress")?, writes: number("--writes")?, reads: number("--reads")? };
            let rows: std::collections::BTreeMap<_, _> = ds.storage.iter().map(|s| (s.id.clone(), estimate_storage(s, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "payments" => {
            let ds = load_dataset(&data_dir)?;
            let number = |flag: &str| arg_val(&args, flag).and_then(|s| s.parse::<f64>().ok()).ok_or_else(|| format!("{} <number> required", flag));
            let usage = PaymentUse {
                sales: number("--sales")? as u32,
                price_usd: number("--price")?,
                international_pct: number("--international")?,
                subscription_pct: number("--subscriptions")?,
                from_lemon_squeezy: number("--moving")? > 0.0,
            };
            let rows: std::collections::BTreeMap<_, _> = ds.payments.iter().map(|s| (s.id.clone(), estimate_payments(s, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "copilot" => {
            let ds = load_dataset(&data_dir)?;
            let number = |flag: &str| arg_val(&args, flag).and_then(|s| s.parse::<f64>().ok()).ok_or_else(|| format!("{} <number> required", flag));
            let usage = CopilotUse {
                tasks: number("--tasks")? as u32,
                calls: number("--calls")? as u32,
                input_tokens: number("--input")? as u64,
                cached_pct: number("--cached")?,
                output_tokens: number("--output")? as u64,
                lite: number("--lite")? as u32,
                balanced: number("--balanced")? as u32,
                max: number("--max")? as u32,
            };
            let rows: std::collections::BTreeMap<_, _> = ds
                .copilot
                .models
                .iter()
                .map(|m| (&m.id, ds.copilot.plans.iter().map(|p| (&p.id, estimate_copilot(&ds.copilot, m, p, usage))).collect::<std::collections::BTreeMap<_, _>>()))
                .collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "actions" => {
            let rules = load_dataset(&data_dir)?.github_actions;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: ActionsUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = rules.plans.iter().map(|p| (&p.id, estimate_actions(&rules, p, &usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "speech" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: SpeechUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.text_to_speech.iter().map(|m| (&m.id, estimate_speech(m, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "images" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: ImageUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.image_generation.iter().map(|m| (&m.id, estimate_images(m, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "embeddings" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: EmbeddingUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.embeddings.iter().map(|m| (&m.id, estimate_embeddings(m, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "hosted" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: HostedUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.model_hosts.iter().map(|h| (&h.id, h.prices.iter().map(|p| estimate_hosted(p, usage)).collect::<Vec<_>>())).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "coding" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: CodingUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.coding_plans.iter().map(|t| (&t.id, estimate_coding(t, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "jobs" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            // Many months in one call: each answer is a map from service to price.
            let uses: Vec<JobUse> = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: Vec<std::collections::BTreeMap<_, _>> = uses.iter().map(|u| ds.job_services.iter().map(|j| (&j.id, estimate_jobs(j, *u))).collect()).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "support" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let uses: Vec<SupportUse> = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: Vec<std::collections::BTreeMap<_, _>> = uses.iter().map(|u| ds.support_plans.iter().map(|v| (&v.id, v.plans.iter().map(|p| estimate_support(p, *u)).collect::<Vec<_>>())).collect()).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "old-versions" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let uses: Vec<OldVersionUse> = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let row = |u: &OldVersionUse, o: &OldVersionOffer| o.regions.iter().map(|r| o.versions.iter().map(|v| estimate_old_version(r, v, u)).collect::<Vec<_>>()).collect::<Vec<_>>();
            let rows: Vec<std::collections::BTreeMap<_, _>> = uses.iter().map(|u| ds.old_versions.iter().map(|o| (&o.id, row(u, o))).collect()).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "kubernetes" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let uses: Vec<KubernetesUse> = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: Vec<std::collections::BTreeMap<_, _>> = uses.iter().map(|u| ds.kubernetes_hosts.iter().map(|h| (&h.id, estimate_kubernetes(h, *u))).collect()).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "redis" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let uses: Vec<RedisUse> = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: Vec<std::collections::BTreeMap<_, _>> = uses.iter().map(|u| ds.redis_hosts.iter().map(|h| (&h.id, estimate_redis(h, *u))).collect()).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "vectors" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: VectorUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.vector_stores.iter().map(|s| (&s.id, estimate_vectors(s, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "agents" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: AgentUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.models.iter().chain(&ds.older_models).map(|m| (&m.id, estimate_agent(m, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "searches" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: SearchUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.search_apis.iter().map(|a| (&a.id, estimate_search(a, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "apps" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: AppUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.app_hosts.iter().map(|h| (&h.id, estimate_app(h, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "servers" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            // Many needs in one call: each answer is a map from list to server.
            let needs: Vec<ServerNeed> = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: Vec<std::collections::BTreeMap<_, _>> = needs.iter().map(|n| ds.server_lists.iter().map(|l| (&l.id, estimate_server(l, n))).collect()).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "sandboxes" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: SandboxUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.sandboxes.iter().map(|b| (&b.id, estimate_sandbox(b, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "transcription" => {
            let ds = load_dataset(&data_dir)?;
            let raw = arg_val(&args, "--use").ok_or("--use <json> required")?;
            let usage: TranscriptionUse = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            let rows: std::collections::BTreeMap<_, _> = ds.transcription.iter().map(|m| (&m.id, estimate_transcription(m, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "logs" => {
            let ds = load_dataset(&data_dir)?;
            let number = |flag: &str| arg_val(&args, flag).and_then(|s| s.parse::<f64>().ok()).ok_or_else(|| format!("{} <number> required", flag));
            let usage = LogUse {
                requests: number("--requests")? as u64,
                kb_per_request: number("--kb")?,
                events_per_request: number("--events")? as u32,
                errors: number("--errors")? as u64,
            };
            let rows: std::collections::BTreeMap<_, _> = ds.log_costs.iter().map(|r| (&r.id, estimate_logs(r, usage))).collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        "projects" => {
            let ds = load_dataset(&data_dir)?;
            let number = |flag: &str| arg_val(&args, flag).and_then(|s| s.parse::<f64>().ok()).ok_or_else(|| format!("{} <number> required", flag));
            let usage = ProjectUse {
                projects: number("--count")? as u32,
                mau: number("--mau")? as u64,
                db_gb: number("--db")?,
                egress_gb: number("--egress")?,
                awake_hours: number("--hours")?,
                commercial: number("--commercial")? > 0.0,
            };
            let rows: std::collections::BTreeMap<_, _> = ds
                .project_rules
                .iter()
                .filter_map(|r| ds.services.iter().find(|s| s.id == r.service_id).map(|s| (s.id.clone(), estimate_projects(s, r, usage))))
                .collect();
            println!("{}", serde_json::to_string_pretty(&rows).map_err(|e| e.to_string())?);
        }
        _ => {
            println!("Usage: tierledge-engine <validate|export|simulate|credits|sso|storage|payments|projects|copilot|coding|jobs|actions|logs|transcription|speech|images|embeddings|hosted|vectors|apps|sandboxes|searches|agents> [--data data]");
        }
    }
    Ok(())
}

fn main() {
    if let Err(err) = run() {
        eprintln!("ERROR: {}", err);
        process::exit(1);
    }
}
