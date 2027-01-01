use serde::{Deserialize, Serialize};

/// Prices for SAML or OIDC sign-in by business customers. One customer is one connection.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct SsoPricing {
    pub source_url: String,
    pub note: String,
    pub plans: Vec<SsoPlan>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct SsoPlan {
    pub name: String,
    pub base_usd: f64,
    /// 0 when the vendor sets no limit.
    pub max_users: u64,
    /// 0 when the vendor sets no limit.
    pub max_connections: u32,
    pub included_connections: u32,
    /// Monthly price of each connection after the included ones, by its position.
    pub connection_steps: Vec<ConnectionStep>,
    pub included_users: u64,
    pub user_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ConnectionStep {
    pub up_to: u32,
    pub usd: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SsoEstimate {
    pub plan: String,
    pub monthly_usd: f64,
    pub formula: String,
}

/// Requests per user a month that the user numbers of request-billed tiers assume.
pub const REQUESTS_PER_USER: u64 = 100;

fn default_requests_per_user() -> u64 {
    REQUESTS_PER_USER
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Tier {
    pub id: String,
    pub name: String,
    pub base_usd: f64,
    pub per_seat_usd: f64,
    pub included_seats: u32,
    pub commercial_allowed: bool,
    pub soc2_included: bool,
    pub max_mau: u64,
    pub max_db_gb: f64,
    /// With a rate per GB, 0 means the plan bills from the first GB. Without one, 0 means bandwidth is not metered.
    pub included_egress_gb: f64,
    pub overage_egress_per_gb_usd: f64,
    pub max_emails_per_month: u64,
    pub max_emails_per_day: u64,
    pub included_emails_per_month: u64,
    pub overage_email_per_1k_usd: f64,
    /// Extra emails are billed in blocks of this many. 0 when each one counts.
    #[serde(default)]
    pub overage_email_step: u64,
    pub mau_overage_after: u64,
    pub mau_overage_usd: f64,
    /// Processor time that a request takes, when the vendor bills it apart from the request. 0 otherwise.
    #[serde(default)]
    pub cpu_ms_per_request: f64,
    /// Milliseconds a month that the plan includes.
    #[serde(default)]
    pub included_cpu_ms: f64,
    #[serde(default)]
    pub cpu_usd_per_1m_ms: f64,
    pub db_overage_per_gb_usd: f64,
    /// Dollars of traffic and compute the plan fee pays for. Both draw on the same credit.
    #[serde(default)]
    pub usage_credit_usd: f64,
    /// Services stop when the credit runs out, so usage above it does not fit this plan.
    #[serde(default)]
    pub usage_credit_is_cap: bool,
    /// Usage above the credit is bought in packs of this price. 0 when it is billed as used.
    #[serde(default)]
    pub usage_pack_usd: f64,
    /// The vendor says not to run production apps on this plan, so commercial projects skip it.
    #[serde(default)]
    pub testing_only: bool,
    /// Memory of the always-on database server the base price pays for. 0 when the plan has none.
    #[serde(default)]
    pub db_memory_gb: f64,
    /// Bigger database servers on the same plan, smallest first.
    #[serde(default)]
    pub db_sizes: Vec<DbSize>,
    /// Storage above the included part is sold in steps of this many GB. 0 when it is billed by the GB.
    /// Without an included part, 1 GB is on sale too.
    #[serde(default)]
    pub db_step_gb: f64,
    /// The most storage a database on this plan can have. 0 when nothing here comes near the limit.
    #[serde(default)]
    pub db_cap_gb: f64,
    /// The part of the base price that is the vendor's workspace fee, paid once per workspace.
    #[serde(default)]
    pub workspace_fee_usd: f64,
    /// Users can confirm their sign-in with an authenticator app. Set on auth services only.
    #[serde(default)]
    pub mfa_included: bool,
    pub caveat: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct DbSize {
    pub memory_gb: f64,
    /// Monthly charge on top of the plan's base price.
    pub extra_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct CliffDef {
    pub id: String,
    pub severity: String,
    pub trigger: String,
    pub headline: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Service {
    pub id: String,
    pub name: String,
    pub category: String,
    pub official_url: String,
    pub rss_url: Option<String>,
    pub last_verified: String,
    pub cheaper_alternative_id: Option<String>,
    /// Serves static files only, so it is never suggested in place of a server runtime.
    #[serde(default)]
    pub static_only: bool,
    /// Sold only inside this other service's plans, so it needs one of them.
    #[serde(default)]
    pub bundled_with_id: Option<String>,
    /// Lives in the same workspace as this host: one workspace fee, and no traffic charge between the two.
    #[serde(default)]
    pub shares_workspace_with_id: Option<String>,
    /// The vendor bills requests, not users. User numbers in the tiers assume `REQUESTS_PER_USER` each.
    #[serde(default)]
    pub bills_requests: bool,
    /// Databases on the same engine can replace each other without rewriting queries.
    #[serde(default)]
    pub database_engine: Option<String>,
    /// What letting business customers sign in through their own identity provider costs.
    #[serde(default)]
    pub sso: Option<SsoPricing>,
    /// A free version that ends after a while, for services without a lasting free plan.
    #[serde(default)]
    pub free_trial: Option<String>,
    pub field_note: String,
    pub tiers: Vec<Tier>,
    pub cliffs: Vec<CliffDef>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ScheduledPrice {
    pub effective_date: String,
    pub input_per_1m_usd: f64,
    pub output_per_1m_usd: f64,
    pub cached_input_per_1m_usd: f64,
}

/// A cache-write charge the vendor has announced. Shown with its date; it never enters a total.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ScheduledCacheWrite {
    pub effective_date: String,
    pub cache_write_per_1m_usd: f64,
    pub cache_write_ttl_minutes: u64,
}

/// What the vendor's prompt cache can reuse when a conversation goes on. `None` on a model when it is not published.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct CacheRules {
    /// Prompts below this are not cached. 0 when the vendor names no minimum.
    pub min_tokens: u64,
    /// The end of every prompt, which is billed as normal input each time. A call that adds less than this
    /// therefore pays for the end of the old prompt again.
    pub tail_tokens: u64,
    /// The model's own reply is in the cache too, not only the prompt before it.
    pub keeps_replies: bool,
    pub source_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct LlmModel {
    pub id: String,
    pub provider: String,
    pub name: String,
    pub input_per_1m_usd: f64,
    pub output_per_1m_usd: f64,
    pub cached_input_per_1m_usd: f64,
    /// The most tokens of one request, prompt and reply together. `None` when the vendor limits the two apart.
    #[serde(default)]
    pub context_window_tokens: Option<u64>,
    /// The longest prompt, where the vendor states one of its own.
    #[serde(default)]
    pub max_input_tokens: Option<u64>,
    /// The vendor's page for the model, which states these limits.
    pub context_source_url: String,
    #[serde(default)]
    pub cache_rules: Option<CacheRules>,
    pub long_context_threshold_tokens: Option<u64>,
    pub long_context_input_per_1m_usd: Option<f64>,
    pub long_context_output_per_1m_usd: Option<f64>,
    /// Cached-input rate above the threshold; falls back to the standard cached rate.
    #[serde(default)]
    pub long_context_cached_input_per_1m_usd: Option<f64>,
    /// Total rate for input written to the cache at the default lifetime. It replaces the input rate
    /// for those tokens. `None` when the vendor publishes no separate write rate.
    #[serde(default)]
    pub cache_write_per_1m_usd: Option<f64>,
    #[serde(default)]
    pub long_context_cache_write_per_1m_usd: Option<f64>,
    /// Default cache lifetime that the write rate pays for.
    #[serde(default)]
    pub cache_write_ttl_minutes: Option<u64>,
    #[serde(default)]
    pub scheduled_cache_write: Option<ScheduledCacheWrite>,
    /// Percent off every token rate through the vendor's batch API. `None` when it publishes no batch price.
    #[serde(default)]
    pub batch_discount_pct: Option<f64>,
    /// The batch API bills no cache writes, whatever the standard API charges for them.
    #[serde(default)]
    pub batch_cache_writes_free: bool,
    /// The batch API lists no cached rate, so cached input costs as much there as other input.
    #[serde(default)]
    pub batch_no_cache_discount: bool,
    /// The hours these rates apply to, for vendors that charge half at all other times.
    #[serde(default)]
    pub peak_hours: Option<String>,
    /// Vendor-announced price change that takes over on its effective date.
    #[serde(default)]
    pub scheduled_price: Option<ScheduledPrice>,
    /// Older models only: the current model of the same vendor to weigh it against.
    #[serde(default)]
    pub successor_id: Option<String>,
    /// Whether the vendor itself recommends that model in place of this one.
    #[serde(default)]
    pub successor_recommended: bool,
    /// How many percent more tokens that model counts for the same text, where the vendor says so.
    #[serde(default)]
    pub successor_extra_tokens_pct: Option<u32>,
    /// Older models only: when the vendor stops serving it.
    #[serde(default)]
    pub shutdown: Option<Shutdown>,
    pub official_url: String,
    pub last_verified: String,
    pub cheaper_alternative_id: Option<String>,
    pub field_note: String,
}

/// The end of a model in its vendor's own API. Cloud platforms that resell it can have other dates.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Shutdown {
    pub date: String,
    /// The vendor gives the earliest possible date, not a fixed one.
    #[serde(default)]
    pub earliest: bool,
    /// The model names that stop working.
    pub api_names: Vec<String>,
    pub source_url: String,
    /// What the recommended model does differently that changes the bill.
    pub switching_note: String,
}

/// What a vendor has announced: a new price, the end of a free period or an offer, or a product that closes
/// (data/coming_changes.json). Models that close are in `closing_models` and on the models themselves.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ComingChange {
    pub id: String,
    pub vendor: String,
    /// Names the change in a list, such as "R2 storage".
    pub title: String,
    /// The first day of the new terms, or the last day of an offer. `None` when the vendor names no day.
    pub date: Option<String>,
    /// Stands in for the day when there is none, such as "Early 2027". Empty otherwise.
    #[serde(default)]
    pub when: String,
    /// The last day it can still arrive, when the vendor names a stretch that starts on `date`.
    #[serde(default)]
    pub until: Option<String>,
    /// "price", "billing" (free until then), "surcharge" (on top of the old bill), "offer", "closes" or "terms".
    pub kind: String,
    #[serde(default)]
    pub prices: Vec<ChangedPrice>,
    pub change: String,
    /// Who it touches.
    pub who: String,
    /// What to do about it; empty when there is nothing to do.
    #[serde(default)]
    pub action: String,
    /// Our page with the numbers behind it; empty when there is none.
    #[serde(default)]
    pub path: String,
    /// The services whose pages show it.
    #[serde(default)]
    pub service_ids: Vec<String>,
    /// Our totals use the new prices already.
    #[serde(default)]
    pub in_totals: bool,
    /// The vendor's own pages, the one with the date first.
    pub sources: Vec<String>,
    pub last_verified: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ChangedPrice {
    /// Follows the amount: "per GB a month".
    pub unit: String,
    pub before_usd: f64,
    pub after_usd: f64,
}

/// A closing model whose price we do not track, such as speech and image models.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ClosingModel {
    pub id: String,
    pub provider: String,
    /// What it is for, such as "Text to speech".
    pub kind: String,
    pub api_names: Vec<String>,
    pub date: String,
    #[serde(default)]
    pub earliest: bool,
    /// What the vendor recommends instead; empty when it names nothing.
    pub replacement: String,
    pub note: String,
    pub source_url: String,
    pub last_verified: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct CreditProgram {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub category: String,
    pub status: String,
    pub headline_value_usd: u64,
    pub realistic_solo_value_usd: u64,
    pub realistic_funded_value_usd: u64,
    /// `None` when the vendor does not say when approved credits run out.
    pub expiry_months: Option<u32>,
    pub company_requirement: String,
    pub funding_requirement: String,
    pub student_or_oss_only: bool,
    /// `None` when the vendor does not state the rule either way.
    pub requires_custom_domain_email: Option<bool>,
    pub requires_live_website: Option<bool>,
    pub covers_service_ids: Vec<String>,
    pub exclusions: Vec<String>,
    pub common_rejection_reasons: Vec<String>,
    pub official_url: String,
    pub last_verified: String,
    pub field_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct StackInput {
    pub hosting_id: String,
    pub database_id: String,
    pub auth_id: String,
    pub email_id: String,
    pub llm_model_id: String,
    pub mau: u64,
    pub seats: u32,
    pub db_gb: f64,
    /// Memory the database server needs around the clock, in GB. 0 takes the smallest plan that fits.
    #[serde(default)]
    pub db_memory_gb: f64,
    /// Requests to server code per user a month. Only hosts that bill requests use it.
    #[serde(default = "default_requests_per_user")]
    pub requests_per_user: u64,
    pub egress_gb: f64,
    pub emails_per_month: u64,
    pub ai_requests_per_day: u64,
    pub avg_input_tokens: u64,
    pub avg_output_tokens: u64,
    pub cache_hit_pct: f64,
    pub commercial: bool,
    pub need_soc2: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Preset {
    pub id: String,
    pub name: String,
    pub summary: String,
    pub hosting_id: String,
    pub database_id: String,
    pub auth_id: String,
    pub email_id: String,
    pub llm_model_id: String,
    pub mau: u64,
    pub seats: u32,
    pub db_gb: f64,
    /// Memory the database server needs around the clock, in GB. 0 takes the smallest plan that fits.
    #[serde(default)]
    pub db_memory_gb: f64,
    /// Requests to server code per user a month. Only hosts that bill requests use it.
    #[serde(default = "default_requests_per_user")]
    pub requests_per_user: u64,
    pub egress_gb: f64,
    pub emails_per_month: u64,
    pub ai_requests_per_day: u64,
    pub avg_input_tokens: u64,
    pub avg_output_tokens: u64,
    pub cache_hit_pct: f64,
    pub commercial: bool,
    pub need_soc2: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ChangelogEntry {
    pub date: String,
    pub scope: String,
    pub author: String,
    pub note: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum UpdateKind {
    /// We had published something wrong.
    Correction,
    /// The record was right and the vendor changed its price or rules.
    VendorChange,
}

/// A change to a published record that altered what a visitor reads. Shown on /corrections/ and in the RSS feed.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RecordUpdate {
    /// The day the new value went live.
    pub date: String,
    pub record_id: String,
    pub kind: UpdateKind,
    pub before: String,
    pub after: String,
}

/// Object storage, priced for one region and the standard storage class. `note` names both.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StorageService {
    pub id: String,
    pub name: String,
    pub vendor: String,
    /// The tracked service of the same vendor, when there is one.
    pub service_id: Option<String>,
    pub official_url: String,
    pub last_verified: String,
    /// The vendor asks for a CDN of another company in front of files that many people download.
    pub advises_cdn: bool,
    pub note: String,
    pub plans: Vec<StoragePlan>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StoragePlan {
    pub name: String,
    pub base_usd: f64,
    /// Pays for usage before you do. It does not reduce the base price.
    pub usage_credit_usd: f64,
    /// The plan has no overage: it does not fit once an included amount is used up.
    pub stops_at_included: bool,
    /// Most data the published price covers; above it the vendor asks you to contact sales. 0 when there is no such limit.
    pub max_stored_gb: u64,
    /// Most traffic and downloads the plan allows; 0 when it has no such limit.
    pub max_egress_gb: u64,
    pub max_reads: u64,
    /// Most traffic the vendor's policy allows, as a multiple of the GB stored; 0 when there is none.
    pub max_egress_x_stored: u64,
    /// The least you pay in a month, however little you use.
    pub minimum_usd: f64,
    pub included_stored_gb: u64,
    pub stored_steps: Vec<StorageStep>,
    /// Share of downloads answered by the vendor's own CDN. 0 when there is none, or when it does
    /// not change the bill.
    pub cached_pct: u32,
    /// Traffic and downloads that reach the storage itself.
    pub included_egress_gb: u64,
    /// Free traffic that grows with the data: this many times the GB stored.
    pub included_egress_x_stored: u64,
    pub egress_steps: Vec<StorageStep>,
    /// Traffic answered by the CDN. `cached_usd_per_gb` is null when it is billed together with the
    /// rest, by `egress_steps`.
    pub included_cached_gb: u64,
    pub cached_usd_per_gb: Option<f64>,
    pub included_writes: u64,
    pub write_usd_per_1m: f64,
    pub included_reads: u64,
    pub read_usd_per_1m: f64,
    /// Charged for every download, cached or not.
    pub included_cdn_requests: u64,
    pub cdn_request_usd_per_1m: f64,
    /// Usage is rounded up to a full GB and a full million requests.
    pub whole_units: bool,
}

/// Price of each GB after the included ones, by its position. `up_to_gb` is 0 on the last step.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StorageStep {
    pub up_to_gb: u64,
    pub usd_per_gb: f64,
}

/// One month of use. `writes` are uploads and other changes, `reads` are downloads.
#[derive(Debug, Clone, Copy)]
pub struct StorageUse {
    pub stored_gb: u64,
    pub egress_gb: u64,
    pub writes: u64,
    pub reads: u64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct StorageEstimate {
    pub plan: String,
    pub monthly_usd: f64,
    pub formula: String,
}

/// What a vendor lets a paying customer do about a bill that runs away.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SpendControl {
    /// The live service stops at a limit: an amount you set, or the quota of the plan.
    Stops,
    /// You pay first, and requests fail when the balance is used up.
    Prepaid,
    /// The vendor names no charge for more use.
    Free,
    /// Only some products or plans have a limit.
    Partly,
    /// The price is fixed, except for extra traffic, which nothing stops.
    Traffic,
    /// The vendor writes to you, and usage goes on.
    Alerts,
    None,
}

/// Whether a vendor stops at your budget. Every sentence restates the vendor's own docs, which `sources` lists.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SpendLimit {
    pub id: String,
    pub name: String,
    pub group: String,
    /// Service ids, storage ids or LLM providers these rules hold for.
    pub covers: Vec<String>,
    pub control: SpendControl,
    /// None when nothing stops, or when the vendor does not say.
    pub on_by_default: Option<bool>,
    /// What happens on a paid plan when usage explodes, in one or two sentences.
    pub summary: String,
    /// What happens at the limit of the free plan. None when there is no free plan or the vendor does not say.
    pub free_plan: Option<String>,
    /// What the limit does not cover.
    pub still_billed: Option<String>,
    /// How late the limit can act, in the vendor's terms.
    pub delay: Option<String>,
    pub resume: Option<String>,
    /// Where to set it.
    pub setup: Option<String>,
    /// What the vendor says about attack traffic, leaked keys or refunds.
    pub promise: Option<String>,
    pub sources: Vec<String>,
    pub last_verified: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct PaymentPlan {
    pub name: String,
    pub monthly_usd: f64,
    /// Percent of what the customer pays.
    pub pct: f64,
    pub fixed_usd: f64,
}

/// What the vendor takes when it sends one payout to a US bank account.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct PayoutFee {
    pub fixed_usd: f64,
    pub pct: f64,
    /// The least a payout costs.
    pub min_usd: f64,
    /// A payout under this amount costs `small_usd` more. 0 when there is no such rule.
    pub small_below_usd: f64,
    pub small_usd: f64,
    /// The smallest balance it pays out. 0 when it names none.
    pub min_balance_usd: f64,
    pub note: String,
}

/// An offer for stores that leave Lemon Squeezy. `pct_off` is 0 when it is not a lower rate.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct MovingOffer {
    pub pct_off: f64,
    pub until: Option<String>,
    pub detail: String,
}

/// What a seller of digital products gets besides payments, in a few words each.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct PaymentFeatures {
    pub license_keys: String,
    pub files: String,
    pub paypal: String,
    pub affiliates: String,
    /// Whether subscribers from Lemon Squeezy keep paying with their saved card. Empty for Lemon Squeezy.
    pub saved_cards: String,
}

/// How a plan charges for several projects.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum ProjectBilling {
    /// All projects share the plan, its price and its limits.
    Pooled,
    /// Every project pays the plan price, less the part that is paid once.
    Each,
    /// Every project pays for the hours it is awake.
    Hourly,
    /// Projects share servers of a fixed size.
    Server,
}

/// What a plan of a tracked service charges and allows for several small projects.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectPlan {
    pub tier_id: String,
    pub billing: ProjectBilling,
    /// Paid once however many projects there are.
    pub fee_usd: f64,
    /// Hourly plans: usage the fee pays for.
    pub credit_usd: f64,
    /// The projects stop when the credit is used up.
    pub credit_is_cap: bool,
    /// Hourly plans: one project awake for one hour.
    pub hour_usd: f64,
    /// Hourly plans: each GB in a database for a month.
    pub storage_per_gb_usd: f64,
    /// Hourly plans: traffic, from the first GB. The other plans use the rate of their tier.
    pub egress_per_gb_usd: f64,
    /// 0 when the vendor names no limit. On a server, how many we count as fitting.
    pub max_projects: u32,
    /// Storage of all projects together. 0 when there is no such limit.
    pub max_total_db_gb: f64,
    /// Awake hours a month, for each project and for all together. 0 when not limited.
    pub hours_each: f64,
    pub hours_total: f64,
    /// Goes to sleep when idle, and that cannot be switched off.
    pub always_sleeps: bool,
    /// Whether the traffic a plan includes is for all projects together.
    pub egress_shared: bool,
    /// Some projects can stay on this plan while the others are on a paid one.
    pub beside_paid: bool,
    pub note: String,
}

/// How a tracked service charges for more than one project (data/project_rules.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectRule {
    pub service_id: String,
    pub last_verified: String,
    pub summary: String,
    pub watch_out: String,
    pub plans: Vec<ProjectPlan>,
    pub sources: Vec<String>,
}

/// Price of each unit by its position, counted from the first one. `up_to` is 0 on a last step without an end.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PriceStep {
    pub up_to: u64,
    pub usd: f64,
}

/// What a plan charges for logs and errors. An empty list means it does not bill them.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LogPlan {
    pub name: String,
    /// Tools only. A host's own plan fee is not a cost of its logs.
    pub base_usd: f64,
    /// Each GB received, with the included ones as a first step at $0.
    pub gb_steps: Vec<PriceStep>,
    /// Days the logs are kept, where keeping them is billed.
    pub kept_days: f64,
    /// Each GB kept for a month of 30 days.
    pub gb_month_steps: Vec<PriceStep>,
    pub usd_per_1m_events: f64,
    pub error_steps: Vec<PriceStep>,
    /// The plan takes no more than its last steps.
    pub stops_at_included: bool,
}

/// Whether a vendor charges for logs (data/log_costs.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LogRule {
    pub id: String,
    pub name: String,
    /// The tracked service these rules belong to.
    pub service_id: Option<String>,
    /// "platform" for a host or database that logs what it runs, "tool" for one you send logs to.
    pub kind: String,
    pub last_verified: String,
    pub plans: Vec<LogPlan>,
    /// Why the price is not billed yet, where it is not.
    pub not_yet: Option<String>,
    /// How long the logs can be read, in words, where the vendor's pages we read say so.
    pub kept: Option<String>,
    pub summary: String,
    pub pay_less: String,
    pub sources: Vec<String>,
}

/// One month of an app.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LogUse {
    pub requests: u64,
    pub kb_per_request: f64,
    /// Events of one request, as Vercel counts them.
    pub events_per_request: u32,
    pub errors: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LogEstimate {
    pub plan: String,
    pub monthly_usd: f64,
    pub formula: String,
}

/// A GitHub Copilot plan and the AI credits in it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CopilotPlan {
    pub id: String,
    pub name: String,
    /// "person" for a plan someone buys for themselves, "seat" for one an organization buys.
    pub sold_to: String,
    pub price_usd: f64,
    /// All credits of a month, with the flex part that GitHub can change.
    pub credits: f64,
    pub flex_credits: f64,
    pub note: String,
}

/// What one Copilot code review costs on average, by GitHub's own estimate.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CopilotReview {
    pub id: String,
    pub name: String,
    pub average_usd: f64,
    pub low_usd: f64,
    pub high_usd: f64,
}

/// The token rates GitHub turns into credits. They can differ from the vendor's own API prices.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CopilotModel {
    pub id: String,
    pub vendor: String,
    pub name: String,
    /// The same model in models.json or older_models.json, where we track it.
    pub model_id: Option<String>,
    /// Ids of the plans that offer it.
    pub plans: Vec<String>,
    pub input_per_1m_usd: f64,
    pub cached_input_per_1m_usd: f64,
    pub cache_write_per_1m_usd: Option<f64>,
    pub output_per_1m_usd: f64,
    pub long_context_threshold_tokens: Option<u64>,
    pub long_context_input_per_1m_usd: Option<f64>,
    pub long_context_cached_input_per_1m_usd: Option<f64>,
    pub long_context_cache_write_per_1m_usd: Option<f64>,
    pub long_context_output_per_1m_usd: Option<f64>,
    pub note: String,
}

/// Where each part of the Copilot record was read.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CopilotSources {
    pub models: String,
    pub plans: String,
    pub individuals: String,
    pub organizations: String,
    pub reviews: String,
    pub review_default: String,
}

/// GitHub Copilot's billing in AI credits (data/copilot.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CopilotRules {
    pub last_verified: String,
    pub credit_usd: f64,
    /// Off the model rates on paid plans when Copilot picks the model itself. Not in our totals.
    pub auto_discount_pct: f64,
    pub plans: Vec<CopilotPlan>,
    pub reviews: Vec<CopilotReview>,
    pub models: Vec<CopilotModel>,
    pub sources: CopilotSources,
}

/// One person's month. A task is a series of model calls that each send the whole context again.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CopilotUse {
    pub tasks: u32,
    pub calls: u32,
    pub input_tokens: u64,
    pub cached_pct: f64,
    pub output_tokens: u64,
    pub lite: u32,
    pub balanced: u32,
    pub max: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CopilotEstimate {
    pub credits_used: f64,
    /// Used beyond what the plan includes.
    pub credits_extra: f64,
    pub monthly_usd: f64,
}

/// Several small projects of the same size, for one person. Everything but `projects` is per project.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ProjectUse {
    pub projects: u32,
    pub mau: u64,
    pub db_gb: f64,
    pub egress_gb: f64,
    /// Hours a day it is awake. 24 means it must never sleep.
    pub awake_hours: f64,
    pub commercial: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ProjectEstimate {
    /// One plan, or the free one and the paid one side by side, or the sizes of the servers.
    pub tier_ids: Vec<String>,
    pub plan: String,
    pub monthly_usd: f64,
    pub formula: String,
}

/// A service that takes card payments for digital products, at its US prices.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct PaymentService {
    pub id: String,
    pub name: String,
    pub official_url: String,
    pub last_verified: String,
    /// The vendor is the seller on paper, so it files the sales tax.
    pub merchant_of_record: bool,
    /// Last day it processes payments.
    pub closes_on: Option<String>,
    pub plans: Vec<PaymentPlan>,
    /// Added for cards issued outside the US.
    pub international_pct: f64,
    /// Added for subscription payments.
    pub subscription_pct: f64,
    pub payout: PayoutFee,
    pub moving_offer: Option<MovingOffer>,
    /// What one dispute costs.
    pub dispute: String,
    pub features: Option<PaymentFeatures>,
    /// What can move over from a Lemon Squeezy store.
    pub moves: Option<String>,
    pub note: String,
    pub sources: Vec<String>,
}

/// One month of sales. Amounts are what customers pay.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PaymentUse {
    pub sales: u32,
    pub price_usd: f64,
    /// Share of sales paid with a card from outside the US.
    pub international_pct: f64,
    pub subscription_pct: f64,
    pub from_lemon_squeezy: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PaymentEstimate {
    pub plan: String,
    pub fees_usd: f64,
    /// One payout a month to a US bank.
    pub payout_usd: f64,
    pub monthly_usd: f64,
    pub formula: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Dataset {
    pub services: Vec<Service>,
    pub storage: Vec<StorageService>,
    pub payments: Vec<PaymentService>,
    pub models: Vec<LlmModel>,
    /// Models that a newer one replaced and that the vendor still serves. Rankings and the simulator leave them out.
    pub older_models: Vec<LlmModel>,
    pub closing_models: Vec<ClosingModel>,
    pub coming_changes: Vec<ComingChange>,
    pub spend_limits: Vec<SpendLimit>,
    pub project_rules: Vec<ProjectRule>,
    pub copilot: CopilotRules,
    pub github_actions: ActionsRules,
    pub log_costs: Vec<LogRule>,
    pub transcription: Vec<TranscriptionModel>,
    pub text_to_speech: Vec<SpeechModel>,
    pub image_generation: Vec<ImageModel>,
    pub embeddings: Vec<EmbeddingModel>,
    pub vector_stores: Vec<VectorStore>,
    pub sandboxes: Vec<Sandbox>,
    pub search_apis: Vec<SearchApi>,
    pub app_hosts: Vec<AppHost>,
    pub server_lists: Vec<ServerList>,
    pub open_models: Vec<OpenModel>,
    pub model_hosts: Vec<ModelHost>,
    pub coding_plans: Vec<CodingTool>,
    pub job_services: Vec<JobService>,
    pub cron_services: Vec<CronService>,
    pub support_plans: Vec<SupportVendor>,
    pub support_included: Vec<SupportIncluded>,
    pub old_versions: Vec<OldVersionOffer>,
    pub old_version_hosts: Vec<OldVersionHost>,
    pub redis_hosts: Vec<RedisHost>,
    pub redis_extended_support: RedisExtendedSupport,
    pub kubernetes_hosts: Vec<KubernetesHost>,
    pub credits: Vec<CreditProgram>,
    pub presets: Vec<Preset>,
    pub changelog: Vec<ChangelogEntry>,
    /// Newest first.
    pub updates: Vec<RecordUpdate>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AudioMode {
    Recorded,
    Live,
}

/// How exactly a transcript says when something was spoken. Each one includes the one before it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Timestamps {
    None,
    Segment,
    Word,
}

/// What a speech-to-text model charges for a minute of audio (data/transcription.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TranscriptionModel {
    pub id: String,
    pub provider: String,
    pub name: String,
    pub mode: AudioMode,
    /// Dollars for each minute of audio in a month, with the free ones as a first step at $0.
    pub minute_steps: Vec<PriceStep>,
    /// The vendor bills tokens and gives the price of a minute as an estimate.
    pub estimated: bool,
    /// Monthly plan that is needed once the free minutes are used up.
    pub plan_usd: f64,
    /// 0 when they are part of the price, null when the model has none.
    pub speaker_labels_usd_per_minute: Option<f64>,
    /// Null when the vendor's pages we read do not say.
    pub timestamps: Option<Timestamps>,
    /// Speech in another language into English text: 0 when the price stays the same, null when the model cannot.
    pub translation_usd_per_minute: Option<f64>,
    /// The times in a translated text. None when the model does not translate or the vendor's pages do not say.
    pub translation_timestamps: Option<Timestamps>,
    /// The day the vendor shuts it down.
    pub closes: Option<String>,
    pub note: String,
    /// What costs nothing, as the end of a sentence. Only daily amounts of free minutes are in `minute_steps`.
    pub free: Option<String>,
    pub source_url: String,
    pub last_verified: String,
}

/// What a text-to-speech model charges for reading text aloud (data/text_to_speech.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SpeechModel {
    pub id: String,
    pub provider: String,
    pub name: String,
    /// Dollars for a million characters. `up_to` is in characters, with the free ones of a month as a first step at $0.
    pub million_character_steps: Vec<PriceStep>,
    /// Dollars for each minute of audio, for models that bill it in tokens. 0 for the others.
    pub usd_per_audio_minute: f64,
    /// Monthly plan that is needed once the free characters are used up.
    pub plan_usd: f64,
    /// Answers the request of OpenAI's /v1/audio/speech, so only the address, key, model and voice change.
    pub openai_request: bool,
    /// Null when the vendor's pages we read do not say.
    pub english_only: Option<bool>,
    /// The vendor calls it a preview, so it can change or stop at short notice.
    pub preview: bool,
    /// The day the vendor shuts it down.
    pub closes: Option<String>,
    pub note: String,
    /// What costs nothing, as the end of a sentence. Only monthly amounts without an end are in `million_character_steps`.
    pub free: Option<String>,
    pub source_url: String,
    pub last_verified: String,
}

/// One month of text and what the model must do.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SpeechUse {
    pub characters: f64,
    /// How fast the voice speaks. It decides how much audio the text makes.
    pub characters_per_minute: f64,
    pub openai_request: bool,
    pub other_language: bool,
}

/// What an image model charges for one picture at one quality setting (data/image_generation.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ImageModel {
    pub id: String,
    pub provider: String,
    pub name: String,
    /// The quality setting this price is for. Null when the model has none.
    pub quality: Option<String>,
    pub api_names: Vec<String>,
    /// Dollars for a picture of 1024 x 1024, of 2048 x 2048 and of 4K. Null when the model does not make that size.
    pub usd_1k: Option<f64>,
    pub usd_2k: Option<f64>,
    pub usd_4k: Option<f64>,
    /// Taken off when the pictures may take up to a day. Null when there is no such price.
    pub batch_discount_pct: Option<f64>,
    /// What each day is free, in dollars at the prices above. Only whole pictures count.
    pub free_usd_per_day: f64,
    /// Monthly plan that is needed once the free pictures are used up.
    pub plan_usd: f64,
    /// The day the vendor shuts it down.
    pub closes: Option<String>,
    pub note: String,
    pub free: Option<String>,
    pub source_url: String,
    pub last_verified: String,
}

/// What a model charges for turning text into a vector that can be searched (data/embeddings.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EmbeddingModel {
    pub id: String,
    pub provider: String,
    pub name: String,
    pub api_name: String,
    pub usd_per_1m_tokens: f64,
    /// Taken off when the vectors may take up to a day. Null when there is no such price.
    pub batch_discount_pct: Option<f64>,
    /// How many numbers a vector has when you ask for nothing else.
    pub dimensions: u32,
    /// The API can return vectors with fewer numbers.
    pub shorter_vectors: bool,
    /// The longest text for one vector. Null when the vendor's own pages disagree.
    pub max_input_tokens: Option<u32>,
    /// What each day is free, in dollars at the price above.
    pub free_usd_per_day: f64,
    /// Tokens that each account gets for nothing one time. They do not count for the batch price.
    pub free_tokens_once: f64,
    /// Monthly plan that is needed once the free tokens are used up.
    pub plan_usd: f64,
    /// The day the vendor shuts it down.
    pub closes: Option<String>,
    pub note: String,
    pub free: Option<String>,
    pub source_url: String,
    pub last_verified: String,
}

/// Text that is turned into vectors: all of it once, on one day, and then some every month.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EmbeddingUse {
    pub tokens_once: f64,
    pub tokens_per_month: f64,
    /// The first load may take up to a day. New texts and searches do not wait.
    pub batch: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct EmbeddingEstimate {
    pub once_usd: f64,
    pub monthly_usd: f64,
}

/// A model that several companies run on their own servers (data/open_models.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OpenModel {
    pub id: String,
    /// The page that lists it: "kimi" is /open-model-pricing/kimi/.
    pub family: String,
    pub maker: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HostedLong {
    pub above_tokens: u32,
    pub input_per_1m_usd: f64,
    pub cached_input_per_1m_usd: Option<f64>,
    pub output_per_1m_usd: f64,
}

/// What one company charges for one of these models.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HostedPrice {
    pub model: String,
    /// "Peak hours" where the price depends on the time of day.
    pub when: Option<String>,
    pub input_per_1m_usd: f64,
    /// Null when repeated input costs the same as new input, or when the host does not say what it costs.
    pub cached_input_per_1m_usd: Option<f64>,
    /// Repeated input can cost less than we count: the host does not state its price, or its pages disagree. `note` says which.
    #[serde(default)]
    pub cached_at_most: bool,
    pub output_per_1m_usd: f64,
    /// The longest prompt with its answer. Null when the price page does not say.
    pub max_tokens: Option<u32>,
    /// The longest answer. Null when we have not read one.
    #[serde(default)]
    pub max_output_tokens: Option<u32>,
    /// Other rates for the whole request once its input is longer than this.
    #[serde(default)]
    pub long: Option<HostedLong>,
    /// How far the weights are compressed, "4-bit" for example. Null when the host does not say.
    pub weights: Option<String>,
    pub note: Option<String>,
}

/// A company that runs open models, with its whole price list (data/model_hosts.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModelHost {
    pub id: String,
    pub name: String,
    /// The maker of the models, when this is the maker's own API.
    pub makes: Option<String>,
    pub prices: Vec<HostedPrice>,
    /// What is cheaper for requests that can wait.
    pub waiting: Option<String>,
    pub caching: Option<String>,
    pub region: Option<String>,
    /// What a new or small account gets for nothing.
    pub free: Option<String>,
    /// The models in `prices` that the free amount covers without a paid plan.
    #[serde(default)]
    pub free_models: Vec<String>,
    /// What the host says about its weights where it does not say it for each model.
    #[serde(default)]
    pub weights: Option<String>,
    pub note: Option<String>,
    /// The first one has the prices.
    pub sources: Vec<String>,
    pub last_verified: String,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HostedUse {
    pub requests_per_day: f64,
    pub input_tokens: f64,
    pub output_tokens: f64,
    /// Share of the input that repeats an earlier prompt.
    pub cache_pct: f64,
}

/// What a vector database bills. A search looks through the whole index, so its price grows with the index.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VectorUnit {
    /// Vectors at 4 bytes a number, with the text next to them.
    StoredGb,
    /// The text next to the vectors alone.
    TextGb,
    /// Millions of numbers in the stored vectors.
    StoredNumbers,
    /// Millions of numbers in the stored vectors and in the search vectors of the month, counted once a month.
    SearchedNumbers,
    /// What all searches of the month look through together (see `ScanRule`).
    ScannedGb,
    Searches,
    /// Searches and new vectors.
    Requests,
    WrittenGb,
    /// The text of 10 results for each search.
    ReturnedGb,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct VectorMeter {
    pub unit: VectorUnit,
    pub steps: Vec<PriceStep>,
    /// The plan takes no more than this in a month.
    pub limit: Option<f64>,
}

/// How much of the index counts for one search: all of it, at least `minimum_gb`, and less of what is beyond a step.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScanRule {
    pub minimum_gb: f64,
    /// The steps count vectors instead of GB.
    pub steps_in_vectors: bool,
    /// The text next to a vector does not count.
    pub without_text: bool,
    pub steps: Vec<ScanStep>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScanStep {
    /// 0 for no end.
    pub up_to: u64,
    pub share: f64,
}

/// A database server and the vectors that the vendor's own benchmark keeps in it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct VectorServer {
    pub name: String,
    pub memory_gb: f64,
    /// On top of the plan.
    pub extra_usd: f64,
    pub holds: Vec<ServerRoom>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ServerRoom {
    pub dimensions: u32,
    pub vectors: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct VectorPlan {
    pub name: String,
    pub base_usd: f64,
    /// The least a month costs. Usage counts towards it.
    pub minimum_usd: f64,
    pub max_dimensions: Option<u32>,
    /// The most vectors in one index.
    pub max_vectors: Option<u64>,
    pub meters: Vec<VectorMeter>,
    /// Empty when the vendor does not sell servers. From small to large.
    pub servers: Vec<VectorServer>,
}

/// What a vector database charges for keeping and searching vectors (data/vector_stores.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct VectorStore {
    pub id: String,
    pub provider: String,
    pub name: String,
    /// The vendor counts 1,024 bytes as a kilobyte.
    pub binary_gb: bool,
    /// Collections too big for every plan have a price on request.
    pub bigger_on_request: bool,
    pub scan: ScanRule,
    pub plans: Vec<VectorPlan>,
    pub note: String,
    pub sources: Vec<String>,
    pub last_verified: String,
}

/// A collection of vectors in one index and a month of work on it.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct VectorUse {
    pub vectors: f64,
    pub dimensions: u32,
    /// Text and other fields stored next to each vector.
    pub text_bytes: f64,
    pub searches: f64,
    pub new_vectors: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct VectorEstimate {
    pub plan: String,
    pub monthly_usd: f64,
    pub formula: String,
}

/// What an hour of one vCPU or one GB of memory costs in a sandbox.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SandboxRate {
    pub usd_per_hour: f64,
    /// The part of the size that is billed even when nothing uses it: 1 when the vendor bills the size, 0 when it bills the use.
    pub kept_share: f64,
    /// The least that is billed, in vCPU or GB.
    pub kept_min: f64,
}

/// The same for the processor, which some vendors sell by the core of two vCPU.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SandboxCpu {
    pub usd_per_hour: f64,
    pub kept_share: f64,
    pub kept_min: f64,
    /// How many vCPU the price is for.
    pub vcpus: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SandboxDisk {
    pub usd_per_gb: f64,
    /// The price is for this many hours: 1, or 730 for a month.
    pub hours: f64,
    /// Free in each sandbox.
    pub free_gb: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SandboxSize {
    /// Null when the vendor does not say it.
    pub vcpu: Option<f64>,
    pub memory_gb: f64,
    /// One price for everything, however hard the sandbox works.
    pub usd_per_hour: Option<f64>,
    /// When a vCPU-hour costs something else in this size.
    pub cpu_usd_per_hour: Option<f64>,
}

/// What a plan includes each month.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SandboxIncluded {
    pub cpu_hours: f64,
    pub memory_gb_hours: f64,
    pub disk_gb_hours: f64,
    /// Hours of a sandbox with one price for everything.
    pub hours: f64,
    pub starts: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SandboxPlan {
    pub name: String,
    pub base_usd: f64,
    /// Usage that the plan includes each month, in dollars.
    pub credit_usd: f64,
    /// The plan ends when the included usage is gone, and the whole month is on another plan.
    pub hard_stop: bool,
    pub max_vcpu: Option<f64>,
    pub max_memory_gb: Option<f64>,
    /// The longest run without a pause.
    pub max_minutes: Option<f64>,
    /// Sandboxes at the same time.
    pub max_open: Option<f64>,
    /// vCPU and memory of all sandboxes that are open at the same time.
    pub pool_vcpu: Option<f64>,
    pub pool_memory_gb: Option<f64>,
    /// Shorter runs are billed as this many minutes.
    pub min_minutes: f64,
    /// From small to big. Empty when every size up to the maximum can be had.
    pub sizes: Vec<SandboxSize>,
    pub included: SandboxIncluded,
}

/// A plan of a host. The containers or servers come on top of its fee.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AppPlan {
    pub name: String,
    pub fee_usd: f64,
    /// Usage that the fee pays for.
    pub credit_usd: f64,
    /// The plan ends when the credit is gone, and the whole month is on another plan.
    pub hard_stop: bool,
    pub max_people: Option<u32>,
    pub soc2: bool,
    /// Traffic to the internet that the plan includes, on top of what each container brings.
    pub included_gb: f64,
    /// Null when the vendor names no price for more.
    pub egress_usd_per_gb: Option<f64>,
    /// Set when more traffic costs less for each GB. It then counts in place of `egress_usd_per_gb`, the price most pay.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub egress_steps: Vec<StorageStep>,
    /// The most memory of one container.
    pub max_memory_gb: Option<f64>,
    pub max_containers: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AppSize {
    pub name: String,
    pub memory_gb: f64,
    /// In the words of the vendor: "2 shared CPUs".
    pub cpu: String,
    pub usd: f64,
    pub included_gb: f64,
    pub max_containers: Option<u32>,
    /// Several containers of this size have to be different programs, such as web and worker.
    pub single_copy: bool,
}

/// The price of a month when the vendor bills what an app uses.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AppMeter {
    pub memory_usd_per_gb: f64,
    pub cpu_usd: f64,
}

/// "container": the vendor runs it. "server": you look after the whole machine.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AppHostKind {
    Container,
    Server,
}

/// Every server that a vendor lists, with its price in each region (data/server_lists.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ServerList {
    pub id: String,
    /// The vendor's short name.
    pub vendor: String,
    /// The hosting service with a page of its own, if there is one.
    pub service_id: Option<String>,
    pub name: String,
    pub regions: Vec<ServerRegion>,
    /// The region whose prices the plans of the service use. Null without a service.
    pub plan_region: Option<String>,
    /// How the vendor counts traffic: TB, GB or GiB.
    pub traffic_unit: String,
    /// Traffic that every account gets on top of what its servers include.
    pub free_traffic: f64,
    /// Whether incoming traffic uses up the included traffic too. Only outgoing traffic is ever billed.
    pub inbound_counts: bool,
    /// Monthly price of an IPv4 address, 0 if every server comes with one. The prices of the servers include one.
    pub ipv4_usd: f64,
    /// Whether the list has every size that the vendor sells.
    pub complete: bool,
    /// Empty when backups do not cost a share of the server's price.
    pub backups: Vec<ServerBackup>,
    pub rules: ServerRules,
    pub servers: Vec<ListedServer>,
    /// Servers that the vendor puts together and bills by the hour.
    pub hourly: Option<HourlyServer>,
    pub note: String,
    pub sources: Vec<String>,
    pub last_verified: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ServerRegion {
    pub id: String,
    pub name: String,
    pub cities: String,
    /// The parts of the world it lies in: usa, europe, asia (with Australia) or other.
    pub areas: Vec<String>,
    /// Price of one TB, GB or GiB above the traffic that the server includes. Null when it cannot be bought.
    pub extra_traffic_usd: Option<f64>,
}

/// Rules of the bill, each short enough for a cell of a table.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ServerRules {
    /// What a server costs while it is switched off.
    pub stopped: String,
    pub billed: String,
    pub backup: String,
}

/// What automatic backups add, in percent of the server's price.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ServerBackup {
    pub name: String,
    pub pct: f64,
}

/// Hourly price of each part of a server that the customer puts together.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HourlyServer {
    pub name: String,
    pub shared_vcpu_usd: f64,
    pub dedicated_vcpu_usd: f64,
    pub memory_gb_usd: f64,
    pub disk_gb_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListedServer {
    pub name: String,
    /// The vendor's name for this group of servers.
    pub line: String,
    pub vcpus: u32,
    /// Null when the vendor's list does not name it.
    pub cpu: Option<String>,
    /// Whether the processors are for this server alone.
    pub dedicated: bool,
    pub memory_gb: f64,
    pub disk_gb: f64,
    /// False when the vendor marked it as sold out everywhere on the day of the check.
    pub available: bool,
    pub prices: Vec<ServerPrice>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ServerPrice {
    pub region: String,
    pub usd: f64,
    /// Null when the vendor names no price in euros.
    pub eur: Option<f64>,
    /// Null when traffic has no limit.
    pub included_traffic: Option<f64>,
    /// Sold out in this region on the day of the check.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub sold_out: bool,
}

/// What a server has to have, and the traffic of a month. An empty area means anywhere.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ServerNeed {
    pub area: String,
    pub memory_gb: f64,
    pub vcpus: u32,
    pub disk_gb: f64,
    /// Processors that no other customer uses.
    pub dedicated: bool,
    pub out_gb: f64,
    pub in_gb: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ServerEstimate {
    pub server: String,
    pub region: String,
    pub monthly_usd: f64,
    /// The part of the price that is traffic above what is included.
    pub traffic_usd: f64,
    /// True when the vendor has a fitting size, but none of them is on sale there.
    pub sold_out: bool,
}

/// Where a program can run all month, by the memory it gets (data/app_hosts.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AppHost {
    pub id: String,
    pub name: String,
    /// The hosting service with a page of its own, if there is one.
    pub service_id: Option<String>,
    pub kind: AppHostKind,
    pub plans: Vec<AppPlan>,
    /// From small to big. Empty when the vendor bills what is used.
    pub sizes: Vec<AppSize>,
    pub metered: Option<AppMeter>,
    /// Memory that the system of a server needs, on top of the app. 0 for containers.
    pub system_gb: f64,
    /// What the price does not show; may be empty.
    pub note: String,
    /// The vendor's own pages, the one with the prices first.
    pub sources: Vec<String>,
    pub last_verified: String,
}

/// One month of an app that never sleeps.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AppUse {
    /// Memory that the app needs in each container or server.
    pub memory_gb: f64,
    pub containers: u32,
    /// Processors that each container keeps busy on average. Only a vendor that bills use asks for it.
    pub cpu: f64,
    pub egress_gb: f64,
    pub people: u32,
    pub soc2: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AppEstimate {
    pub plan: String,
    /// Empty when the vendor bills what is used.
    pub size: String,
    pub memory_gb: f64,
    pub cpu: String,
    pub monthly_usd: f64,
    pub formula: String,
}

/// A vendor of temporary machines in which an agent runs code (data/sandboxes.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Sandbox {
    pub id: String,
    pub provider: String,
    pub name: String,
    /// Set for a tool inside a model API: "Claude models".
    pub only_with: Option<String>,
    /// The vendor's price page does not say how big a sandbox can be.
    pub size_unconfirmed: bool,
    /// What the limits on sandboxes at a time count for, when that is not the account: "in each environment".
    pub open_scope: Option<String>,
    pub cpu: SandboxCpu,
    pub memory: SandboxRate,
    pub disk: SandboxDisk,
    /// For each sandbox that is started.
    pub start_usd: f64,
    /// Free usage that a new account gets one time.
    pub once_usd: f64,
    pub plans: Vec<SandboxPlan>,
    /// When a forgotten sandbox closes, as the end of a sentence. Null when the vendor's pages do not say it.
    pub closes: Option<String>,
    pub note: String,
    pub sources: Vec<String>,
    pub last_verified: String,
}

/// One month of sandboxes that all have the same size.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SandboxUse {
    pub sessions: f64,
    pub minutes: f64,
    pub vcpu: f64,
    pub memory_gb: f64,
    /// The part of the time in which all vCPU work, in percent. The program waits for the rest.
    pub cpu_pct: f64,
    /// The part of the memory that is in use on average, in percent.
    pub memory_pct: f64,
    /// The most sandboxes at the same time.
    pub open: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SandboxEstimate {
    pub plan: String,
    pub monthly_usd: f64,
    /// One hour of one sandbox at the plan's rates, without the fee and without what is included.
    pub hour_usd: f64,
    /// The size that is billed. The vendor may have no size as small as asked for.
    pub vcpu: Option<f64>,
    pub memory_gb: f64,
    pub formula: String,
}

/// Tasks that an agent does in a loop: it calls the model, uses a tool, and sends everything so far again.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AgentUse {
    pub tasks: f64,
    /// Calls to the model in one task.
    pub steps: u32,
    /// The prompt of the first call: instructions, tool descriptions and the question.
    pub start_tokens: f64,
    /// What a tool returns after each call.
    pub result_tokens: f64,
    /// What the model writes in each call, thinking included.
    pub output_tokens: f64,
    /// Each call reads the prompt of the one before it from the cache, as far as the vendor's rules allow.
    pub cached: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AgentEstimate {
    pub monthly_usd: f64,
    pub task_usd: f64,
    /// All prompts of one task, and the part of them that comes from the cache.
    pub input_tokens: f64,
    pub cached_tokens: f64,
    /// The prompt of the last call.
    pub longest_prompt: f64,
    /// At least one call is billed at the rates for long prompts.
    pub long_context: bool,
}

/// Who runs a web search.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SearchKind {
    /// Your code calls it and gets the results.
    Api,
    /// The model searches by itself while it answers.
    Tool,
    /// It searches only the websites you name.
    Sites,
}

/// So many dollars for so many searches.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SearchPrice {
    pub usd: f64,
    pub searches: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SearchPlan {
    pub name: String,
    pub base_usd: f64,
    /// How long the searches of one payment last: 1 for a monthly plan, more for a pack of credits.
    pub months: f64,
    pub searches: f64,
    /// The price beyond the searches above. Null when the plan stops, or when you buy it again.
    pub extra: Option<SearchPrice>,
    /// Free credit each month that is used before you pay for searches.
    pub credit_usd: f64,
    /// The most searches in a month of 30 days.
    pub max_searches: Option<f64>,
}

/// A web search that a program or a model can call (data/search_apis.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SearchApi {
    pub id: String,
    pub provider: String,
    pub name: String,
    pub kind: SearchKind,
    /// The results come from Google.
    pub google_results: bool,
    /// What one search gives back. For a tool inside a model API: what else it bills.
    pub returns: String,
    /// What a new account gets one time, in dollars or in searches.
    pub once_usd: f64,
    pub once_searches: f64,
    pub plans: Vec<SearchPlan>,
    pub note: String,
    /// The day the vendor switches it off.
    pub closes: Option<String>,
    pub last_verified: String,
    pub sources: Vec<String>,
}

/// One month of web searches.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SearchUse {
    pub searches: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SearchEstimate {
    pub plan: String,
    pub monthly_usd: f64,
    pub formula: String,
}

/// One month of pictures.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ImageUse {
    pub images: f64,
    /// 1, 2 or 4 for 1K, 2K and 4K.
    pub size_k: u8,
    pub batch: bool,
}

/// One month of audio and what the transcripts must have.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TranscriptionUse {
    pub mode: AudioMode,
    pub hours: f64,
    pub speaker_labels: bool,
    pub timestamps: Timestamps,
    pub translate: bool,
}

/// How GitHub bills Actions in private repositories (data/github_actions.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionsRules {
    pub last_verified: String,
    /// Artifacts beyond the plan. GitHub Packages shares the same amount.
    pub storage_usd_per_gb_month: f64,
    /// Cache beyond the 10 GB of a repository, for owners who raised that limit.
    pub cache_usd_per_gb_month: f64,
    /// How long artifacts are kept unless someone changes it, and the longest a private repository allows.
    pub artifact_days_default: u32,
    pub artifact_days_max: u32,
    pub plans: Vec<ActionsPlan>,
    pub runners: Vec<ActionsRunner>,
    pub sources: ActionsSources,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionsPlan {
    pub id: String,
    pub name: String,
    /// Runner time included each month, in dollars.
    pub included_usd: f64,
    pub storage_mb: u32,
    pub larger_runners: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionsRunner {
    /// GitHub's billing SKU.
    pub id: String,
    pub name: String,
    /// One workflow label that starts it. Larger runners are named by their owner.
    pub label: Option<String>,
    pub usd_per_minute: f64,
    pub larger: bool,
    /// GitHub stops a job after this time.
    pub max_minutes: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionsSources {
    pub rates: String,
    pub billing: String,
    pub runners: String,
    pub limits: String,
    pub budgets: String,
    pub artifacts: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionsJob {
    pub runner: String,
    /// Jobs of this kind in one workflow run.
    pub per_run: u32,
    pub seconds: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionsUse {
    pub runs: u32,
    pub jobs: Vec<ActionsJob>,
    /// Uploaded by one run.
    pub artifact_mb: f64,
    pub kept_days: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ActionsEstimate {
    pub billed_minutes: u64,
    /// Before the included amount.
    pub compute_usd: f64,
    pub compute_extra_usd: f64,
    /// Artifacts stored at any time, once the first ones start to expire.
    pub storage_mb: f64,
    pub storage_extra_usd: f64,
    pub monthly_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TriggeredCliff {
    pub service_id: String,
    pub severity: String,
    pub headline: String,
    pub detail: String,
    pub official_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LayerEstimate {
    pub category: String,
    pub service_id: String,
    pub service_name: String,
    pub selected_tier: String,
    /// False when no tier meets the requirements; the price is then for reference only.
    pub fits: bool,
    pub monthly_usd: f64,
    pub formula: String,
    pub caveat: String,
    pub field_note: String,
    pub last_verified: String,
    pub official_url: String,
    pub cliffs: Vec<TriggeredCliff>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScalingPoint {
    pub mau: u64,
    pub monthly_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SwapPair {
    pub category: String,
    pub from_id: String,
    pub to_id: String,
    pub savings_usd: f64,
    /// The savings of joint swaps depend on each other. The first one carries the whole saving.
    pub joint: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlternativeSummary {
    pub alt_monthly_usd: f64,
    pub monthly_savings_usd: f64,
    pub annual_savings_usd: f64,
    pub swaps: Vec<SwapPair>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExpiryPoint {
    pub month: u32,
    pub billed_usd: f64,
    pub offset_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimulationOutput {
    pub layers: Vec<LayerEstimate>,
    pub total_monthly_usd: f64,
    pub total_annual_usd: f64,
    pub cliffs: Vec<TriggeredCliff>,
    pub scaling_curve: Vec<ScalingPoint>,
    pub cheaper_alternative: AlternativeSummary,
    pub expiry_cliff_24m: Vec<ExpiryPoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditProfile {
    pub company_status: String,
    pub funding_stage: String,
    pub is_student_or_oss: bool,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EvaluatedCredit {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub status: String,
    pub eligibility: String,
    pub reason: String,
    pub headline_value_usd: u64,
    pub realistic_value_usd: u64,
    pub expiry_months: Option<u32>,
    pub official_url: String,
    pub last_verified: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditsReport {
    pub items: Vec<EvaluatedCredit>,
    pub eligible_count: usize,
    pub headline_total_usd: u64,
    pub realistic_total_usd: u64,
}

/// Who can buy a plan.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CodingBuyer {
    Person,
    Team,
    Both,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CodingPlan {
    pub id: String,
    pub name: String,
    pub sold_to: CodingBuyer,
    /// For each person, or for the whole team when `flat` is set.
    pub monthly_usd: f64,
    /// The price of a year paid at once. Null when the plan is only sold by the month or the vendor's pages show no yearly price.
    pub yearly_usd: Option<f64>,
    /// Sold by the year only: `monthly_usd` is a twelfth of it.
    pub yearly_only: bool,
    pub flat: bool,
    pub min_people: u32,
    pub max_people: Option<u32>,
    /// What the plan includes each month, in the vendor's own units.
    pub usage: String,
    /// The same as a number: credits, dollars, or how many times the smallest paid plan. It compares the plans of one tool, never two tools.
    pub amount: Option<f64>,
    /// The model usage that is included, in dollars. Null when the vendor gives no amount of money.
    pub usage_usd: Option<f64>,
    /// Credit for the vendor's API that comes with the plan. It does not pay for the coding tool.
    pub api_credit_usd: f64,
    /// The most that all seats of a team get of that credit together.
    pub api_credit_team_cap_usd: Option<f64>,
    /// Only the seat: the plan includes no model usage, and all of it is billed on top.
    pub usage_extra: bool,
    /// Single sign-on. Null when the vendor's pages we read do not say, or when one person has no use for it.
    pub sso: Option<bool>,
    /// Something else you have to pay for first.
    pub needs: Option<String>,
}

/// A plan from before the tool got its new name. Its old customers can keep it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FormerPlan {
    pub name: String,
    pub monthly_usd: f64,
    /// The plan of today that the vendor compares it with.
    pub now: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FormerName {
    pub name: String,
    pub plans: Vec<FormerPlan>,
}

/// The price of a million units, up to a number of them in a month.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UnitStep {
    pub up_to: Option<f64>,
    pub usd_per_million: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct JobPlan {
    pub name: String,
    pub base_usd: f64,
    /// Units a month that are in the price. A daily limit counts for 30 days.
    pub units: f64,
    /// The price of the units beyond these. Empty when the plan stops there, or when the vendor does not count units.
    pub prices: Vec<UnitStep>,
    /// The work stops when the credit is used up.
    pub stops: bool,
    pub credit_usd: f64,
    /// The plan costs this share of the usage when that is more than `base_usd`.
    pub fee_pct: f64,
    /// Credit that pays only for the plan.
    pub fee_credit_usd: f64,
    /// Jobs a month that are in the price, where a vendor counts them a second time as events or requests.
    pub jobs: f64,
    pub job_usd_per_million: Option<f64>,
    /// Who may use it, when not everybody can.
    pub only_for: Option<String>,
}

/// A queue or a workflow engine for work in the background (data/job_services.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct JobService {
    pub id: String,
    pub provider: String,
    pub name: String,
    /// What the vendor counts, in the singular.
    pub unit: String,
    /// Units of a job in one piece. Null for an engine whose vendor has a queue for that.
    pub units_one: Option<f64>,
    /// Units of a job with saved steps: once for the job, and for each step. Null for a queue.
    pub units_run: Option<f64>,
    pub units_step: Option<f64>,
    /// The second thing the vendor counts, once for each job.
    pub job_unit: Option<String>,
    /// The price of an hour of work on the vendor's machine with half a vCPU and 0.5 GB. Null when your code runs elsewhere.
    pub hour_usd: Option<f64>,
    /// The least time of a job that is billed on that machine. 0 when there is no minimum.
    pub min_seconds: f64,
    /// The vendor says that the price falls with volume, but not from where.
    pub at_most: bool,
    pub plans: Vec<JobPlan>,
    /// How it counts, and what another attempt costs.
    pub counts: String,
    pub retry: String,
    pub runs_on: String,
    /// How much can run at the same time, where the plan sets it.
    pub at_once: Option<String>,
    pub note: String,
    pub sources: Vec<String>,
    pub last_verified: String,
}

/// A service that starts a job on a schedule (data/cron_services.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CronService {
    pub id: String,
    pub provider: String,
    pub name: String,
    pub free: String,
    pub paid: String,
    pub often: String,
    pub runs_on: String,
    pub note: Option<String>,
    pub sources: Vec<String>,
    pub last_verified: String,
}

/// One month of jobs that start in the background.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct JobUse {
    pub jobs: f64,
    /// Parts of a job that are saved one by one. 1 is a job in one piece.
    pub steps: f64,
    /// How long the code of one job works, all steps together.
    pub seconds: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct JobEstimate {
    pub plan: String,
    /// What the vendor counts for the month.
    pub units: f64,
    pub monthly_usd: f64,
    pub formula: String,
}

/// A share of the customer's bill, up to this much of it. The last step has no end.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SupportStep {
    pub up_to_usd: Option<f64>,
    pub pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SupportPlan {
    pub name: String,
    /// The price of a month, and the least that a plan with rates costs.
    pub min_usd: f64,
    /// Empty when the price does not depend on the bill.
    pub rates: Vec<SupportStep>,
    /// Every account has a fee of its own.
    pub per_account: bool,
    /// The vendor names only the lowest price.
    pub at_least: bool,
    /// The first answer to the most urgent question this plan takes.
    pub urgent_minutes: f64,
    /// When that answer comes.
    pub hours: SupportHours,
    /// What the vendor says about the time of an answer.
    pub answer: String,
    pub extra: Option<String>,
    /// The day on which the vendor stopped the plan.
    pub ended: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SupportHours {
    /// At night and on weekends too.
    Always,
    /// The time counts working hours only.
    Working,
    /// The vendor does not say.
    Unstated,
}

/// What the customer pays the vendor for, and takes the percentage of.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SupportBill {
    Cloud,
    Database,
}

/// A vendor that sells support on its own (data/support_plans.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SupportVendor {
    pub id: String,
    pub name: String,
    pub bill: SupportBill,
    /// What customers without a support plan get.
    pub free: String,
    /// What a percentage is taken from.
    pub counts: String,
    pub plans: Vec<SupportPlan>,
    pub note: String,
    pub sources: Vec<String>,
    pub last_verified: String,
}

/// A host whose plans include support (data/support_included.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SupportIncluded {
    pub id: String,
    pub name: String,
    pub service_id: Option<String>,
    /// The cheapest plan on which the vendor answers technical questions.
    pub plan: String,
    pub answer: String,
    /// What the plans below it get.
    pub without: Option<String>,
    pub faster: Option<String>,
    pub sources: Vec<String>,
    pub last_verified: String,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SupportUse {
    /// The month's bill before discounts and credits.
    pub bill_usd: f64,
    /// Accounts that share this bill equally.
    pub accounts: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SupportEstimate {
    pub monthly_usd: f64,
    /// The lowest price of the plan is more than its share of the bill.
    pub minimum: bool,
}

/// A major version of a database, and when a host starts to charge extra for it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OldVersion {
    pub version: String,
    /// The first day that costs extra.
    pub from: String,
    /// The first day at the price of the third year. `None` when the version ends before it, or its price never rises.
    pub third: Option<String>,
    /// The vendor's date for the end of extended support, and the last day that costs extra.
    pub end: String,
}

/// The extra charge in one region, for each vCPU and hour.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OldVersionRegion {
    pub id: String,
    pub name: String,
    pub first_usd: f64,
    pub third_usd: Option<f64>,
    /// The same for each capacity unit of a serverless database.
    pub acu_first_usd: Option<f64>,
    pub acu_third_usd: Option<f64>,
}

/// A small server that pays one price for the whole machine.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OldVersionShared {
    pub name: String,
    pub first_usd: f64,
    pub third_usd: f64,
}

/// What a managed database charges for versions that their makers no longer support (data/old_versions.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OldVersionOffer {
    pub id: String,
    pub service: String,
    pub engine: String,
    pub service_id: Option<String>,
    /// One in the US and one in Europe.
    pub regions: Vec<OldVersionRegion>,
    /// In the US region.
    pub shared: Vec<OldVersionShared>,
    /// The vendor names a price for the third year but no day, so we count two years from the start.
    pub third_counted: bool,
    pub versions: Vec<OldVersion>,
    pub standby: String,
    pub opt_out: String,
    /// What happens when extended support ends.
    pub after: String,
    pub note: Option<String>,
    pub sources: Vec<String>,
    pub last_verified: String,
}

/// A host that names no charge for old versions, and what it does with them (data/old_version_hosts.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OldVersionHost {
    pub id: String,
    pub name: String,
    pub service_id: Option<String>,
    pub policy: String,
    pub dates: String,
    pub sources: Vec<String>,
    pub last_verified: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OldVersionUse {
    /// vCPUs of each server.
    pub vcpus: f64,
    /// Standby servers and read replicas count too.
    pub servers: f64,
    pub from: String,
    /// The day of the upgrade.
    pub until: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct OldVersionEstimate {
    /// A month in the first two years.
    pub first_usd: f64,
    /// A month in the third year.
    pub third_usd: Option<f64>,
    /// All days between the two dates.
    pub total_usd: f64,
}

/// A way to pay for the control plane of a cluster.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KubernetesTier {
    pub name: String,
    pub usd: f64,
    /// Added when the cluster runs a version past its normal support. `None` when this tier cannot stay on one.
    pub old_usd: Option<f64>,
    /// A monthly credit of the vendor that pays for one such cluster.
    pub credit_usd: f64,
    /// Meant for production: copies of the control plane, or a promise of at least 99.9% uptime.
    pub safe: bool,
}

/// A month of the disk that a node gets by default, from this many vCPU on.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KubernetesDisk {
    pub from_vcpus: u32,
    pub usd: f64,
}

/// A server that can be a node.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KubernetesNode {
    pub name: String,
    pub vcpus: u32,
    pub memory_gb: f64,
    pub usd: f64,
    /// It cannot use its whole CPU all day, or shares it with other customers.
    pub shared: bool,
    /// Allowed as one of the system nodes that the host asks for.
    pub system: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KubernetesVersion {
    pub version: String,
    /// The last day of support without an extra charge.
    pub normal_until: String,
    /// When the host stops to support it, or upgrades the cluster itself.
    pub ends: String,
}

/// A managed Kubernetes (data/kubernetes_hosts.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KubernetesHost {
    pub id: String,
    pub name: String,
    pub vendor: String,
    pub service_id: Option<String>,
    /// The region of the prices, when they differ by region.
    pub place: Option<String>,
    /// All prices but the one of the disk are for an hour, not for a month.
    pub hourly: bool,
    pub tiers: Vec<KubernetesTier>,
    /// The least nodes of a cluster that have to be of a type with `system`.
    pub system_nodes: u32,
    pub nodes: Vec<KubernetesNode>,
    /// From small to large nodes. Empty when a disk comes with the node.
    pub disks: Vec<KubernetesDisk>,
    /// The public address of a node. 0 when it comes with the node or none is needed.
    pub address_usd: f64,
    /// A load balancer with its own addresses, without the charge for what passes through it.
    pub balancer_usd: f64,
    /// Newest first. Empty when we could not read them.
    pub versions: Vec<KubernetesVersion>,
    /// The vendor names months, not days, for its versions.
    pub by_month: bool,
    /// The uptime that the vendor promises for the control plane.
    pub promise: String,
    /// What the estimate adds to the nodes.
    pub extras: String,
    /// What happens to an old version.
    pub old: String,
    pub note: String,
    pub sources: Vec<String>,
    pub last_verified: String,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KubernetesUse {
    pub nodes: u32,
    pub memory_gb: f64,
    pub vcpus: u32,
    /// Only nodes that have their whole CPU all day.
    pub dedicated: bool,
    /// A control plane for production.
    pub safe: bool,
    /// The cluster runs a version past its normal support.
    pub old: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct KubernetesEstimate {
    /// The sum of the four parts.
    pub monthly_usd: f64,
    pub tier: String,
    pub cluster_usd: f64,
    pub nodes_usd: f64,
    /// Disks and addresses of the nodes.
    pub extras_usd: f64,
    pub balancer_usd: f64,
    /// The nodes that are paid for. More than asked when the host wants more system nodes.
    pub nodes: u32,
    /// `None` when every node is a system node.
    pub node: Option<String>,
    /// The type of the system nodes, when the host asks for them.
    pub system_node: Option<String>,
}

/// A size of a managed Redis or Valkey, or a range of sizes with one price per GB.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RedisPlan {
    pub name: String,
    /// The memory in the name of the plan. With a price per GB, the smallest size of the range.
    pub memory_gb: f64,
    /// The data that fits. With a price per GB, the largest size of the range.
    pub data_gb: f64,
    pub usd: f64,
    /// Together with a copy that takes over. `None` when this size has no such copy.
    pub pair_usd: Option<f64>,
    pub pair_data_gb: Option<f64>,
    /// The price is for each whole GB.
    pub per_gb: bool,
    /// The most traffic a month.
    pub transfer_gb: Option<f64>,
    /// The most commands a month, in millions.
    pub commands_m: Option<f64>,
}

/// A Redis that is billed by use.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RedisUsage {
    pub usd_per_gb: f64,
    /// Together with a copy that takes over. The same price when one is always included.
    pub pair_usd_per_gb: Option<f64>,
    /// The least that is counted as stored.
    pub min_gb: f64,
    pub max_gb: Option<f64>,
    pub usd_per_million: f64,
    /// A command counts once for each KB it moves, and at least once.
    pub by_size: bool,
    pub free_transfer_gb: f64,
    pub usd_per_transfer_gb: f64,
    /// The least that is billed a month.
    pub min_usd: f64,
    /// A part of the bill that the estimate does not count.
    pub left_out: Option<String>,
}

/// A managed Redis or Valkey (data/redis_hosts.json). It has plans or a price for use.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RedisHost {
    pub id: String,
    pub name: String,
    /// What tells two offers of one vendor apart.
    pub variant: String,
    pub service_id: Option<String>,
    pub engine: String,
    /// The region of the prices, when they differ by region.
    pub place: Option<String>,
    /// Prices for memory are for an hour, not for a month.
    pub hourly: bool,
    pub plans: Vec<RedisPlan>,
    pub usage: Option<RedisUsage>,
    /// How much of the memory is left for data.
    pub room: String,
    pub standby: String,
    /// Whether the data is also saved to disk.
    pub disk: String,
    /// What happens when the memory is full.
    pub full: String,
    pub note: Option<String>,
    pub sources: Vec<String>,
    pub last_verified: String,
}

/// A node of Amazon ElastiCache, with prices for an hour.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RedisNode {
    pub name: String,
    pub memory_gb: f64,
    pub redis_usd: f64,
    /// The extra charge in the first two years of extended support, and in the third.
    pub first_usd: f64,
    pub third_usd: f64,
    pub valkey_usd: f64,
}

/// What Amazon ElastiCache charges for Redis OSS versions past their end of life (data/redis_extended_support.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RedisExtendedSupport {
    pub place: String,
    /// The extra charge in percent of the normal price.
    pub first_pct: f64,
    pub third_pct: f64,
    pub versions: Vec<OldVersion>,
    pub nodes: Vec<RedisNode>,
    pub sources: Vec<String>,
    pub last_verified: String,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RedisUse {
    pub data_gb: f64,
    /// Commands a month, in millions.
    pub commands_m: f64,
    /// What an average command moves.
    pub command_kb: f64,
    /// A second copy that takes over when the first one fails.
    pub standby: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RedisEstimate {
    pub monthly_usd: f64,
    /// `None` when the use is billed and not a size.
    pub plan: Option<String>,
    /// The size that is paid for.
    pub size_gb: Option<f64>,
    /// The data that fits into it.
    pub holds_gb: Option<f64>,
}

/// An AI coding tool with the plans it is sold in (data/coding_plans.json).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CodingTool {
    pub id: String,
    pub name: String,
    pub vendor: String,
    pub former: Option<FormerName>,
    /// Whose models it runs.
    pub models: String,
    /// What the vendor adds to the price of the model's maker, in percent.
    pub model_fee_pct: f64,
    /// What happens when the included usage is used up.
    pub after: String,
    pub note: Option<String>,
    pub plans: Vec<CodingPlan>,
    pub sources: Vec<String>,
    pub last_verified: String,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CodingUse {
    pub people: u32,
    /// The most that each person may cost in a month.
    pub budget_usd: f64,
    /// Pay for a year at once where that is possible.
    pub yearly: bool,
    pub sso: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct CodingEstimate {
    /// The id of the plan.
    pub plan: String,
    pub seats: u32,
    /// For all of them, before tax.
    pub monthly_usd: f64,
    pub per_person_usd: f64,
    /// Paid for a year at once.
    pub yearly: bool,
    /// False when even the cheapest plan costs more than the budget.
    pub fits: bool,
}
