use serde::Serialize;

use crate::freshness::parse_date_days;

/// Words that make a headline worth reading. Matched as whole words.
const TITLE_WORDS: &[&str] = &[
    "price", "prices", "pricing", "priced", "free", "billing", "billed", "bill", "cost", "costs", "cheaper", "credit", "credits", "fee", "fees",
    "overage", "overages", "plan", "quota", "quotas", "sunset", "sunsetting", "shutting", "retired", "retiring", "retirement", "discontinued",
    "discontinuing", "end of life", "end of sale", "acquired", "acquires", "acquisition",
];

/// Phrases that announce a price, a plan or an ending somewhere in the text. Single words such as "limit" or
/// "credit" stand in most posts and hid the few that mattered.
const BODY_PHRASES: &[&str] = &[
    "price increase", "price increases", "price change", "price changes", "price drop", "price reduction", "lower price", "lower prices", "new pricing",
    "new prices", "updated pricing", "pricing and limits", "pricing update", "free plan", "free tier", "every plan", "now costs", "now free", "now billed",
    "will be billed", "will be charged", "be billed separately", "billing begins", "billing starts", "begin billing", "start billing", "no longer include",
    "no longer includes", "no longer free", "no longer available to new", "included through", "end of life", "end of sale", "shut down on",
    "shutting down on", "been acquired", "plan price",
];

/// Feeds keep years of posts. Older ones were either handled or never mattered.
pub const MAX_POST_AGE_DAYS: i64 = 45;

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

/// Lower-case words between single spaces, so that a phrase only matches whole words.
fn words(text: &str) -> String {
    let lower = text.to_ascii_lowercase();
    let list: Vec<&str> = lower.split(|c: char| !c.is_ascii_alphanumeric()).filter(|w| !w.is_empty()).collect();
    format!(" {} ", list.join(" "))
}

/// Day number of "2026-12-04T20:07:00Z" or "Fri, 04 Dec 2026 20:07:00 GMT".
fn post_day(date: &str) -> Option<i64> {
    if let Some(day) = date.get(..10).and_then(|d| parse_date_days(d).ok()) {
        return Some(day);
    }
    let parts: Vec<&str> = date.split_whitespace().skip_while(|p| !p.starts_with(|c: char| c.is_ascii_digit())).collect();
    let [day, month, year, ..] = parts.as_slice() else { return None };
    let month = "JanFebMarAprMayJunJulAugSepOctNovDec".find(month.get(..3)?)? / 3 + 1;
    parse_date_days(&format!("{year}-{month:02}-{day:0>2}")).ok()
}

/// Posts of the last weeks before `today` that talk about a price, a plan or an ending. A post without a date is kept.
pub fn scan_feed(xml: &str, today: i64) -> Vec<RssAlert> {
    let mut alerts = Vec::new();
    let sep = if xml.contains("<entry") { "<entry" } else { "<item" };
    for chunk in xml.split(sep).skip(1) {
        let end_tag = if sep == "<entry" { "</entry>" } else { "</item>" };
        let block = chunk.split(end_tag).next().unwrap_or(chunk);
        let day = ["pubDate", "published", "updated"].iter().find_map(|t| post_day(&extract_tag(block, t)));
        if day.is_some_and(|d| today - d > MAX_POST_AGE_DAYS) {
            continue;
        }
        let title = extract_tag(block, "title");
        let headline = words(&title);
        let body = words(&["description", "summary", "content:encoded", "content"].map(|t| extract_tag(block, t)).join(" "));
        let found = |list: &[&str], text: &str| -> Vec<String> { list.iter().filter(|k| text.contains(&format!(" {k} "))).map(|k| k.to_string()).collect() };
        let mut matched = found(TITLE_WORDS, &headline);
        if title.contains('$') {
            matched.push("$".into());
        }
        for phrase in found(BODY_PHRASES, &format!("{headline}{body}")) {
            if !matched.contains(&phrase) {
                matched.push(phrase);
            }
        }
        if !matched.is_empty() {
            alerts.push(RssAlert { title, link: extract_tag(block, "link"), matched_keywords: matched });
        }
    }
    alerts
}
