use sha2::{Digest, Sha256};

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

pub fn sha256_hex(lines: &[String]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(lines.join("\n").as_bytes());
    format!("{:x}", hasher.finalize())
}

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
        .take(40)
        .cloned()
        .collect()
}

pub fn diff_signals(old_lines: &[String], new_lines: &[String]) -> (Vec<String>, Vec<String>) {
    let removed = old_lines.iter().filter(|l| !new_lines.contains(l)).cloned().collect();
    let added = new_lines.iter().filter(|l| !old_lines.contains(l)).cloned().collect();
    (removed, added)
}
