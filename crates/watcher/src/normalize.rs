use std::collections::HashMap;

use serde::{Deserialize, Serialize};

pub fn html_to_lines(html: &str) -> Vec<String> {
    let mut out = String::with_capacity(html.len() / 2);
    let mut in_tag = false;
    let mut tag_buf = String::new();
    let mut skip_depth = 0usize;

    for ch in html.chars() {
        match ch {
            '<' => {
                in_tag = true;
                tag_buf.clear();
            }
            '>' if in_tag => {
                in_tag = false;
                let t = tag_buf.trim().to_ascii_lowercase();
                if t.starts_with("script") || t.starts_with("style") {
                    skip_depth += 1;
                } else if t.starts_with("/script") || t.starts_with("/style") {
                    skip_depth = skip_depth.saturating_sub(1);
                } else if matches!(
                    t.split_whitespace().next().unwrap_or(""),
                    "br" | "p" | "/p" | "div" | "/div" | "li" | "/li" | "tr" | "/tr" | "h1" | "h2" | "h3"
                ) {
                    out.push('\n');
                }
            }
            _ if in_tag => tag_buf.push(ch),
            _ if skip_depth == 0 => out.push(ch),
            _ => {}
        }
    }

    out.lines()
        .map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|l| !l.is_empty())
        .collect()
}

/// Far above the longest page we watch (Google's LLM prices, about 850 lines), so nothing further down is missed.
const MAX_SIGNALS: usize = 5000;

pub fn extract_price_signals(lines: &[String]) -> Vec<String> {
    const TERMS: &[&str] = &[
        "$", "eur", "€", "free tier", "hobby", "pro plan", "overage", "egress", "paused", "waitlist", "per month", "/mo", "1m tokens",
    ];
    lines
        .iter()
        .filter(|line| {
            let low = line.to_ascii_lowercase();
            TERMS.iter().any(|k| low.contains(k)) && line.len() <= 180
        })
        .take(MAX_SIGNALS)
        .cloned()
        .collect()
}

/// The lines that `other` holds fewer times. Pages repeat bare lines such as "$2 / MTok", so the count matters.
fn missing_from(other: &[String], lines: &[String]) -> Vec<String> {
    let mut left: HashMap<&str, usize> = HashMap::new();
    for l in other {
        *left.entry(l).or_default() += 1;
    }
    let gone = |l: &&String| match left.get_mut(l.as_str()) {
        Some(n) if *n > 0 => {
            *n -= 1;
            false
        }
        _ => true,
    };
    lines.iter().filter(gone).cloned().collect()
}

pub fn diff_signals(old_lines: &[String], new_lines: &[String]) -> (Vec<String>, Vec<String>) {
    (missing_from(new_lines, old_lines), missing_from(old_lines, new_lines))
}

/// The price lines of one page as last seen.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Snapshot {
    /// Missing in snapshots of older versions, which are recorded anew.
    #[serde(default)]
    pub url: String,
    pub signals: Vec<String>,
}

/// Lines that went and lines that came, or nothing when the prices are the same. A record that moved to
/// another page starts over, because two pages always differ. Lines that only changed places are no change.
pub fn compare(prev: Option<&Snapshot>, next: &Snapshot) -> Comparison {
    let Some(prev) = prev.filter(|p| p.url == next.url) else { return Comparison::Baseline };
    let (removed, added) = diff_signals(&prev.signals, &next.signals);
    if removed.is_empty() && added.is_empty() { Comparison::Same } else { Comparison::Changed { removed, added } }
}

#[derive(Debug, PartialEq)]
pub enum Comparison {
    Baseline,
    Same,
    Changed { removed: Vec<String>, added: Vec<String> },
}
