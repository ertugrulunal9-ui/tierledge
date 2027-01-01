import { plannedChanges } from '../lib/comingChanges';
import bundle from '../data/bundle.json';
import { COMPARISONS } from '../lib/comparisons';
import { ALTERNATIVE_PAGE_IDS } from '../lib/alternatives';
import { BUILD_DATE, checkedSpan, listNames, modelSlug, monthYear, pricedExtras, rate, shortName, shutdownDay, verifiedRange } from '../lib/display';
import { LLM_BRANDS } from '../lib/llmBrands';
import { FAMILIES, familyPath } from '../lib/openModels';
import { llmPairs } from '../lib/llmCompare';
import { storagePairs } from '../lib/storageCompare';
import { applyScheduledPrices } from '../lib/pricing';
import { openImageModels } from '../lib/images';
import { openVoices } from '../lib/speech';
import { DATA_LICENSE, SITE_NAME, SITE_URL } from '../lib/siteConfig';
import { trackedRecords } from '../lib/records';
import type { Dataset } from '../lib/types';
import { listPath } from '../lib/serverPrices';

export async function GET(): Promise<Response> {
  const { oldest, newest } = verifiedRange(bundle as Dataset);
  const { models, older_models } = applyScheduledPrices(bundle as Dataset, BUILD_DATE);
  const totalRecords = trackedRecords(bundle as Dataset).length;
  const lines = [
    `# ${SITE_NAME}`,
    '',
    `> Calculators and checked prices for cloud services, LLM APIs and startup credits, with the formula behind every number. Every record was last checked ${checkedSpan([oldest, newest])}. Zero paywalls, zero cookies, zero pay-to-rank affiliate weighting.`,
    '',
    `TierLedge tracks ${bundle.services.length} cloud/infra services, ${bundle.models.length} current and ${bundle.older_models.length} older LLM API models, ${bundle.credits.length} startup credit programs and the prices behind its other calculators (${totalRecords} records in total) in a Rust-validated JSON dataset.`,
    '',
    `## Where Prices Jump (${monthYear(newest)})`,
    '- **Vercel**: Hobby ($0) prohibits commercial projects; commercial apps require Pro at $20/deploying seat/mo. Pro includes 1M CDN requests and 1 TB a month; past either, a bigger Flat Rate CDN tier adds $20/mo (10M requests, 50 TB), or on-demand costs $2 per million requests and $0.15/GB after a $20 usage credit that also pays for functions.',
    '- **Netlify**: Legacy 100 GB free tier ended Sept 2025. New Free accounts cap at 300 credits/mo (~15 GB at 20 credits/GB, 15 credits/deploy) and pause all sites at 0. Pro has unlimited seats from $20/mo for 3,000 credits (~150 GB max) to $126 for 20,000. Requests (2 credits per 10,000) and functions (10 per GB-hour) use the same credits.',
    '- **GitHub Pages**: Free public repos only (1 GB hard cap, 100 GB soft bandwidth); terms prohibit running an online commercial business.',
    '- **Supabase**: Free pauses after 7 days with few queries (500 MB DB, 5 GB egress). Pro starts at $25/mo. SOC2 requires Team at $599/mo (24x jump).',
    '- **PlanetScale**: No free plan for Postgres. A single server costs $5/mo with 512 MB of memory, $10 with 1 GB and $50 with 8 GB; a primary with two replicas starts at $15 and costs about three times as much.',
    '- **Clerk**: Free up to 50,000 MRU, then $25 + $0.02/extra MRU ($1,025/mo at 100K MRU), $0.018 above 100K. SOC2, or a fourth dashboard seat, requires Business at $300/mo. Self-hosted Better Auth is $0 license.',
    '- **Resend**: Free tier caps at 3,000 emails/mo and a hard 100 emails/day limit; launch spikes trigger $20/mo Pro.',
    '- **Turso**: Free covers one developer (5 GB, 500M rows read/mo). Teams require Scaler at $29/mo; SOC2 requires Pro at $499/mo.',
    '- **Fly.io**: Free includes $5 of usage/mo for one user; past it the whole month is billed. Developer allows 3 users, then Team at $250/mo.',
    '- **Render**: Free instances are for testing. Paid compute starts at $7/mo for 512 MB; a second team member needs Pro at $25/mo plus compute. Bandwidth past 5 GB (Hobby) or 25 GB (Pro) is $0.15/GB.',
    '- **Render Postgres**: The free database expires after 30 days. Paid servers cost $6/mo with 256 MB of memory, $19 with 1 GB and $100 with 8 GB, plus $0.30/GB of storage. A team also pays the $25/mo Pro workspace, once if Render hosts the app too.',
    '- **DigitalOcean Droplets**: No free tier. A server with 1 GB of memory costs $6/mo with 1,000 GB of traffic, 4 GB costs $24 and 8 GB costs $42; traffic past the allowance is $0.01/GB. You maintain the server.',
    '- **Auth0**: Free up to 25,000 MAU. Past that, Essentials is $2,100/mo for 30,000 MAU and $3,500/mo for 50,000; no public price above it. WorkOS AuthKit is free up to 1M MAU, and base Firebase Authentication has no fee per user.',
    '- **Amazon Cognito**: Free up to 10,000 MAU, then $0.0055 per user on Lite ($495/mo at 100K MAU, $0.0046 above) or $0.015 on Essentials ($1,350/mo at 100K MAU), where new user pools start.',
    '- **Amazon SES**: $0.10/1K emails a la carte. Accounts new to SES since July 21, 2026 start on Essentials at $0.16/1K and can switch.',
    '- **Twilio SendGrid**: No free plan since 2025, only a 60-day trial. Essentials costs $19.95/mo for 50,000 emails and has room for two people; a third person needs Pro at $89.95/mo.',
    '- **Claude Haiku 5.5**: Prompts exceeding 100K input tokens jump 5x ($0.10/$0.50 -> $0.50/$2.50 per 1M tokens).',
    '- **DigitalOcean Startups (formerly Hatch)**: Applications paused as of Dec 2026. The Anthropic Startup Program accepts no new applications either.',
    '',
    '## Primary Pages & Machine-Readable Endpoints',
    `- [Stack Cost Calculator](${SITE_URL}/): Interactive browser calculator mirroring Rust core engine.`,
    `- [All Calculators](${SITE_URL}/calculators/): Short answers to one cost at a time, with links to every calculator below.`,
    `- [LLM API Price Calculator](${SITE_URL}/llm/): Monthly cost of ${models.length} models at any token volume.`,
    ...LLM_BRANDS.map((b) => `- [${b.name} API Pricing Calculator](${SITE_URL}${b.path}): Monthly cost of ${models.filter((m) => m.provider === b.provider).length} ${b.name} models, with ${pricedExtras(models.filter((m) => m.provider === b.provider))}.`),
    `- [Open Model Pricing by Host](${SITE_URL}/open-model-pricing/): Monthly cost of ${bundle.open_models.length} open models on ${listNames(bundle.model_hosts.map((h) => h.name))}, with the rules of each host. By family: ${FAMILIES.map((f) => `${SITE_URL}${familyPath(f.slug)}`).join(', ')}`,
    `- [LLM Shutdown Dates](${SITE_URL}/llm/shutdown-dates/): When ${older_models.filter((m) => m.shutdown).map((m) => m.name).join(', ')} and speech and image models close, and what the replacement costs with thinking tokens.`,
    `- [Hosting Pricing](${SITE_URL}/hosting-pricing/): Monthly cost of the same app on ${listNames([...bundle.app_hosts.map((h) => h.name), 'Cloudflare Workers', 'Netlify', 'Vercel'])}: containers and servers by memory, the others by requests, with traffic, team size and SOC2.`,
    `- [VPS Pricing](${SITE_URL}/vps-pricing/): The cheapest server at ${listNames(bundle.server_lists.map((l) => l.vendor))} by memory, processors, disk, traffic and place (USA, Europe, Asia-Pacific), with what is sold out. Full lists: ${bundle.server_lists.map((l) => `${SITE_URL}${listPath(l)}`).join(', ')}`,
    `- [Bandwidth Pricing](${SITE_URL}/bandwidth/): Monthly cost of 100 GB, 500 GB, 1 TB and 5 TB of traffic on each host.`,
    `- [Object Storage Pricing](${SITE_URL}/storage-pricing/): Monthly cost of stored files, traffic and requests on ${bundle.storage.map((s) => s.name).join(', ')}.`,
    `- [Postgres Pricing](${SITE_URL}/postgres-pricing/): Monthly cost of a managed database on ${bundle.services.filter((s) => s.category === 'database').length} services by server memory, data, traffic and team, with SOC2, a standby server, and the hours a sleeping Neon database is awake.`,
    `- [Auth Pricing](${SITE_URL}/auth-pricing/): Monthly cost of user sign-in on ${bundle.services.filter((s) => s.sso).length} auth services for up to 1 million users, with MFA, a SOC2 report or more dashboard seats, and who each vendor counts as a user.`,
    `- [Email API Pricing](${SITE_URL}/email-pricing/): Monthly cost of sending up to 3 million emails on ${listNames(bundle.services.filter((s) => s.category === 'email').map((s) => shortName(s.name)))}, by volume and by people in the account.`,
    `- [SSO Pricing](${SITE_URL}/sso-pricing/): Monthly cost of SAML sign-in for business customers on ${bundle.services.filter((s) => s.sso).length} auth services.`,
    `- [Cost per Project](${SITE_URL}/side-projects/): What 1 to 100 small projects cost on ${bundle.project_rules.length} hosts and databases. Supabase, Render, PlanetScale and Heroku Postgres charge for every project; Vercel, Cloudflare, Netlify and Turso for the account; Neon has 100 free projects.`,
    `- [Background Job and Cron Pricing](${SITE_URL}/background-job-pricing/): Monthly cost of background jobs on ${listNames(bundle.job_services.map((j) => j.name))} by jobs, saved steps and running time, how each vendor counts, and what cron jobs cost on ${bundle.cron_services.length} services.`,
    `- [Extended Support for Old Databases](${SITE_URL}/database-extended-support/): What PostgreSQL ${listNames(['11', '12', '13', '14'])} and MySQL 5.7 and 8.0 cost on top of the normal bill at Amazon RDS, Amazon Aurora, Google Cloud SQL and Azure Database, from which day each version costs extra, how to stop the charge, and what ${listNames(bundle.old_version_hosts.map((h) => h.name))} do with old versions.`,
    `- [Kubernetes Pricing](${SITE_URL}/kubernetes-pricing/): Monthly cost of a managed Kubernetes cluster on ${listNames(bundle.kubernetes_hosts.map((h) => h.name))} for your own nodes, with the cluster fee, disks, addresses and a load balancer, and what each Kubernetes version costs extra once its normal support has ended.`,
    `- [Redis Pricing](${SITE_URL}/redis-pricing/): Monthly cost of a managed Redis or Valkey on ${listNames([...new Set(bundle.redis_hosts.map((h) => h.name))])} for your own data and commands, with and without a standby, how much of the memory is left for data, and what Redis OSS 4, 5 and 6 cost extra on ElastiCache.`,
    `- [Cloud Support Pricing](${SITE_URL}/cloud-support-pricing/): Monthly cost of support plans of ${listNames(bundle.support_plans.map((v) => v.name))} for your own bill and the time of the first answer, what replaced AWS Developer Support and Business Support on January 1, 2027, and which plans of ${bundle.support_included.length} smaller hosts include support.`,
    `- [AI Coding Tool Pricing](${SITE_URL}/ai-coding-pricing/): All ${bundle.coding_plans.reduce((n, t) => n + t.plans.length, 0)} plans of ${listNames(bundle.coding_plans.map((t) => (t.former ? `${t.name} (formerly ${t.former.name})` : t.name)))}, what a budget buys for one person or a team, and what happens when the usage runs out.`,
    `- [GitHub Copilot Credits](${SITE_URL}/github-copilot-credits/): What Copilot's AI credits buy on ${bundle.copilot.models.length} models, the cheapest plan for a usage, and the cost of a code review.`,
    `- [GitHub Actions Pricing](${SITE_URL}/github-actions-pricing/): Monthly cost of GitHub Actions in private repositories, with every job rounded up to a whole minute, the amount each plan includes, artifact storage and ${bundle.github_actions.runners.length} runner prices.`,
    `- [Speech-to-Text Pricing](${SITE_URL}/speech-to-text-pricing/): Price of an hour of audio on ${bundle.transcription.length} speech-to-text models, recorded and live, with speaker labels, word times and what replaces whisper-1 after February 26, 2027.`,
    `- [Text-to-Speech Pricing](${SITE_URL}/text-to-speech-pricing/): Price of a million characters on ${openVoices(bundle as unknown as Dataset).length} text-to-speech models, which ones take the same request as tts-1, and what replaces tts-1 after January 6, 2027.`,
    `- [Image Generation Pricing](${SITE_URL}/image-generation-pricing/): Price of an image on ${new Set(openImageModels(bundle as unknown as Dataset).map((m) => m.name)).size} models of OpenAI, Google, Cloudflare, xAI, Black Forest Labs, Ideogram and Recraft at each quality and size, and what replaces gpt-image-2 after February 10, 2027.`,
    `- [Embedding Pricing](${SITE_URL}/embedding-pricing/): What it costs to turn texts into vectors once and each month on ${bundle.embeddings.length} models of OpenAI, Google, Voyage AI, Mistral and Cloudflare.`,
    `- [Vector Database Pricing](${SITE_URL}/vector-database-pricing/): Monthly cost of the same vectors and searches on ${bundle.vector_stores.map((s) => s.name).join(', ')}, and how many vectors the free plans keep.`,
    `- [AI Sandbox Pricing](${SITE_URL}/sandbox-pricing/): Monthly cost of temporary machines in which AI agents run code on ${bundle.sandboxes.filter((b) => !b.only_with).map((b) => b.name).join(', ')}, and what an hour costs while the agent waits.`,
    `- [Web Search API Pricing](${SITE_URL}/search-api-pricing/): Monthly cost of web searches on ${[...new Set(bundle.search_apis.filter((a) => a.kind === 'api' && !a.closes).map((a) => a.provider))].join(', ')} and inside the OpenAI, Claude, Gemini, Grok and DeepSeek APIs, and what replaces the Google Custom Search JSON API.`,
    `- [AI Agent Cost](${SITE_URL}/ai-agent-cost/): What one task of an AI agent costs on ${bundle.models.length} models when every call sends the whole conversation again, with and without prompt caching, and what searches and sandboxes add.`,
    `- [Coming Price Changes and Shutdowns](${SITE_URL}/price-changes/): ${plannedChanges(bundle as unknown as Dataset).filter((c) => c.date === null || c.date >= BUILD_DATE).length} announced price changes, ending offers and shutdowns of developer services and AI models by date, each read on the vendor's page. Calendar: ${SITE_URL}/calendar/all.ics`,
    `- [Log Pricing](${SITE_URL}/log-pricing/): What logs cost on Cloudflare Workers, Vercel, Supabase and other hosts, and what Sentry and PostHog charge for logs and errors, for your own volume.`,
    `- [Payment Fees](${SITE_URL}/payment-fees/): What Lemon Squeezy, which closes on March 31, 2027, and its alternatives take from each sale: Stripe Managed Payments, Paddle, Polar, Creem and Dodo Payments.`,
    `- [Heroku Migration Costs](${SITE_URL}/heroku-migration/): The same dyno memory and Postgres database priced on Railway, Render, Fly.io, DigitalOcean and Hetzner.`,
    `- [Spending Limits](${SITE_URL}/spending-limits/): Which of ${bundle.spend_limits.length} hosting, database, LLM, auth and email services can stop at a budget.`,
    `- [Free Tiers Compared](${SITE_URL}/free-tiers/): Limits, commercial-use rules and next plan for ${bundle.services.length} services.`,
    `- [Services & LLM Rate Directory](${SITE_URL}/services/): All ${bundle.services.length} services and ${bundle.models.length} LLM models.`,
    `- [Startup credits: which ones can you get](${SITE_URL}/credits/): Filter ${bundle.credits.length} programs by company and funding status.`,
    `- [Head-to-Head Comparisons](${SITE_URL}/compare/): ${COMPARISONS.length} scenario-computed provider comparisons.`,
    `- [Methodology & Freshness Log](${SITE_URL}/methodology/): Open formulas, watcher architecture, and the date of each check.`,
    `- [Corrections](${SITE_URL}/corrections/): What we published wrong, what it says now and when it was fixed (${bundle.updates.length} entries).`,
    `- [About](${SITE_URL}/about/): Who runs the site and how AI agents check the prices.`,
    `- [Full Markdown Datasheet](${SITE_URL}/llms-full.txt): All plans, price warnings, models and credit rules.`,
    `- Data license: [${DATA_LICENSE.name}](${DATA_LICENSE.url}). Free to use, also commercially, with credit and a link to ${SITE_URL}/.`,
    `- [JSON Dataset Snapshot](${SITE_URL}/data/tierledge-dataset.json): Structured dataset with schema version and record counts.`,
    `- [LLM Prices CSV](${SITE_URL}/data/llm-prices.csv): Token prices, one row per model.`,
    `- [Service Plans CSV](${SITE_URL}/data/service-plans.csv): Plans of the tracked cloud services, one row per plan. Prices that include our usage estimate are marked.`,
    `- [RSS Changelog](${SITE_URL}/changelog.xml): Corrections of our records and price changes by vendors.`,
    '',
    '## LLM API Prices (USD per 1M tokens)',
    ...models.map((m) => `- [${m.name}](${SITE_URL}/llm/${modelSlug(m)}/): ${rate(m.input_per_1m_usd)} in, ${rate(m.cached_input_per_1m_usd)} cached, ${rate(m.output_per_1m_usd)} out${m.scheduled_price ? `; from ${m.scheduled_price.effective_date}: ${rate(m.scheduled_price.input_per_1m_usd)} in, ${rate(m.scheduled_price.output_per_1m_usd)} out` : ''}`),
    '',
    '## Older LLM Models (USD per 1M tokens)',
    ...older_models.map((m) => `- [${m.name}](${SITE_URL}/llm/${modelSlug(m)}/): ${rate(m.input_per_1m_usd)} in, ${rate(m.cached_input_per_1m_usd)} cached, ${rate(m.output_per_1m_usd)} out${m.scheduled_price ? `; from ${m.scheduled_price.effective_date}: ${rate(m.scheduled_price.input_per_1m_usd)} in, ${rate(m.scheduled_price.output_per_1m_usd)} out` : ''}. Newer: ${models.find((x) => x.id === m.successor_id)!.name}${m.shutdown ? `. Shutdown date: ${shutdownDay(m.shutdown)}` : ''}`),
    '',
    '## LLM Comparisons',
    ...llmPairs(models).map((p) => `- [${p.title}](${SITE_URL}${p.path})`),
    '',
    '## Storage Comparisons',
    ...storagePairs(bundle).map((p) => `- [${p.title}](${SITE_URL}${p.path})`),
    '',
    '## Alternatives by Price',
    ...ALTERNATIVE_PAGE_IDS.map((id) => `- [${id} alternatives](${SITE_URL}/alternatives/${id}/)`),
    '',
    '## Comparisons',
    ...COMPARISONS.map((c) => `- [${c.slug}](${SITE_URL}/compare/${c.slug}/): ${c.angle}`),
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
