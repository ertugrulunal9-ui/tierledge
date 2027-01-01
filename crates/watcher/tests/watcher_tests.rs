use std::path::Path;

use tierledge_watcher::freshness::{check_freshness, parse_date_days, unix_days_to_ymd};
use tierledge_watcher::normalize::{compare, extract_price_signals, html_to_lines, Comparison, Snapshot};
use tierledge_watcher::rss::scan_feed;

#[test]
fn html_normalizer_strips_scripts_and_diffs_price() {
    let old_html = "<html><script>var x=1;</script><body><h1>Pricing</h1><p>Pro Plan $25/mo</p></body></html>";
    let new_html = "<html><script>var x=2;</script><body><h1>Pricing</h1><p>Pro Plan $35/mo</p></body></html>";
    let old_sig = extract_price_signals(&html_to_lines(old_html));
    let new_sig = extract_price_signals(&html_to_lines(new_html));
    let seen = |url: &str, signals: &[String]| Snapshot { url: url.into(), signals: signals.to_vec() };
    let changed = compare(Some(&seen("https://x.test/pricing", &old_sig)), &seen("https://x.test/pricing", &new_sig));
    assert_eq!(changed, Comparison::Changed { removed: vec!["Pro Plan $25/mo".into()], added: vec!["Pro Plan $35/mo".into()] });
}

#[test]
fn a_moved_record_or_reordered_lines_are_not_a_price_change() {
    let seen = |url: &str, signals: &[&str]| Snapshot { url: url.into(), signals: signals.iter().map(|s| s.to_string()).collect() };
    let before = seen("https://x.test/cost-optimized", &["CX23 $7.09", "CX33 $10.59"]);
    assert_eq!(compare(Some(&before), &seen("https://x.test/regular", &["CPX02 $6.59"])), Comparison::Baseline);
    assert_eq!(compare(Some(&before), &seen("https://x.test/cost-optimized", &["CX33 $10.59", "CX23 $7.09"])), Comparison::Same);
    assert_eq!(compare(None, &before), Comparison::Baseline);
    let old_format: Snapshot = serde_json::from_str(r#"{"sha256": "x", "signals": ["CX23 $7.09"]}"#).unwrap();
    assert_eq!(compare(Some(&old_format), &before), Comparison::Baseline);
}

#[test]
fn a_changed_price_shows_even_when_its_bare_line_is_repeated() {
    let page = |prices: &[&str]| {
        let html: String = prices.iter().map(|p| format!("<div>{p}</div>")).collect();
        Snapshot { url: "https://x.test/pricing".into(), signals: extract_price_signals(&html_to_lines(&html)) }
    };
    // Two models at $2 in, $10 out. One of them doubles, to figures that are already on the page.
    let before = page(&["$2 / MTok", "$10 / MTok", "$2 / MTok", "$10 / MTok", "$4 / MTok", "$20 / MTok"]);
    let after = page(&["$2 / MTok", "$10 / MTok", "$4 / MTok", "$20 / MTok", "$4 / MTok", "$20 / MTok"]);
    let lines = |l: &[&str]| l.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    assert_eq!(compare(Some(&before), &after), Comparison::Changed { removed: lines(&["$2 / MTok", "$10 / MTok"]), added: lines(&["$4 / MTok", "$20 / MTok"]) });
    // A change far down a long page counts too.
    let long = |last: &str| page(&(0..900).map(|i| format!("Row {i} $1")).chain([last.to_string()]).collect::<Vec<_>>().iter().map(String::as_str).collect::<Vec<_>>());
    assert_eq!(compare(Some(&long("Last $5")), &long("Last $6")), Comparison::Changed { removed: lines(&["Last $5"]), added: lines(&["Last $6"]) });
}

#[test]
fn rss_scanner_flags_policy_and_credit_updates() {
    let xml = r#"
    <rss><channel>
      <item><title>Dark mode icons</title><link>https://x.test/1</link><description>Minor UI tweak within the rate limit, at no extra credit</description></item>
      <item><title>Updated free tier quota</title><link>https://x.test/2</link><description>Hobby plan limit changes</description></item>
      <item><title>Static sites</title><link>https://x.test/3</link><pubDate>Thu, 10 Dec 2026 22:12:00 GMT</pubDate><description>Free on every plan.</description></item>
      <item><title>Old pricing</title><link>https://x.test/4</link><pubDate>Fri, 5 Jun 2026 08:00:00 GMT</pubDate><description>x</description></item>
    </channel></rss>"#;
    let today = parse_date_days("2026-12-25").unwrap();
    let alerts = scan_feed(xml, today);
    let titles: Vec<&str> = alerts.iter().map(|a| a.title.as_str()).collect();
    assert_eq!(titles, ["Updated free tier quota", "Static sites"]);
    assert_eq!(alerts[0].matched_keywords, ["free", "quota", "free tier"]);

    let atom = |date: &str| format!("<feed><entry><title>Now billed</title><updated>{date}</updated></entry></feed>");
    assert_eq!(scan_feed(&atom("2026-12-18T00:00:00.000Z"), today).len(), 1);
    assert_eq!(scan_feed(&atom("2026-11-01T00:00:00.000Z"), today).len(), 0);
}

#[test]
fn freshness_checker_flags_stale_records() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../data");
    let fresh = check_freshness(&dir, "2026-12-20", 30).unwrap();
    assert_eq!(fresh.len(), 540); // 7 payment services + 33 services + 12 storage services + 22 credits + 20 models + 33 older models + 18 other closing models + 42 announced changes + 33 spending limits + 16 project rules + the GitHub Actions record + the Copilot record + 11 log rules + 43 speech-to-text models + 27 text-to-speech models + 46 image prices + 17 embedding models + 6 vector databases + 14 sandboxes + 26 search APIs + 9 app hosts + 6 server lists + 13 hosts of open models + 11 coding tools + 14 job services + 11 cron services + 7 vendors of support plans + 10 hosts with support + 8 databases that charge for old versions + 4 hosts that do not + 13 offers of Redis + 5 hosts of Kubernetes + the record of old Redis versions
    assert!(fresh.iter().all(|r| !r.stale));

    let later = check_freshness(&dir, "2027-02-01", 30).unwrap();
    assert!(later.iter().all(|r| r.stale));
}

#[test]
fn unix_days_to_ymd_matches_known_dates() {
    assert_eq!(unix_days_to_ymd(0), "1970-01-01");
    assert_eq!(unix_days_to_ymd(parse_date_days("2024-02-29").unwrap()), "2024-02-29");
    assert_eq!(unix_days_to_ymd(parse_date_days("2026-12-20").unwrap()), "2026-12-20");
    assert_eq!(unix_days_to_ymd(parse_date_days("2000-03-01").unwrap()), "2000-03-01");
}
