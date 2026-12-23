use std::env;
use std::fs;
use std::path::PathBuf;
use std::process;

use tierledge_engine::credits::evaluate_credits;
use tierledge_engine::loader::load_dataset;
use tierledge_engine::pricing::simulate_stack;
use tierledge_engine::schema::{CreditProfile, StackInput};

fn arg_val(args: &[String], flag: &str) -> Option<String> {
    args.windows(2).find(|w| w[0] == flag).map(|w| w[1].clone())
}

fn run() -> Result<(), String> {
    let args: Vec<String> = env::args().skip(1).collect();
    let cmd = args.first().map(String::as_str).unwrap_or("help");
    let data_dir = PathBuf::from(arg_val(&args, "--data").unwrap_or_else(|| "data".into()));

    match cmd {
        "validate" => {
            let ds = load_dataset(&data_dir)?;
            println!(
                "OK: {} services, {} models, {} credits, {} presets, {} changelog entries",
                ds.services.len(),
                ds.models.len(),
                ds.credits.len(),
                ds.presets.len(),
                ds.changelog.len()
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
            let ds = load_dataset(&data_dir)?;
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
        _ => {
            println!("Usage: tierledge-engine <validate|export|simulate|credits> [--data data]");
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
