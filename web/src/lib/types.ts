export interface Tier {
  id: string;
  name: string;
  base_usd: number;
  per_seat_usd: number;
  included_seats: number;
  commercial_allowed: boolean;
  soc2_included: boolean;
  max_mau: number;
  max_db_gb: number;
  included_egress_gb: number;
  overage_egress_per_gb_usd: number;
  max_emails_per_month: number;
  max_emails_per_day: number;
  included_emails_per_month: number;
  overage_email_per_1k_usd: number;
  /** Extra emails are billed in blocks of this many. 0 when each one counts. */
  overage_email_step: number;
  mau_overage_after: number;
  mau_overage_usd: number;
  /** Processor time that a request takes, when the vendor bills it apart from the request. 0 otherwise. */
  cpu_ms_per_request: number;
  /** Milliseconds a month that the plan includes. */
  included_cpu_ms: number;
  cpu_usd_per_1m_ms: number;
  db_overage_per_gb_usd: number;
  /** Dollars of traffic and compute the plan fee pays for. Both draw on the same credit. */
  usage_credit_usd: number;
  /** Services stop when the credit runs out, so usage above it does not fit this plan. */
  usage_credit_is_cap: boolean;
  /** Usage above the credit is bought in packs of this price. 0 when it is billed as used. */
  usage_pack_usd: number;
  /** The vendor says not to run production apps on this plan, so commercial projects skip it. */
  testing_only: boolean;
  /** Memory of the always-on database server the base price pays for. 0 when the plan has none. */
  db_memory_gb: number;
  /** Bigger database servers on the same plan, smallest first, with the monthly charge on top of the base price. */
  db_sizes: { memory_gb: number; extra_usd: number }[];
  /**
   * Storage above the included part is sold in steps of this many GB. 0 when it is billed by the GB.
   * Without an included part, 1 GB is on sale too.
   */
  db_step_gb: number;
  /** The most storage a database on this plan can have. 0 when nothing here comes near the limit. */
  db_cap_gb: number;
  /** The part of the base price that is the vendor's workspace fee, paid once per workspace. */
  workspace_fee_usd: number;
  /** Users can confirm their sign-in with an authenticator app. Set on auth services only. */
  mfa_included: boolean;
  caveat: string;
}

export interface CliffDef {
  id: string;
  severity: string;
  trigger: string;
  headline: string;
  detail: string;
}

export interface Service {
  id: string;
  name: string;
  category: string;
  official_url: string;
  rss_url: string | null;
  last_verified: string;
  cheaper_alternative_id: string | null;
  static_only: boolean;
  /** Sold only inside this other service's plans, so it needs one of them. */
  bundled_with_id: string | null;
  /** Lives in the same workspace as this host: one workspace fee, and no traffic charge between the two. */
  shares_workspace_with_id: string | null;
  /** The vendor bills requests, not users. User numbers in the tiers assume `REQUESTS_PER_USER` each. */
  bills_requests: boolean;
  /** Databases on the same engine can replace each other without rewriting queries. */
  database_engine: string | null;
  /** What letting business customers sign in through their own identity provider costs. */
  sso: SsoPricing | null;
  /** A free version that ends after a while, for services without a lasting free plan. */
  free_trial: string | null;
  field_note: string;
  tiers: Tier[];
  cliffs: CliffDef[];
}

export interface ScheduledPrice {
  effective_date: string;
  input_per_1m_usd: number;
  output_per_1m_usd: number;
  cached_input_per_1m_usd: number;
}

/** The end of a model in its vendor's own API. Cloud platforms that resell it can have other dates. */
export interface Shutdown {
  date: string;
  /** The vendor gives the earliest possible date, not a fixed one. */
  earliest: boolean;
  /** The model names that stop working. */
  api_names: string[];
  source_url: string;
  /** What the recommended model does differently that changes the bill. */
  switching_note: string;
}

/** What a vendor has announced (data/coming_changes.json). Closing models are not in it. */
export interface ComingChange {
  id: string;
  vendor: string;
  title: string;
  /** The first day of the new terms, or the last day of an offer; null when the vendor names no day. */
  date: string | null;
  /** Stands in for the day when there is none, such as "Early 2027". */
  when: string;
  /** The last day it can still arrive, when the vendor names a stretch that starts on `date`. */
  until: string | null;
  /** "billing" was free until then, "surcharge" comes on top of the old bill. */
  kind: 'price' | 'billing' | 'surcharge' | 'offer' | 'closes' | 'terms';
  prices: { unit: string; before_usd: number; after_usd: number }[];
  change: string;
  who: string;
  action: string;
  /** Our page with the numbers behind it, or empty. */
  path: string;
  /** The services whose pages show it. */
  service_ids: string[];
  /** Our totals use the new prices already. */
  in_totals: boolean;
  sources: string[];
  last_verified: string;
}

/** A closing model whose price we do not track, such as speech and image models. */
export interface ClosingModel {
  id: string;
  provider: string;
  /** What it is for, such as "Text to speech". */
  kind: string;
  api_names: string[];
  date: string;
  earliest: boolean;
  /** What the vendor recommends instead; empty when it names nothing. */
  replacement: string;
  note: string;
  source_url: string;
  last_verified: string;
}

export interface LlmModel {
  id: string;
  provider: string;
  name: string;
  input_per_1m_usd: number;
  output_per_1m_usd: number;
  cached_input_per_1m_usd: number;
  /** The most tokens of one request, prompt and reply together; null when the vendor limits the two apart. */
  context_window_tokens: number | null;
  /** The longest prompt, where the vendor states one of its own. */
  max_input_tokens: number | null;
  /** The vendor's page for the model, which states these limits. */
  context_source_url: string;
  /** What the vendor's prompt cache can reuse when a conversation goes on; null when it is not published. */
  cache_rules: {
    /** Prompts below this are not cached; 0 when the vendor names no minimum. */
    min_tokens: number;
    /** The end of every prompt, which is billed as normal input each time. A call that adds less pays for the end of the old prompt again. */
    tail_tokens: number;
    /** The model's own reply is in the cache too, not only the prompt before it. */
    keeps_replies: boolean;
    source_url: string;
  } | null;
  long_context_threshold_tokens: number | null;
  long_context_input_per_1m_usd: number | null;
  long_context_output_per_1m_usd: number | null;
  /** Cached-input rate above the threshold; falls back to the standard cached rate. */
  long_context_cached_input_per_1m_usd: number | null;
  /** Total rate for input written to the cache at the default lifetime; null when the vendor publishes none. */
  cache_write_per_1m_usd: number | null;
  long_context_cache_write_per_1m_usd: number | null;
  /** Default cache lifetime that the write rate pays for. */
  cache_write_ttl_minutes: number | null;
  /** A cache-write charge the vendor has announced. Shown with its date; it never enters a total. */
  scheduled_cache_write: { effective_date: string; cache_write_per_1m_usd: number; cache_write_ttl_minutes: number } | null;
  /** Percent off every token rate through the vendor's batch API; null when it publishes no batch price. */
  batch_discount_pct: number | null;
  /** The batch API bills no cache writes, whatever the standard API charges for them. */
  batch_cache_writes_free: boolean;
  /** The batch API lists no cached rate, so cached input costs as much there as other input. */
  batch_no_cache_discount: boolean;
  /** The hours these rates apply to, for vendors that charge half at all other times. */
  peak_hours: string | null;
  /** Vendor-announced price change that takes over on its effective date. */
  scheduled_price: ScheduledPrice | null;
  /** Older models only: the current model of the same vendor to weigh it against. */
  successor_id: string | null;
  /** Whether the vendor itself recommends that model in place of this one. */
  successor_recommended: boolean;
  /** How many percent more tokens that model counts for the same text, where the vendor says so. */
  successor_extra_tokens_pct: number | null;
  /** Older models only: when the vendor stops serving it. */
  shutdown: Shutdown | null;
  official_url: string;
  last_verified: string;
  cheaper_alternative_id: string | null;
  field_note: string;
}

export interface CreditProgram {
  id: string;
  name: string;
  provider: string;
  category: string;
  status: string;
  headline_value_usd: number;
  realistic_solo_value_usd: number;
  realistic_funded_value_usd: number;
  expiry_months: number | null;
  company_requirement: string;
  funding_requirement: string;
  student_or_oss_only: boolean;
  /** null when the vendor does not state the rule either way. */
  requires_custom_domain_email: boolean | null;
  requires_live_website: boolean | null;
  covers_service_ids: string[];
  exclusions: string[];
  common_rejection_reasons: string[];
  official_url: string;
  last_verified: string;
  field_note: string;
}

/** Prices for SAML or OIDC sign-in by business customers. One customer is one connection. */
export interface SsoPricing {
  source_url: string;
  note: string;
  plans: SsoPlan[];
}

export interface SsoPlan {
  name: string;
  base_usd: number;
  /** 0 when the vendor sets no limit. */
  max_users: number;
  /** 0 when the vendor sets no limit. */
  max_connections: number;
  included_connections: number;
  /** Monthly price of each connection after the included ones, by its position. */
  connection_steps: { up_to: number; usd: number }[];
  included_users: number;
  user_usd: number;
}

export interface SsoEstimate {
  plan: string;
  monthly_usd: number;
  formula: string;
}

export interface StackInput {
  hosting_id: string;
  database_id: string;
  auth_id: string;
  email_id: string;
  llm_model_id: string;
  mau: number;
  seats: number;
  db_gb: number;
  /** Memory the database server needs around the clock, in GB. 0 takes the smallest plan that fits. */
  db_memory_gb: number;
  /** Requests to server code per user a month. Only hosts that bill requests use it. */
  requests_per_user: number;
  egress_gb: number;
  emails_per_month: number;
  ai_requests_per_day: number;
  avg_input_tokens: number;
  avg_output_tokens: number;
  cache_hit_pct: number;
  commercial: boolean;
  need_soc2: boolean;
}

export interface Preset extends StackInput {
  id: string;
  name: string;
  summary: string;
}

export interface ChangelogEntry {
  date: string;
  scope: string;
  author: string;
  note: string;
}

/** A change to a published record that altered what a visitor reads. */
export interface RecordUpdate {
  /** The day the new value went live. */
  date: string;
  record_id: string;
  /** `correction`: we had published something wrong. `vendor_change`: the vendor changed its price or rules. */
  kind: 'correction' | 'vendor_change';
  before: string;
  after: string;
}

/** Object storage, priced for one region and the standard storage class. `note` names both. */
export interface PaymentPlan {
  name: string;
  monthly_usd: number;
  /** Percent of what the customer pays. */
  pct: number;
  fixed_usd: number;
}

/** A service that takes card payments for digital products, at its US prices. */
export interface PaymentService {
  id: string;
  name: string;
  official_url: string;
  last_verified: string;
  /** The vendor is the seller on paper, so it files the sales tax. */
  merchant_of_record: boolean;
  /** Last day it processes payments. */
  closes_on: string | null;
  plans: PaymentPlan[];
  /** Added for cards issued outside the US. */
  international_pct: number;
  /** Added for subscription payments. */
  subscription_pct: number;
  /** One payout to a US bank account. */
  payout: { fixed_usd: number; pct: number; min_usd: number; small_below_usd: number; small_usd: number; min_balance_usd: number; note: string };
  /** An offer for stores that leave Lemon Squeezy. `pct_off` is 0 when it is not a lower rate. */
  moving_offer: { pct_off: number; until: string | null; detail: string } | null;
  /** What one dispute costs. */
  dispute: string;
  features: {
    license_keys: string;
    files: string;
    paypal: string;
    affiliates: string;
    /** Whether subscribers from Lemon Squeezy keep paying with their saved card. Empty for Lemon Squeezy. */
    saved_cards: string;
  } | null;
  /** What can move over from a Lemon Squeezy store. */
  moves: string | null;
  note: string;
  sources: string[];
}

/** One month of sales. Every value is a number, so it fits in the page address. */
export interface PaymentUse {
  sales: number;
  /** What the customer pays. */
  price_usd: number;
  /** Share of sales paid with a card from outside the US. */
  international_pct: number;
  subscription_pct: number;
  /** 1 for a store that leaves Lemon Squeezy. */
  moving: number;
}

export interface PaymentEstimate {
  plan: string;
  fees_usd: number;
  payout_usd: number;
  monthly_usd: number;
  formula: string;
}

export type SpendControl = 'stops' | 'prepaid' | 'free' | 'partly' | 'traffic' | 'alerts' | 'none';

/** What a plan of a tracked service charges and allows for several small projects. */
export interface ProjectPlan {
  tier_id: string;
  /** pooled: all share the plan. each: every project pays, less `fee_usd` once. hourly: per awake hour. server: shared machines. */
  billing: 'pooled' | 'each' | 'hourly' | 'server';
  fee_usd: number;
  /** Hourly plans: usage the fee pays for. */
  credit_usd: number;
  credit_is_cap: boolean;
  hour_usd: number;
  storage_per_gb_usd: number;
  egress_per_gb_usd: number;
  /** 0 when the vendor names no limit. On a server, how many we count as fitting. */
  max_projects: number;
  max_total_db_gb: number;
  hours_each: number;
  hours_total: number;
  always_sleeps: boolean;
  egress_shared: boolean;
  /** Some projects can stay on this plan while the others are on a paid one. */
  beside_paid: boolean;
  note: string;
}

/** How a tracked service charges for more than one project (data/project_rules.json). */
export interface ProjectRule {
  service_id: string;
  last_verified: string;
  summary: string;
  watch_out: string;
  plans: ProjectPlan[];
  sources: string[];
}

/** Price of each unit by its position, counted from the first one. `up_to` is 0 on a last step without an end. */
export interface PriceStep {
  up_to: number;
  usd: number;
}

/** What a plan charges for logs and errors. An empty list means it does not bill them. */
export interface LogPlan {
  name: string;
  /** Tools only. A host's own plan fee is not a cost of its logs. */
  base_usd: number;
  /** Each GB received, with the included ones as a first step at $0. */
  gb_steps: PriceStep[];
  /** Days the logs are kept, where keeping them is billed. */
  kept_days: number;
  /** Each GB kept for a month of 30 days. */
  gb_month_steps: PriceStep[];
  usd_per_1m_events: number;
  error_steps: PriceStep[];
  /** The plan takes no more than its last steps. */
  stops_at_included: boolean;
}

/** Whether a vendor charges for logs (data/log_costs.json). */
export interface LogRule {
  id: string;
  name: string;
  service_id: string | null;
  /** A host or database that logs what it runs, or a tool you send logs to. */
  kind: 'platform' | 'tool';
  last_verified: string;
  plans: LogPlan[];
  /** Why the price is not billed yet, where it is not. */
  not_yet: string | null;
  /** How long the logs can be read, in words, where the vendor's pages we read say so. */
  kept: string | null;
  summary: string;
  pay_less: string;
  sources: string[];
}

/** One month of an app. */
export interface LogUse {
  requests: number;
  kb_per_request: number;
  /** Events of one request, as Vercel counts them. */
  events_per_request: number;
  errors: number;
}

export interface LogEstimate {
  plan: string;
  monthly_usd: number;
  formula: string;
}

/** Token rates per 1M, as an API vendor or GitHub lists them. */
export type TokenRates = Pick<
  LlmModel,
  | 'input_per_1m_usd' | 'cached_input_per_1m_usd' | 'cache_write_per_1m_usd' | 'output_per_1m_usd' | 'long_context_threshold_tokens'
  | 'long_context_input_per_1m_usd' | 'long_context_cached_input_per_1m_usd' | 'long_context_cache_write_per_1m_usd' | 'long_context_output_per_1m_usd'
>;

/** The token rates GitHub turns into credits. They can differ from the vendor's own API prices. */
export interface CopilotModel extends TokenRates {
  id: string;
  vendor: string;
  name: string;
  /** The same model in our own lists, where we track it. */
  model_id: string | null;
  /** Ids of the plans that offer it. */
  plans: string[];
  note: string;
}

export interface CopilotPlan {
  id: string;
  name: string;
  /** Bought by one person for themselves, or by an organization for each seat. */
  sold_to: 'person' | 'seat';
  price_usd: number;
  /** All credits of a month, with the flex part that GitHub can change. */
  credits: number;
  flex_credits: number;
  note: string;
}

/** GitHub Copilot's billing in AI credits (data/copilot.json). */
export interface CopilotRules {
  last_verified: string;
  credit_usd: number;
  /** Off the model rates on paid plans when Copilot picks the model itself. Not in our totals. */
  auto_discount_pct: number;
  plans: CopilotPlan[];
  /** What one code review costs on average, by GitHub's own estimate. */
  reviews: { id: 'lite' | 'balanced' | 'max'; name: string; average_usd: number; low_usd: number; high_usd: number }[];
  models: CopilotModel[];
  sources: Record<'models' | 'plans' | 'individuals' | 'organizations' | 'reviews' | 'review_default', string>;
}

/** One person's month. A task is a series of model calls that each send the whole context again. */
export interface CopilotUse {
  tasks: number;
  calls: number;
  input_tokens: number;
  cached_pct: number;
  output_tokens: number;
  lite: number;
  balanced: number;
  max: number;
}

export interface CopilotEstimate {
  credits_used: number;
  /** Used beyond what the plan includes. */
  credits_extra: number;
  monthly_usd: number;
}

export interface ActionsPlan {
  id: string;
  name: string;
  /** Runner time included each month, in dollars. */
  included_usd: number;
  storage_mb: number;
  larger_runners: boolean;
}

export interface ActionsRunner {
  /** GitHub's billing SKU. */
  id: string;
  name: string;
  /** One workflow label that starts it. Larger runners are named by their owner. */
  label: string | null;
  usd_per_minute: number;
  larger: boolean;
  /** GitHub stops a job after this time. */
  max_minutes: number;
}

export type AudioMode = 'recorded' | 'live';
/** How exactly a transcript says when something was spoken. Each one includes the one before it. */
export type Timestamps = 'none' | 'segment' | 'word';

/** What a speech-to-text model charges for a minute of audio (data/transcription.json). */
export interface TranscriptionModel {
  id: string;
  provider: string;
  name: string;
  mode: AudioMode;
  /** Dollars for each minute of audio in a month, with the free ones as a first step at $0. */
  minute_steps: PriceStep[];
  /** The vendor bills tokens and gives the price of a minute as an estimate. */
  estimated: boolean;
  /** Monthly plan that is needed once the free minutes are used up. */
  plan_usd: number;
  /** 0 when they are part of the price, null when the model has none. */
  speaker_labels_usd_per_minute: number | null;
  /** Null when the vendor's pages we read do not say. */
  timestamps: Timestamps | null;
  /** Speech in another language into English text: 0 when the price stays the same, null when the model cannot. */
  translation_usd_per_minute: number | null;
  /** The times in a translated text. Null when the model does not translate or the vendor's pages do not say. */
  translation_timestamps: Timestamps | null;
  /** The day the vendor shuts it down. */
  closes: string | null;
  note: string;
  /** What costs nothing, as the end of a sentence. Only daily amounts of free minutes are in `minute_steps`. */
  free: string | null;
  source_url: string;
  last_verified: string;
}

/** What a text-to-speech model charges for reading text aloud (data/text_to_speech.json). */
export interface SpeechModel {
  id: string;
  provider: string;
  name: string;
  /** Dollars for a million characters. `up_to` is in characters, with the free ones of a month as a first step at $0. */
  million_character_steps: PriceStep[];
  /** Dollars for each minute of audio, for models that bill it in tokens. 0 for the others. */
  usd_per_audio_minute: number;
  /** Monthly plan that is needed once the free characters are used up. */
  plan_usd: number;
  /** Answers the request of OpenAI's /v1/audio/speech, so only the address, key, model and voice change. */
  openai_request: boolean;
  /** Null when the vendor's pages we read do not say. */
  english_only: boolean | null;
  /** The vendor calls it a preview, so it can change or stop at short notice. */
  preview: boolean;
  /** The day the vendor shuts it down. */
  closes: string | null;
  note: string;
  /** What costs nothing, as the end of a sentence. Only monthly amounts without an end are in `million_character_steps`. */
  free: string | null;
  source_url: string;
  last_verified: string;
}

/** One month of text and what the model must do. */
export interface SpeechUse {
  characters: number;
  /** How fast the voice speaks. It decides how much audio the text makes. */
  characters_per_minute: number;
  openai_request: boolean;
  other_language: boolean;
}

/** What an image model charges for one picture at one quality setting (data/image_generation.json). */
export interface ImageModel {
  id: string;
  provider: string;
  name: string;
  /** The quality setting this price is for. Null when the model has none. */
  quality: string | null;
  api_names: string[];
  /** Dollars for a picture of 1024 x 1024, of 2048 x 2048 and of 4K. Null when the model does not make that size. */
  usd_1k: number | null;
  usd_2k: number | null;
  usd_4k: number | null;
  /** Taken off when the pictures may take up to a day. Null when there is no such price. */
  batch_discount_pct: number | null;
  /** What each day is free, in dollars at the prices above. Only whole pictures count. */
  free_usd_per_day: number;
  /** Monthly plan that is needed once the free pictures are used up. */
  plan_usd: number;
  /** The day the vendor shuts it down. */
  closes: string | null;
  note: string;
  free: string | null;
  source_url: string;
  last_verified: string;
}

/** A model that several companies run on their own servers (data/open_models.json). */
export interface OpenModel {
  id: string;
  /** The page that lists it: "kimi" is /open-model-pricing/kimi/. */
  family: string;
  maker: string;
  name: string;
}

/** What one company charges for one of these models. */
export interface HostedPrice {
  model: string;
  /** "Peak hours" where the price depends on the time of day. */
  when: string | null;
  input_per_1m_usd: number;
  /** Null when repeated input costs the same as new input, or when the host does not say what it costs. */
  cached_input_per_1m_usd: number | null;
  /** Repeated input can cost less than we count: the host does not state its price, or its pages disagree. `note` says which. */
  cached_at_most: boolean;
  output_per_1m_usd: number;
  /** The longest prompt with its answer. Null when the price page does not say. */
  max_tokens: number | null;
  /** The longest answer. Null when we have not read one. */
  max_output_tokens: number | null;
  /** Other rates for the whole request once its input is longer than this. */
  long: { above_tokens: number; input_per_1m_usd: number; cached_input_per_1m_usd: number | null; output_per_1m_usd: number } | null;
  /** How far the weights are compressed, "4-bit" for example. Null when the host does not say. */
  weights: string | null;
  note: string | null;
}

/** A company that runs open models, with its whole price list (data/model_hosts.json). */
export interface ModelHost {
  id: string;
  name: string;
  /** The maker of the models, when this is the maker's own API. */
  makes: string | null;
  prices: HostedPrice[];
  /** What is cheaper for requests that can wait. */
  waiting: string | null;
  caching: string | null;
  region: string | null;
  /** What a new or small account gets for nothing. */
  free: string | null;
  /** The models in `prices` that the free amount covers without a paid plan. */
  free_models: string[];
  /** What the host says about its weights where it does not say it for each model. */
  weights: string | null;
  note: string | null;
  /** The first one has the prices. */
  sources: string[];
  last_verified: string;
}

export interface HostedUse {
  requests_per_day: number;
  input_tokens: number;
  output_tokens: number;
  /** Share of the input that repeats an earlier prompt. */
  cache_pct: number;
}

/** What a model charges for turning text into a vector that can be searched (data/embeddings.json). */
export interface EmbeddingModel {
  id: string;
  provider: string;
  name: string;
  api_name: string;
  usd_per_1m_tokens: number;
  /** Taken off when the vectors may take up to a day. Null when there is no such price. */
  batch_discount_pct: number | null;
  /** How many numbers a vector has when you ask for nothing else. */
  dimensions: number;
  /** The API can return vectors with fewer numbers. */
  shorter_vectors: boolean;
  /** The longest text for one vector. Null when the vendor's own pages disagree. */
  max_input_tokens: number | null;
  /** What each day is free, in dollars at the price above. */
  free_usd_per_day: number;
  /** Tokens that each account gets for nothing one time. They do not count for the batch price. */
  free_tokens_once: number;
  /** Monthly plan that is needed once the free tokens are used up. */
  plan_usd: number;
  /** The day the vendor shuts it down. */
  closes: string | null;
  note: string;
  free: string | null;
  source_url: string;
  last_verified: string;
}

/** Text that is turned into vectors: all of it once, on one day, and then some every month. */
export interface EmbeddingUse {
  tokens_once: number;
  tokens_per_month: number;
  /** The first load may take up to a day. New texts and searches do not wait. */
  batch: boolean;
}

export interface EmbeddingEstimate {
  once_usd: number;
  monthly_usd: number;
}

/** What a vector database bills. The Rust schema says what each unit counts. */
export type VectorUnit = 'stored_gb' | 'text_gb' | 'stored_numbers' | 'searched_numbers' | 'scanned_gb' | 'searches' | 'requests' | 'written_gb' | 'returned_gb';

export interface VectorMeter {
  unit: VectorUnit;
  steps: PriceStep[];
  /** The plan takes no more than this in a month. */
  limit: number | null;
}

/** A database server and the vectors that the vendor's own benchmark keeps in it. */
export interface VectorServer {
  name: string;
  memory_gb: number;
  /** On top of the plan. */
  extra_usd: number;
  holds: { dimensions: number; vectors: number }[];
}

export interface VectorPlan {
  name: string;
  base_usd: number;
  /** The least a month costs. Usage counts towards it. */
  minimum_usd: number;
  max_dimensions: number | null;
  /** The most vectors in one index. */
  max_vectors: number | null;
  meters: VectorMeter[];
  servers: VectorServer[];
}

/** What a vector database charges for keeping and searching vectors (data/vector_stores.json). */
export interface VectorStore {
  id: string;
  provider: string;
  name: string;
  /** The vendor counts 1,024 bytes as a kilobyte. */
  binary_gb: boolean;
  /** Collections too big for every plan have a price on request. */
  bigger_on_request: boolean;
  /** How much of the index counts for one search. */
  scan: { minimum_gb: number; steps_in_vectors: boolean; without_text: boolean; steps: { up_to: number; share: number }[] };
  plans: VectorPlan[];
  note: string;
  sources: string[];
  last_verified: string;
}

/** A collection of vectors in one index and a month of work on it. */
export interface VectorUse {
  vectors: number;
  dimensions: number;
  /** Text and other fields stored next to each vector. */
  text_bytes: number;
  searches: number;
  new_vectors: number;
}

export interface VectorEstimate {
  plan: string;
  monthly_usd: number;
  formula: string;
}

/** What an hour of one vCPU or one GB of memory costs in a sandbox. */
export interface SandboxRate {
  usd_per_hour: number;
  /** The part of the size that is billed even when nothing uses it: 1 when the vendor bills the size, 0 when it bills the use. */
  kept_share: number;
  /** The least that is billed, in vCPU or GB. */
  kept_min: number;
}

export interface SandboxSize {
  /** Null when the vendor does not say it. */
  vcpu: number | null;
  memory_gb: number;
  /** One price for everything, however hard the sandbox works. */
  usd_per_hour: number | null;
  /** When a vCPU-hour costs something else in this size. */
  cpu_usd_per_hour: number | null;
}

export interface SandboxPlan {
  name: string;
  base_usd: number;
  /** Usage that the plan includes each month, in dollars. */
  credit_usd: number;
  /** The plan ends when the included usage is gone, and the whole month is on another plan. */
  hard_stop: boolean;
  max_vcpu: number | null;
  max_memory_gb: number | null;
  /** The longest run without a pause. */
  max_minutes: number | null;
  /** Sandboxes at the same time. */
  max_open: number | null;
  /** vCPU and memory of all sandboxes that are open at the same time. */
  pool_vcpu: number | null;
  pool_memory_gb: number | null;
  /** Shorter runs are billed as this many minutes. */
  min_minutes: number;
  /** From small to big. Empty when every size up to the maximum can be had. */
  sizes: SandboxSize[];
  /** `hours` are those of a sandbox with one price for everything. */
  included: { cpu_hours: number; memory_gb_hours: number; disk_gb_hours: number; hours: number; starts: number };
}

/** A plan of a host. The containers or servers come on top of its fee. */
export interface AppPlan {
  name: string;
  fee_usd: number;
  /** Usage that the fee pays for. */
  credit_usd: number;
  /** The plan ends when the credit is gone, and the whole month is on another plan. */
  hard_stop: boolean;
  max_people: number | null;
  soc2: boolean;
  /** Traffic to the internet that the plan includes, on top of what each container brings. */
  included_gb: number;
  /** Null when the vendor names no price for more. */
  egress_usd_per_gb: number | null;
  /** Set when more traffic costs less for each GB. It then counts in place of `egress_usd_per_gb`, the price most pay. */
  egress_steps?: StorageStep[];
  /** The most memory of one container. */
  max_memory_gb: number | null;
  max_containers: number | null;
}

export interface AppSize {
  name: string;
  memory_gb: number;
  /** In the words of the vendor: "2 shared CPUs". */
  cpu: string;
  usd: number;
  included_gb: number;
  max_containers: number | null;
  /** Several containers of this size have to be different programs, such as web and worker. */
  single_copy: boolean;
}

/** Every server that a vendor lists, with its price in each region (data/server_lists.json). */
export interface ServerList {
  id: string;
  /** The vendor's short name. */
  vendor: string;
  /** The hosting service with a page of its own, if there is one. */
  service_id: string | null;
  name: string;
  regions: ListRegion[];
  /** The region whose prices the plans of the service use. Null without a service. */
  plan_region: string | null;
  /** How the vendor counts traffic. */
  traffic_unit: 'TB' | 'GB' | 'GiB';
  /** Traffic that every account gets on top of what its servers include. */
  free_traffic: number;
  /** Whether incoming traffic uses up the included traffic too. Only outgoing traffic is ever billed. */
  inbound_counts: boolean;
  /** Monthly price of an IPv4 address, 0 if every server comes with one. The prices of the servers include one. */
  ipv4_usd: number;
  /** Whether the list has every size that the vendor sells. */
  complete: boolean;
  /** What automatic backups add, in percent of the server's price. Empty when they are billed in another way. */
  backups: { name: string; pct: number }[];
  /** Rules of the bill, each short enough for a cell of a table. */
  rules: { /** What a server costs while it is switched off. */ stopped: string; billed: string; backup: string };
  servers: ListedServer[];
  /** Hourly price of each part of a server that the customer puts together. */
  hourly: { name: string; shared_vcpu_usd: number; dedicated_vcpu_usd: number; memory_gb_usd: number; disk_gb_usd: number } | null;
  note: string;
  sources: string[];
  last_verified: string;
}

export type ServerArea = 'usa' | 'europe' | 'asia' | 'other';

export interface ListRegion {
  id: string;
  name: string;
  cities: string;
  /** The parts of the world it lies in. Asia includes Australia. */
  areas: ServerArea[];
  /** Price of one TB, GB or GiB above the traffic that the server includes. Null when it cannot be bought. */
  extra_traffic_usd: number | null;
}

/** What a server has to have, and the traffic of a month. An empty area means anywhere. */
export interface ServerNeed {
  area: ServerArea | '';
  memory_gb: number;
  vcpus: number;
  disk_gb: number;
  /** Processors that no other customer uses. */
  dedicated: boolean;
  out_gb: number;
  in_gb: number;
}

export interface ServerEstimate {
  server: string;
  region: string;
  monthly_usd: number;
  /** The part of the price that is traffic above what is included. */
  traffic_usd: number;
  /** True when the vendor has a fitting size, but none of them is on sale there. */
  sold_out: boolean;
}

export interface ListedServer {
  name: string;
  /** The vendor's name for this group of servers. */
  line: string;
  vcpus: number;
  /** Null when the vendor's list does not name it. */
  cpu: string | null;
  /** Whether the processors are for this server alone. */
  dedicated: boolean;
  memory_gb: number;
  disk_gb: number;
  /** False when the vendor marked it as sold out everywhere on the day of the check. */
  available: boolean;
  /** `eur` is null when the vendor names no price in euros, `included_traffic` when traffic has no limit. */
  prices: { region: string; usd: number; eur: number | null; included_traffic: number | null; /** Sold out in this region only. */ sold_out?: boolean }[];
}

/** Where a program can run all month, by the memory it gets (data/app_hosts.json). */
export interface AppHost {
  id: string;
  name: string;
  /** The hosting service with a page of its own, if there is one. */
  service_id: string | null;
  /** "container": the vendor runs it. "server": you look after the whole machine. */
  kind: 'container' | 'server';
  plans: AppPlan[];
  /** From small to big. Empty when the vendor bills what is used. */
  sizes: AppSize[];
  /** The price of a month when the vendor bills what an app uses. */
  metered: { memory_usd_per_gb: number; cpu_usd: number } | null;
  /** Memory that the system of a server needs, on top of the app. 0 for containers. */
  system_gb: number;
  /** What the price does not show; may be empty. */
  note: string;
  /** The vendor's own pages, the one with the prices first. */
  sources: string[];
  last_verified: string;
}

/** One month of an app that never sleeps. */
export interface AppUse {
  /** Memory that the app needs in each container or server. */
  memory_gb: number;
  containers: number;
  /** Processors that each container keeps busy on average. Only a vendor that bills use asks for it. */
  cpu: number;
  egress_gb: number;
  people: number;
  soc2: boolean;
}

export interface AppEstimate {
  plan: string;
  /** Empty when the vendor bills what is used. */
  size: string;
  memory_gb: number;
  cpu: string;
  monthly_usd: number;
  formula: string;
}

/** A vendor of temporary machines in which an agent runs code (data/sandboxes.json). */
export interface Sandbox {
  id: string;
  provider: string;
  name: string;
  /** Set for a tool inside a model API: "Claude models". */
  only_with: string | null;
  /** The vendor's price page does not say how big a sandbox can be. */
  size_unconfirmed: boolean;
  /** What the limits on sandboxes at a time count for, when that is not the account: "in each environment". */
  open_scope: string | null;
  /** `vcpus` is how many vCPU the price is for. */
  cpu: SandboxRate & { vcpus: number };
  memory: SandboxRate;
  /** The price is for `hours` hours: 1, or 730 for a month. */
  disk: { usd_per_gb: number; hours: number; free_gb: number };
  /** For each sandbox that is started. */
  start_usd: number;
  /** Free usage that a new account gets one time. */
  once_usd: number;
  plans: SandboxPlan[];
  /** When a forgotten sandbox closes, as the end of a sentence. Null when the vendor's pages do not say it. */
  closes: string | null;
  note: string;
  sources: string[];
  last_verified: string;
}

/** One month of sandboxes that all have the same size. */
export interface SandboxUse {
  sessions: number;
  minutes: number;
  vcpu: number;
  memory_gb: number;
  /** The part of the time in which all vCPU work, in percent. The program waits for the rest. */
  cpu_pct: number;
  /** The part of the memory that is in use on average, in percent. */
  memory_pct: number;
  /** The most sandboxes at the same time. */
  open: number;
}

export interface SandboxEstimate {
  plan: string;
  monthly_usd: number;
  /** One hour of one sandbox at the plan's rates, without the fee and without what is included. */
  hour_usd: number;
  /** The size that is billed. The vendor may have no size as small as asked for. */
  vcpu: number | null;
  memory_gb: number;
  formula: string;
}

/** Tasks that an agent does in a loop: it calls the model, uses a tool, and sends everything so far again. */
export interface AgentUse {
  tasks: number;
  /** Calls to the model in one task. */
  steps: number;
  /** The prompt of the first call: instructions, tool descriptions and the question. */
  start_tokens: number;
  /** What a tool returns after each call. */
  result_tokens: number;
  /** What the model writes in each call, thinking included. */
  output_tokens: number;
  /** Each call reads the prompt of the one before it from the cache, as far as the vendor's rules allow. */
  cached: boolean;
}

export interface AgentEstimate {
  monthly_usd: number;
  task_usd: number;
  /** All prompts of one task, and the part of them that comes from the cache. */
  input_tokens: number;
  cached_tokens: number;
  /** The prompt of the last call. */
  longest_prompt: number;
  /** At least one call is billed at the rates for long prompts. */
  long_context: boolean;
}

export interface SearchPlan {
  name: string;
  base_usd: number;
  /** How long the searches of one payment last: 1 for a monthly plan, more for a pack of credits. */
  months: number;
  searches: number;
  /** The price beyond the searches above. Null when the plan stops, or when you buy it again. */
  extra: { usd: number; searches: number } | null;
  /** Free credit each month that is used before you pay for searches. */
  credit_usd: number;
  /** The most searches in a month of 30 days. */
  max_searches: number | null;
}

export interface CodingPlan {
  id: string;
  name: string;
  sold_to: 'person' | 'team' | 'both';
  /** For each person, or for the whole team when `flat` is set. */
  monthly_usd: number;
  /** The price of a year paid at once. Null when the plan is only sold by the month or the vendor's pages show no yearly price. */
  yearly_usd: number | null;
  /** Sold by the year only: `monthly_usd` is a twelfth of it. */
  yearly_only: boolean;
  flat: boolean;
  min_people: number;
  max_people: number | null;
  /** What the plan includes each month, in the vendor's own units. */
  usage: string;
  /** The same as a number: credits, dollars, or how many times the smallest paid plan. It compares the plans of one tool, never two tools. */
  amount: number | null;
  /** The model usage that is included, in dollars. Null when the vendor gives no amount of money. */
  usage_usd: number | null;
  /** Credit for the vendor's API that comes with the plan. It does not pay for the coding tool. */
  api_credit_usd: number;
  /** The most that all seats of a team get of that credit together. */
  api_credit_team_cap_usd: number | null;
  /** Only the seat: the plan includes no model usage, and all of it is billed on top. */
  usage_extra: boolean;
  /** Single sign-on. Null when the vendor's pages we read do not say, or when one person has no use for it. */
  sso: boolean | null;
  /** Something else you have to pay for first. */
  needs: string | null;
}

export interface JobPlan {
  name: string;
  base_usd: number;
  /** Units a month that are in the price. A daily limit counts for 30 days. */
  units: number;
  /** The price of a million units beyond these. Empty when the plan stops there, or when the vendor does not count units. */
  prices: { up_to: number | null; usd_per_million: number }[];
  /** The work stops when the credit is used up. */
  stops: boolean;
  credit_usd: number;
  /** The plan costs this share of the usage when that is more than `base_usd`. */
  fee_pct: number;
  /** Credit that pays only for the plan. */
  fee_credit_usd: number;
  /** Jobs a month that are in the price, where a vendor counts them a second time as events or requests. */
  jobs: number;
  job_usd_per_million: number | null;
  /** Who may use it, when not everybody can. */
  only_for: string | null;
}

/** A queue or a workflow engine for work in the background (data/job_services.json). */
export interface JobService {
  id: string;
  provider: string;
  name: string;
  /** What the vendor counts, in the singular. */
  unit: string;
  /** Units of a job in one piece. Null for an engine whose vendor has a queue for that. */
  units_one: number | null;
  /** Units of a job with saved steps: once for the job, and for each step. Null for a queue. */
  units_run: number | null;
  units_step: number | null;
  /** The second thing the vendor counts, once for each job. */
  job_unit: string | null;
  /** The price of an hour of work on the vendor's machine with half a vCPU and 0.5 GB. Null when your code runs elsewhere. */
  hour_usd: number | null;
  /** The least time of a job that is billed on that machine. */
  min_seconds: number;
  /** The vendor says that the price falls with volume, but not from where. */
  at_most: boolean;
  plans: JobPlan[];
  /** How it counts, and what another attempt costs. */
  counts: string;
  retry: string;
  runs_on: string;
  /** How much can run at the same time, where the plan sets it. */
  at_once: string | null;
  note: string;
  sources: string[];
  last_verified: string;
}

/** A service that starts a job on a schedule (data/cron_services.json). */
export interface CronService {
  id: string;
  provider: string;
  name: string;
  free: string;
  paid: string;
  often: string;
  runs_on: string;
  note: string | null;
  sources: string[];
  last_verified: string;
}

export interface JobUse {
  jobs: number;
  /** Parts of a job that are saved one by one. 1 is a job in one piece. */
  steps: number;
  /** How long the code of one job works, all steps together. */
  seconds: number;
}

export interface JobEstimate {
  plan: string;
  /** What the vendor counts for the month. */
  units: number;
  monthly_usd: number;
  formula: string;
}

export interface SupportPlan {
  name: string;
  /** The price of a month, and the least that a plan with rates costs. */
  min_usd: number;
  /** A share of the customer's bill, step by step. Empty when the price does not depend on the bill. */
  rates: { up_to_usd: number | null; pct: number }[];
  /** Every account has a fee of its own. */
  per_account: boolean;
  /** The vendor names only the lowest price. */
  at_least: boolean;
  /** The first answer to the most urgent question this plan takes. */
  urgent_minutes: number;
  /** When that answer comes: at night and on weekends too, in working hours only, or the vendor does not say. */
  hours: 'always' | 'working' | 'unstated';
  /** What the vendor says about the time of an answer. */
  answer: string;
  extra: string | null;
  /** The day on which the vendor stopped the plan. */
  ended: string | null;
}

/** A vendor that sells support on its own (data/support_plans.json). */
export interface SupportVendor {
  id: string;
  name: string;
  /** What the customer pays the vendor for, and takes the percentage of. */
  bill: 'cloud' | 'database';
  /** What customers without a support plan get. */
  free: string;
  /** What a percentage is taken from. */
  counts: string;
  plans: SupportPlan[];
  note: string;
  sources: string[];
  last_verified: string;
}

/** A host whose plans include support (data/support_included.json). */
export interface SupportIncluded {
  id: string;
  name: string;
  service_id: string | null;
  /** The cheapest plan on which the vendor answers technical questions. */
  plan: string;
  answer: string;
  /** What the plans below it get. */
  without: string | null;
  faster: string | null;
  sources: string[];
  last_verified: string;
}

export interface SupportUse {
  /** The month's bill before discounts and credits. */
  bill_usd: number;
  /** Accounts that share this bill equally. */
  accounts: number;
}

export interface SupportEstimate {
  monthly_usd: number;
  /** The lowest price of the plan is more than its share of the bill. */
  minimum: boolean;
}

/** A major version of a database, and when a host starts to charge extra for it. */
export interface OldVersion {
  version: string;
  /** The first day that costs extra. */
  from: string;
  /** The first day at the price of the third year. Null when the version ends before it, or its price never rises. */
  third: string | null;
  /** The vendor's date for the end of extended support, and the last day that costs extra. */
  end: string;
}

/** The extra charge in one region, for each vCPU and hour. */
export interface OldVersionRegion {
  id: 'us' | 'eu';
  name: string;
  first_usd: number;
  third_usd: number | null;
  /** The same for each capacity unit of a serverless database. */
  acu_first_usd: number | null;
  acu_third_usd: number | null;
}

/** What a managed database charges for versions that their makers no longer support (data/old_versions.json). */
export interface OldVersionOffer {
  id: string;
  service: string;
  engine: string;
  service_id: string | null;
  /** One in the US and one in Europe. */
  regions: OldVersionRegion[];
  /** Small servers in the US region that pay one price for the whole machine. */
  shared: { name: string; first_usd: number; third_usd: number }[];
  /** The vendor names a price for the third year but no day, so we count two years from the start. */
  third_counted: boolean;
  versions: OldVersion[];
  standby: string;
  opt_out: string;
  /** What happens when extended support ends. */
  after: string;
  note: string | null;
  sources: string[];
  last_verified: string;
}

/** A way to pay for the control plane of a cluster. */
export interface KubernetesTier {
  name: string;
  usd: number;
  /** Added when the cluster runs a version past its normal support. Null when this tier cannot stay on one. */
  old_usd: number | null;
  /** A monthly credit of the vendor that pays for one such cluster. */
  credit_usd: number;
  /** Meant for production: copies of the control plane, or a promise of at least 99.9% uptime. */
  safe: boolean;
}

/** A server that can be a node. */
export interface KubernetesNode {
  name: string;
  vcpus: number;
  memory_gb: number;
  usd: number;
  /** It cannot use its whole CPU all day, or shares it with other customers. */
  shared: boolean;
  /** Allowed as one of the system nodes that the host asks for. */
  system: boolean;
}

export interface KubernetesVersion {
  version: string;
  /** The last day of support without an extra charge. */
  normal_until: string;
  /** When the host stops to support it, or upgrades the cluster itself. */
  ends: string;
}

/** A managed Kubernetes (data/kubernetes_hosts.json). */
export interface KubernetesHost {
  id: string;
  name: string;
  vendor: string;
  service_id: string | null;
  /** The region of the prices, when they differ by region. */
  place: string | null;
  /** All prices but the one of the disk are for an hour, not for a month. */
  hourly: boolean;
  tiers: KubernetesTier[];
  /** The least nodes of a cluster that have to be of a type with `system`. */
  system_nodes: number;
  nodes: KubernetesNode[];
  /** A month of the disk that a node gets by default, from so many vCPU on. Empty when it comes with the node. */
  disks: { from_vcpus: number; usd: number }[];
  /** The public address of a node. 0 when it comes with the node or none is needed. */
  address_usd: number;
  /** A load balancer with its own addresses, without the charge for what passes through it. */
  balancer_usd: number;
  /** Newest first. Empty when we could not read them. */
  versions: KubernetesVersion[];
  /** The vendor names months, not days, for its versions. */
  by_month: boolean;
  /** The uptime that the vendor promises for the control plane. */
  promise: string;
  /** What the estimate adds to the nodes. */
  extras: string;
  /** What happens to an old version. */
  old: string;
  note: string;
  sources: string[];
  last_verified: string;
}

export interface KubernetesUse {
  nodes: number;
  memory_gb: number;
  vcpus: number;
  /** Only nodes that have their whole CPU all day. */
  dedicated: boolean;
  /** A control plane for production. */
  safe: boolean;
  /** The cluster runs a version past its normal support. */
  old: boolean;
}

export interface KubernetesEstimate {
  /** The sum of the four parts. */
  monthly_usd: number;
  tier: string;
  cluster_usd: number;
  nodes_usd: number;
  /** Disks and addresses of the nodes. */
  extras_usd: number;
  balancer_usd: number;
  /** The nodes that are paid for. More than asked when the host wants more system nodes. */
  nodes: number;
  /** Null when every node is a system node. */
  node: string | null;
  /** The type of the system nodes, when the host asks for them. */
  system_node: string | null;
}

/** A size of a managed Redis or Valkey, or a range of sizes with one price per GB. */
export interface RedisPlan {
  name: string;
  /** The memory in the name of the plan. With a price per GB, the smallest size of the range. */
  memory_gb: number;
  /** The data that fits. With a price per GB, the largest size of the range. */
  data_gb: number;
  usd: number;
  /** Together with a copy that takes over. Null when this size has no such copy. */
  pair_usd: number | null;
  pair_data_gb: number | null;
  /** The price is for each whole GB. */
  per_gb: boolean;
  /** The most traffic a month. */
  transfer_gb: number | null;
  /** The most commands a month, in millions. */
  commands_m: number | null;
}

/** A Redis that is billed by use. */
export interface RedisUsage {
  usd_per_gb: number;
  /** Together with a copy that takes over. The same price when one is always included. */
  pair_usd_per_gb: number | null;
  /** The least that is counted as stored. */
  min_gb: number;
  max_gb: number | null;
  usd_per_million: number;
  /** A command counts once for each KB it moves, and at least once. */
  by_size: boolean;
  free_transfer_gb: number;
  usd_per_transfer_gb: number;
  /** The least that is billed a month. */
  min_usd: number;
  /** A part of the bill that the estimate does not count. */
  left_out: string | null;
}

/** A managed Redis or Valkey (data/redis_hosts.json). It has plans or a price for use. */
export interface RedisHost {
  id: string;
  name: string;
  /** What tells two offers of one vendor apart. */
  variant: string;
  service_id: string | null;
  engine: string;
  /** The region of the prices, when they differ by region. */
  place: string | null;
  /** Prices for memory are for an hour, not for a month. */
  hourly: boolean;
  plans: RedisPlan[];
  usage: RedisUsage | null;
  /** How much of the memory is left for data. */
  room: string;
  standby: string;
  /** Whether the data is also saved to disk. */
  disk: string;
  /** What happens when the memory is full. */
  full: string;
  note: string | null;
  sources: string[];
  last_verified: string;
}

/** A node of Amazon ElastiCache, with prices for an hour. */
export interface RedisNode {
  name: string;
  memory_gb: number;
  redis_usd: number;
  /** The extra charge in the first two years of extended support, and in the third. */
  first_usd: number;
  third_usd: number;
  valkey_usd: number;
}

/** What Amazon ElastiCache charges for Redis OSS versions past their end of life (data/redis_extended_support.json). */
export interface RedisExtendedSupport {
  place: string;
  /** The extra charge in percent of the normal price. */
  first_pct: number;
  third_pct: number;
  versions: OldVersion[];
  nodes: RedisNode[];
  sources: string[];
  last_verified: string;
}

export interface RedisUse {
  data_gb: number;
  /** Commands a month, in millions. */
  commands_m: number;
  /** What an average command moves. */
  command_kb: number;
  /** A second copy that takes over when the first one fails. */
  standby: boolean;
}

export interface RedisEstimate {
  monthly_usd: number;
  /** Null when the use is billed and not a size. */
  plan: string | null;
  /** The size that is paid for. */
  size_gb: number | null;
  /** The data that fits into it. */
  holds_gb: number | null;
}

/** A host that names no charge for old versions, and what it does with them (data/old_version_hosts.json). */
export interface OldVersionHost {
  id: string;
  name: string;
  service_id: string | null;
  policy: string;
  dates: string;
  sources: string[];
  last_verified: string;
}

export interface OldVersionUse {
  /** vCPUs of each server. */
  vcpus: number;
  /** Standby servers and read replicas count too. */
  servers: number;
  from: string;
  /** The day of the upgrade. */
  until: string;
}

export interface OldVersionEstimate {
  /** A month in the first two years. */
  first_usd: number;
  /** A month in the third year. */
  third_usd: number | null;
  /** All days between the two dates. */
  total_usd: number;
}

/** An AI coding tool with the plans it is sold in (data/coding_plans.json). */
export interface CodingTool {
  id: string;
  name: string;
  vendor: string;
  /** The name it had before, with the plans that old customers can keep. `now` is the plan the vendor compares each one with. */
  former: { name: string; plans: { name: string; monthly_usd: number; now: string }[] } | null;
  /** Whose models it runs. */
  models: string;
  /** What the vendor adds to the price of the model's maker, in percent. */
  model_fee_pct: number;
  /** What happens when the included usage is used up. */
  after: string;
  note: string | null;
  plans: CodingPlan[];
  sources: string[];
  last_verified: string;
}

export interface CodingUse {
  people: number;
  /** The most that each person may cost in a month. */
  budget_usd: number;
  /** Pay for a year at once where that is possible. */
  yearly: boolean;
  sso: boolean;
}

export interface CodingEstimate {
  /** The id of the plan. */
  plan: string;
  seats: number;
  /** For all of them, before tax. */
  monthly_usd: number;
  per_person_usd: number;
  /** Paid for a year at once. */
  yearly: boolean;
  /** False when even the cheapest plan costs more than the budget. */
  fits: boolean;
}

/** A web search that a program or a model can call (data/search_apis.json). */
export interface SearchApi {
  id: string;
  provider: string;
  name: string;
  /** `api`: your code calls it and gets the results. `tool`: the model searches by itself. `sites`: only the websites you name. */
  kind: 'api' | 'tool' | 'sites';
  /** The results come from Google. */
  google_results: boolean;
  /** What one search gives back. For a tool inside a model API: what else it bills. */
  returns: string;
  /** What a new account gets one time, in dollars or in searches. */
  once_usd: number;
  once_searches: number;
  plans: SearchPlan[];
  note: string;
  /** The day the vendor switches it off. */
  closes: string | null;
  last_verified: string;
  sources: string[];
}

export interface SearchEstimate {
  plan: string;
  monthly_usd: number;
  formula: string;
}

/** One month of pictures. */
export interface ImageUse {
  images: number;
  /** 1, 2 or 4 for 1K, 2K and 4K. */
  size_k: number;
  batch: boolean;
}

/** One month of audio and what the transcripts must have. */
export interface TranscriptionUse {
  mode: AudioMode;
  hours: number;
  speaker_labels: boolean;
  timestamps: Timestamps;
  translate: boolean;
}

/** How GitHub bills Actions in private repositories (data/github_actions.json). */
export interface ActionsRules {
  last_verified: string;
  storage_usd_per_gb_month: number;
  /** Cache beyond the 10 GB of a repository, for owners who raised that limit. */
  cache_usd_per_gb_month: number;
  /** How long artifacts are kept unless someone changes it, and the longest a private repository allows. */
  artifact_days_default: number;
  artifact_days_max: number;
  plans: ActionsPlan[];
  runners: ActionsRunner[];
  sources: Record<'rates' | 'billing' | 'runners' | 'limits' | 'budgets' | 'artifacts', string>;
}

export interface ActionsJob {
  runner: string;
  /** Jobs of this kind in one workflow run. */
  per_run: number;
  seconds: number;
}

export interface ActionsUse {
  runs: number;
  jobs: ActionsJob[];
  /** Uploaded by one run. */
  artifact_mb: number;
  kept_days: number;
}

export interface ActionsEstimate {
  billed_minutes: number;
  /** Before the included amount. */
  compute_usd: number;
  compute_extra_usd: number;
  /** Artifacts stored at any time, once the first ones start to expire. */
  storage_mb: number;
  storage_extra_usd: number;
  monthly_usd: number;
}

/** Several small projects of the same size, for one person. Everything but `projects` is per project. */
export interface ProjectUse {
  projects: number;
  mau: number;
  db_gb: number;
  egress_gb: number;
  /** Hours a day it is awake. 24 means it must never sleep. */
  awake_hours: number;
  /** 1 when at least one project makes money, else 0. */
  commercial: number;
}

export interface ProjectEstimate {
  /** One plan, or the free one and the paid one side by side, or the sizes of the servers. */
  tier_ids: string[];
  plan: string;
  monthly_usd: number;
  formula: string;
}

/** Whether a vendor stops at your budget (data/spend_limits.json). */
export interface SpendLimit {
  id: string;
  name: string;
  group: 'hosting' | 'database' | 'llm' | 'cloud' | 'auth' | 'email';
  /** Service ids, storage ids or LLM providers these rules hold for. */
  covers: string[];
  control: SpendControl;
  on_by_default: boolean | null;
  summary: string;
  free_plan: string | null;
  still_billed: string | null;
  delay: string | null;
  resume: string | null;
  setup: string | null;
  promise: string | null;
  sources: string[];
  last_verified: string;
}

export interface StorageService {
  id: string;
  name: string;
  vendor: string;
  /** The tracked service of the same vendor, when there is one. */
  service_id: string | null;
  official_url: string;
  last_verified: string;
  /** The vendor asks for a CDN of another company in front of files that many people download. */
  advises_cdn: boolean;
  note: string;
  plans: StoragePlan[];
}

export interface StoragePlan {
  name: string;
  base_usd: number;
  /** Pays for usage before you do. It does not reduce the base price. */
  usage_credit_usd: number;
  /** The plan has no overage: it does not fit once an included amount is used up. */
  stops_at_included: boolean;
  /** Most data the published price covers; above it the vendor asks you to contact sales. 0 when there is no such limit. */
  max_stored_gb: number;
  /** Most traffic and downloads the plan allows; 0 when it has no such limit. */
  max_egress_gb: number;
  max_reads: number;
  /** Most traffic the vendor's policy allows, as a multiple of the GB stored; 0 when there is none. */
  max_egress_x_stored: number;
  /** The least you pay in a month, however little you use. */
  minimum_usd: number;
  included_stored_gb: number;
  stored_steps: StorageStep[];
  /** Share of downloads answered by the vendor's own CDN. 0 when there is none, or when it does not change the bill. */
  cached_pct: number;
  /** Traffic and downloads that reach the storage itself. */
  included_egress_gb: number;
  /** Free traffic that grows with the data: this many times the GB stored. */
  included_egress_x_stored: number;
  egress_steps: StorageStep[];
  /** Traffic answered by the CDN. `cached_usd_per_gb` is null when it is billed together with the rest, by `egress_steps`. */
  included_cached_gb: number;
  cached_usd_per_gb: number | null;
  included_writes: number;
  write_usd_per_1m: number;
  included_reads: number;
  read_usd_per_1m: number;
  /** Charged for every download, cached or not. */
  included_cdn_requests: number;
  cdn_request_usd_per_1m: number;
  /** Usage is rounded up to a full GB and a full million requests. */
  whole_units: boolean;
}

/** Price of each GB after the included ones, by its position. `up_to_gb` is 0 on the last step. */
export interface StorageStep {
  up_to_gb: number;
  usd_per_gb: number;
}

/** One month of use. `writes` are uploads and other changes, `reads` are downloads. */
export interface StorageUse {
  stored_gb: number;
  egress_gb: number;
  writes: number;
  reads: number;
}

export interface StorageEstimate {
  plan: string;
  monthly_usd: number;
  formula: string;
}

export interface Dataset {
  services: Service[];
  storage: StorageService[];
  payments: PaymentService[];
  models: LlmModel[];
  /** Models that a newer one replaced and that the vendor still serves. Rankings and the simulator leave them out. */
  older_models: LlmModel[];
  closing_models: ClosingModel[];
  coming_changes: ComingChange[];
  spend_limits: SpendLimit[];
  project_rules: ProjectRule[];
  copilot: CopilotRules;
  github_actions: ActionsRules;
  log_costs: LogRule[];
  transcription: TranscriptionModel[];
  text_to_speech: SpeechModel[];
  image_generation: ImageModel[];
  embeddings: EmbeddingModel[];
  vector_stores: VectorStore[];
  sandboxes: Sandbox[];
  search_apis: SearchApi[];
  app_hosts: AppHost[];
  server_lists: ServerList[];
  open_models: OpenModel[];
  model_hosts: ModelHost[];
  coding_plans: CodingTool[];
  job_services: JobService[];
  cron_services: CronService[];
  support_plans: SupportVendor[];
  support_included: SupportIncluded[];
  old_versions: OldVersionOffer[];
  old_version_hosts: OldVersionHost[];
  redis_hosts: RedisHost[];
  redis_extended_support: RedisExtendedSupport;
  kubernetes_hosts: KubernetesHost[];
  credits: CreditProgram[];
  presets: Preset[];
  changelog: ChangelogEntry[];
  /** Newest first. */
  updates: RecordUpdate[];
}

/** What the bill of a whole stack is made from. */
export type StackData = Pick<Dataset, 'services' | 'models'>;

export interface TriggeredCliff {
  service_id: string;
  severity: string;
  headline: string;
  detail: string;
  official_url: string;
}

export interface LayerEstimate {
  category: string;
  service_id: string;
  service_name: string;
  selected_tier: string;
  /** False when no tier meets the requirements; the price is then for reference only. */
  fits: boolean;
  monthly_usd: number;
  formula: string;
  caveat: string;
  field_note: string;
  last_verified: string;
  official_url: string;
  cliffs: TriggeredCliff[];
}

export interface ScalingPoint {
  mau: number;
  monthly_usd: number;
}

export interface SwapPair {
  category: string;
  from_id: string;
  to_id: string;
  savings_usd: number;
  /** The savings of joint swaps depend on each other. The first one carries the whole saving. */
  joint: boolean;
}

export interface AlternativeSummary {
  alt_monthly_usd: number;
  monthly_savings_usd: number;
  annual_savings_usd: number;
  swaps: SwapPair[];
}

export interface ExpiryPoint {
  month: number;
  billed_usd: number;
  offset_usd: number;
}

export interface SimulationOutput {
  layers: LayerEstimate[];
  total_monthly_usd: number;
  total_annual_usd: number;
  cliffs: TriggeredCliff[];
  scaling_curve: ScalingPoint[];
  cheaper_alternative: AlternativeSummary;
  expiry_cliff_24m: ExpiryPoint[];
}

export interface CreditProfile {
  company_status: string;
  funding_stage: string;
  is_student_or_oss: boolean;
  category: string;
}

export interface EvaluatedCredit {
  id: string;
  name: string;
  provider: string;
  status: string;
  eligibility: string;
  reason: string;
  headline_value_usd: number;
  realistic_value_usd: number;
  expiry_months: number | null;
  official_url: string;
  last_verified: string;
}

export interface CreditsReport {
  items: EvaluatedCredit[];
  eligible_count: number;
  headline_total_usd: number;
  realistic_total_usd: number;
}
