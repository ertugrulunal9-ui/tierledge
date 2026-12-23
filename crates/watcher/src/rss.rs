use serde::Serialize;

pub const POLICY_KEYWORDS: &[&str] = &[
    "pricing",
    "price",
    "free tier",
    "hobby",
    "pro plan",
    "credit",
    "startup",
    "quota",
    "limit",
    "eligibility",
    "deprecated",
    "overage",
    "paused",
];

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct RssAlert {
    pub title: String,
    pub link: String,
    pub matched_keywords: Vec<String>,
}

fn extract_tag(block: &str, tag: &str) -> String {
    let open = format!("<{}", tag);
    let close = format!("</{}>", tag);
    if let Some(start_idx) = block.find(&open) {
        let rest = &block[start_idx..];
        if let Some(gt) = rest.find('>') {
            let inner = &rest[gt + 1..];
            if let Some(end_idx) = inner.find(&close) {
                return inner[..end_idx]
                    .replace("<![CDATA[", "")
                    .replace("]]>", "")
                    .trim()
                    .to_string();
            }
        }
    }
    String::new()
}

pub fn scan_feed(xml: &str) -> Vec<RssAlert> {
    let mut alerts = Vec::new();
    let sep = if xml.contains("<entry") { "<entry" } else { "<item" };
    for chunk in xml.split(sep).skip(1) {
        let end_tag = if sep == "<entry" { "</entry>" } else { "</item>" };
        let block = chunk.split(end_tag).next().unwrap_or(chunk);
        let title = extract_tag(block, "title");
        let link = extract_tag(block, "link");
        let desc = format!("{} {}", extract_tag(block, "description"), extract_tag(block, "summary"));
        let hay = format!("{} {}", title, desc).to_ascii_lowercase();
        let matched: Vec<String> = POLICY_KEYWORDS
            .iter()
            .filter(|k| hay.contains(**k))
            .map(|k| k.to_string())
            .collect();
        if !matched.is_empty() {
            alerts.push(RssAlert { title, link, matched_keywords: matched });
        }
    }
    alerts
}
