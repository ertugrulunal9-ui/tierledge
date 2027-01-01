import { round2 } from './amounts';
import { REQUESTS_PER_USER } from './pricing';
import type { Dataset, LlmModel, Service, Shutdown, Tier } from './types';

/** UTC date of this build; static pages price scheduled changes as of this day. */
export const BUILD_DATE = new Date().toISOString().slice(0, 10);

/** "Supabase (Postgres)" reads as "Supabase" in headings and titles. */
export function shortName(name: string): string {
  return name.replace(/\s*\([^)]*\)$/, '');
}

/** Adds the brand only while the title still fits a search result (about 60 characters). */
export function pageTitle(base: string): string {
  const branded = `${base} | TierLedge`;
  return branded.length <= 60 ? branded : base;
}

/** A title with the month of the last price check, while it still fits a search result. */
export function datedTitle(base: string, date: string): string {
  const dated = `${base} (${monthYear(date)})`;
  return pageTitle(dated.length <= 60 ? dated : base);
}

/** "2026-12-20" -> "Dec 2026". */
export function monthYear(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** "2027-01-14" -> "January 14, 2027". */
export function longDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** The day a model closes, or the first day it may close. */
export const shutdownDay = (s: Pick<Shutdown, 'date' | 'earliest'>): string => `${s.earliest ? 'not before ' : ''}${longDate(s.date)}`;

export function latestOf(...dates: string[]): string {
  return dates.reduce((a, b) => (b > a ? b : a));
}

/** The last check of every record falls between these two days. */
export function verifiedRange(ds: Dataset): { oldest: string; newest: string } {
  const dates = [
    ds.services, ds.storage, ds.payments, ds.models, ds.older_models, ds.credits, ds.closing_models, ds.coming_changes.filter((c) => c.date === null || (c.until ?? c.date) >= BUILD_DATE), ds.spend_limits, ds.project_rules, ds.log_costs,
    ds.transcription, ds.text_to_speech, ds.image_generation, ds.embeddings, ds.vector_stores, ds.sandboxes, ds.search_apis, ds.app_hosts, ds.server_lists, ds.model_hosts, ds.coding_plans, ds.job_services, ds.cron_services, ds.support_plans, ds.support_included, ds.old_versions, ds.old_version_hosts, ds.redis_hosts, ds.kubernetes_hosts, [ds.copilot, ds.github_actions, ds.redis_extended_support],
  ].flatMap((rows: { last_verified: string }[]) => rows.map((r) => r.last_verified)).sort();
  return { oldest: dates[0], newest: dates[dates.length - 1] };
}

/** "on 2026-12-20", or "between 2026-12-20 and 2026-12-24" when the dates differ. */
export function checkedSpan(dates: string[]): string {
  const sorted = [...dates].sort();
  const oldest = sorted[0];
  const newest = sorted[sorted.length - 1];
  return oldest === newest ? `on ${oldest}` : `between ${oldest} and ${newest}`;
}

/** Text that is safe inside HTML and attributes. */
export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function usd(n: number): string {
  if (n > 0 && n < 0.005) return 'under $0.01';
  // Rounded the way the engines round, so a page and the calculator never differ by a cent.
  return `$${round2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Plan prices as vendors write them: $20, but $7.10. */
export function planPrice(n: number): string {
  return Number.isInteger(n) ? `$${n.toLocaleString('en-US')}` : usd(n);
}

/** "A", "A and B", "A, B, and C". */
export function listNames(names: string[], type: 'conjunction' | 'disjunction' = 'conjunction'): string {
  return new Intl.ListFormat('en-US', { type }).format(names);
}

/** Where the price for long prompts starts. Most vendors charge it above a round number, xAI from one on (200,000 is stored as above 199,999). */
export const longFrom = (above: number): string => (above % 1000 === 999 ? `from ${(above + 1).toLocaleString('en-US')}` : `above ${above.toLocaleString('en-US')}`);
export const capitalized = (s: string): string => s[0].toUpperCase() + s.slice(1);

/** Token rates below a cent keep their significant digits: $0.006, not $0.01. */
export function rate(n: number): string {
  if (n > 0 && n < 0.00005) return 'under $0.0001';
  // Halves go up, also when the computed number falls a hair below them.
  return `$${(Math.round(n * 10_000 + 1e-6) / 10_000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

/** The dataset stores "no seat limit" as 100 or more included seats. */
export function seatPolicy(t: Tier): string {
  if (t.per_seat_usd > 0) return `$${t.per_seat_usd} per extra seat`;
  return t.included_seats >= 100 ? 'No seat fee' : `${t.included_seats} seat${t.included_seats === 1 ? '' : 's'} max`;
}

/** Plans whose base price counts usage we estimated, such as one server for every 10,000 users. */
export const isEstimatedPlan = (t: Pick<Tier, 'name'>): boolean => /Usage Est\.|\+ Compute/.test(t.name);

/**
 * The plan you land on when you outgrow the first one: the first dearer plan that takes at least as many users, or an
 * add-on that starts free and then bills per user, or a plan that also starts free and bills less per user. A service sold inside another vendor's plans has no
 * paid plan of its own, so its next step is that vendor's.
 */
export function nextPlan(ds: Pick<Dataset, 'services'>, svc: Service): { name: string; price: string; intro: string; tier: Tier } | undefined {
  const host = ds.services.find((s) => s.id === svc.bundled_with_id);
  const [first, ...rest] = (host ?? svc).tiers;
  // After a plan for testing comes the first one for production.
  const dearer = rest.filter((t) => t.base_usd > first.base_usd && !(first.testing_only && t.testing_only));
  const addOn = rest.find((t) => t.base_usd === first.base_usd && t.mau_overage_usd > 0 && first.mau_overage_usd === 0);
  const thriftier = rest.find((t) => t.base_usd === first.base_usd && t.mau_overage_usd > 0 && t.mau_overage_usd < first.mau_overage_usd);
  const perUser = addOn ?? thriftier;
  const tier = perUser ?? dearer.find((t) => first.max_mau > 0 && (t.max_mau === 0 || t.max_mau >= first.max_mau)) ?? dearer[0];
  if (!tier) return undefined;
  const price = perUser
    ? `free up to ${tier.mau_overage_after.toLocaleString('en-US')} users, then $${tier.mau_overage_usd} each`
    : `${planPrice(tier.base_usd)}/mo`;
  return { name: host ? `${shortName(host.name)} ${tier.name}` : tier.name, price, intro: addOn ? 'An optional extra is the' : thriftier ? 'The cheaper plan is' : '', tier };
}

/** Explains the extra plan in the price of a service that is not sold on its own. */
export function bundleNote(ds: Pick<Dataset, 'services'>, svc: Service): string {
  const host = ds.services.find((s) => s.id === svc.bundled_with_id);
  if (!host) return '';
  const seller = shortName(host.name);
  return `${shortName(svc.name)} is only sold as part of ${seller}, so its price here includes the ${seller} plan it needs. If ${seller} is already your database, you pay for that plan once.`;
}

/** For a service that lives in the same workspace as a host: what a team pays when it uses only one of the two. */
export function workspaceNote(ds: Pick<Dataset, 'services'>, svc: Service): string {
  const host = ds.services.find((s) => s.id === svc.shares_workspace_with_id);
  const fee = Math.max(0, ...svc.tiers.map((t) => t.workspace_fee_usd));
  if (!host || fee === 0) return '';
  if (svc.category === 'email') return `${shortName(svc.name)} prices include the ${usd(fee)}/mo Workers Paid plan. If your app already runs on Workers Paid, you pay for that plan once.`;
  return `${shortName(svc.name)} prices for a team or with SOC2 include the ${usd(fee)}/mo ${shortName(host.name)} workspace fee. If ${shortName(host.name)} also hosts your app, you pay that fee once, and traffic between the app and the database is free.`;
}

/** Memory of the smallest always-on server, the size database prices are based on. */
const DATABASE_MEMORY: Record<string, string> = { supabase: '1 GB', neon: '1 GB', planetscale: '1 GB', 'render-postgres': '1 GB', 'digitalocean-postgres': '1 GB', 'amazon-rds': '1 GB', 'google-cloud-sql': '3.75 GB', 'mongodb-atlas': '2 GB', 'heroku-postgres': '4 GB' };

/** Says which server size database prices assume, for the databases shown on the page. */
export function databaseSizeNote(svcs: Service[]): string {
  const sized = svcs.filter((s) => DATABASE_MEMORY[s.id]);
  if (sized.length === 0) return '';
  const sizes = listNames([...new Set(sized.map((s) => DATABASE_MEMORY[s.id]))].map((gb) => `${gb} of memory on ${listNames(sized.filter((s) => DATABASE_MEMORY[s.id] === gb).map((s) => shortName(s.name)))}`));
  const byRows = svcs.some((s) => s.id === 'turso') ? ' Turso bills rows read and written instead of server size.' : '';
  const sleeping = svcs.some((s) => s.id === 'neon') ? ' Neon below 10,000 users is priced as a database that sleeps when idle, with about 9 hours of use a day, as in its own example app.' : '';
  const small = [
    svcs.some((s) => s.id === 'planetscale') && ' PlanetScale up to 10,000 users is priced on its 512 MB server.',
    svcs.some((s) => s.id === 'render-postgres') && ' Render Postgres up to 5,000 users is priced on its 256 MB server.',
    svcs.some((s) => s.id === 'google-cloud-sql') && ' Google sells its servers with a shared CPU for tests and development only, so a commercial app is priced on one with its own CPU.',
    svcs.some((s) => s.id === 'heroku-postgres') && ' Heroku Postgres up to 10,000 users is priced on an Essential plan, which shares its memory with other databases.',
  ].filter(Boolean).join('');
  return `Paid prices assume the smallest database server running around the clock: ${sizes}.${sleeping}${small} A busy app needs a bigger one, which costs more: the calculators price servers up to 32 GB.${byRows}`;
}

export const isPeakPriced = (m: Pick<LlmModel, 'name'>) => m.name.endsWith('(Peak)');

/** Hosts priced by the memory in use. */
const BY_MEMORY = ['railway', 'flyio', 'render', 'heroku'];
/** Hosts that sell a whole server, which also has to hold the operating system. */
export const BY_SERVER = ['hetzner', 'digitalocean'];

/** Says how much server code the prices of the hosts shown include, in each vendor's own published proportions. */
export function hostComputeNote(svcs: Service[]): string {
  const names = (ids: string[]) => listNames(svcs.filter((s) => ids.includes(s.id)).map((s) => shortName(s.name)));
  const has = (id: string) => svcs.some((s) => s.id === id);
  const [byMemory, byRequest, byServer] = [names(BY_MEMORY), names(svcs.filter((s) => s.bills_requests).map((s) => s.id)), names(BY_SERVER)];
  return [
    byMemory && `Prices for ${byMemory} include compute, counted as 0.5 GB of memory per 10,000 users.`,
    byServer && `Prices for ${byServer} are for one server that you maintain, with 0.5 GB of memory for the system and 0.5 GB per 10,000 users.`,
    byRequest && `Our examples for ${byRequest} count ${REQUESTS_PER_USER} requests per user a month; the calculators take your own number.`,
    has('vercel') && 'Vercel counts every file a page loads as a request, images and scripts included. A million requests there use 4 CPU-hours and 360 GB-hours, the proportions of its Hobby allowance, and cost $4.93 at its lowest US rates.',
    has('netlify') && 'On Netlify a million requests use 700 credits: 200 for the requests and 500 for 50 GB-hours of functions, the proportions its price calculator starts with. Extra credits are counted in whole packs.',
    has('cloudflare') && 'On Cloudflare a request uses 7 ms of CPU time, as in its own examples.',
  ].filter(Boolean).join(' ');
}

/** For a service whose cheaper plan, which we price, is not the one a new customer starts on. */
function cheaperPlanNote(svc: Service): string {
  if (svc.id !== 'aws-cognito') return '';
  const [first, lite] = svc.tiers;
  const at = 100_000;
  return `${shortName(svc.name)} is priced on Lite, which has no passkeys and no sign-in codes by email or text message. On ${first.name}, where new user pools start, each user past ${first.mau_overage_after.toLocaleString('en-US')} costs $${first.mau_overage_usd} instead of $${lite.mau_overage_usd}: ${planPrice((at - first.mau_overage_after) * first.mau_overage_usd)}/mo for ${at.toLocaleString('en-US')} users.`;
}

/** What a reader has to know about the prices of these services, one sentence group per subject. */
export function pricingNotes(ds: Pick<Dataset, 'services'>, svcs: Service[]): string[] {
  return [...svcs.map((s) => bundleNote(ds, s)), ...svcs.map((s) => workspaceNote(ds, s)), ...svcs.map(cheaperPlanNote), databaseSizeNote(svcs), hostComputeNote(svcs)].filter(Boolean);
}

/** DeepSeek charges half outside peak hours; we price every hour at the peak rate. */
export function peakRateNote(models: Pick<LlmModel, 'name'>[]): string {
  const names = models.filter(isPeakPriced).map((m) => shortName(m.name));
  return names.length === 0 ? '' : `${listNames(names)} ${names.length === 1 ? 'is' : 'are'} priced at peak rates all day. Off-peak requests cost half.`;
}

/** The dated sentence for a cache-write charge that the vendor has announced. */
export function scheduledWriteNote(m: LlmModel): string {
  const next = m.scheduled_cache_write;
  return next ? `From ${next.effective_date}, ${shortName(m.name)} bills input it writes to the cache at ${rate(next.cache_write_per_1m_usd)} per 1M tokens instead of ${rate(m.input_per_1m_usd)} (default ${next.cache_write_ttl_minutes}-minute cache).` : '';
}

/** Who bills cache writes above the input rate: the vendor, or its models by name when not all of them do. Our totals price them as normal input. */
export function cacheWriteNote(models: LlmModel[]): string {
  const writers = models.filter((m) => m.cache_write_per_1m_usd !== null);
  if (writers.length === 0) return '';
  const ratios = [...new Set(writers.map((m) => Math.round((m.cache_write_per_1m_usd! / m.input_per_1m_usd) * 100) / 100))];
  if (ratios.length > 1) throw new Error('Cache-write markups differ by model: name them one by one in this note');
  const who = [...new Set(writers.map((m) => m.provider))].flatMap((p) => {
    const own = writers.filter((m) => m.provider === p);
    return own.length === models.filter((m) => m.provider === p).length ? [p] : own.map((m) => shortName(m.name));
  });
  const soon = models.map(scheduledWriteNote).filter(Boolean).map((s) => ` ${s}`).join('');
  return `With caching on, input stored in the cache costs ${ratios[0]}x the input rate on ${listNames(who)}.${soon} Totals here count it at the normal rate, so a workload that keeps caching new input costs a little more.`;
}

/** What the prices of these models cover besides plain input and output, for the page lists. */
export function pricedExtras(models: LlmModel[]): string {
  const long = models.some((m) => m.long_context_threshold_tokens);
  return `${listNames(['caching', models.some((m) => m.batch_discount_pct !== null) && 'batch', long && 'long-context', models.some(isPeakPriced) && 'off-peak'].filter((x): x is string => !!x))} rates`;
}

export type FreeTierKind = 'free' | 'metered' | 'none';

/** A $0 base price is not a free tier when the first unit of usage is already billed. */
export function freeTierKind(svc: Service): FreeTierKind {
  const first = svc.tiers[0];
  if (first.base_usd > 0) return 'none';
  if (first.included_emails_per_month === 0 && first.overage_email_per_1k_usd > 0) return 'metered';
  return 'free';
}

export function modelSlug(m: Pick<LlmModel, 'id'>): string {
  return m.id.split('/')[1].replace(/\./g, '-');
}
