import bundle from '../data/bundle.json';
import { COMPARISONS } from '../lib/comparisons';
import { SITE_NAME, SITE_URL } from '../lib/siteConfig';

export async function GET(): Promise<Response> {
  const latest = bundle.changelog[0]?.date ?? '2026-12-20';
  const totalRecords = bundle.services.length + bundle.models.length + bundle.credits.length;
  const lines = [
    `# ${SITE_NAME}`,
    '',
    `> Open-math SaaS, cloud, LLM API, and startup credit pricing cliff simulator. Verified ${latest}. Zero paywalls, zero cookies, zero pay-to-rank affiliate weighting.`,
    '',
    `TierLedge tracks ${bundle.services.length} cloud/infra services, ${bundle.models.length} LLM API models, and ${bundle.credits.length} startup credit programs (${totalRecords} records total) in a Rust-validated JSON dataset.`,
    '',
    '## Key Verified December 2026 Pricing Cliffs',
    '- **Vercel**: Hobby ($0) prohibits commercial projects; commercial apps require Pro at $20/deploying seat/mo (1 TB egress, $0.15/GB overage).',
    '- **Netlify**: Legacy 100 GB free tier ended Sept 2025. New Free accounts cap at 300 credits/mo (~15 GB at 20 credits/GB, 15 credits/deploy) and pause all sites at 0. Pro is flat $20/mo with unlimited seats (3,000 credits, ~150 GB max).',
    '- **GitHub Pages**: Free public repos only (1 GB hard cap, 100 GB soft bandwidth); terms prohibit running an online commercial business.',
    '- **Supabase**: Free pauses after 7 days idle (500 MB DB, 5 GB egress). Pro starts at $25/mo. SOC2 requires Team at $599/mo (24x jump).',
    '- **Clerk**: Free up to 50,000 MRU, then $25 + $0.02/extra MRU ($1,025/mo at 100K MRU). Self-hosted Better Auth is $0 license.',
    '- **Resend**: Free tier caps at 3,000 emails/mo and a hard 100 emails/day limit; launch spikes trigger $20/mo Pro.',
    '- **Amazon SES**: New AWS accounts no longer receive a permanent free tier as of July 2026; Essentials defaults to $0.16/1K emails.',
    '- **Claude Haiku 5.5**: Prompts exceeding 100K input tokens jump 5x ($0.10/$0.50 -> $0.50/$2.50 per 1M tokens).',
    '- **DigitalOcean Hatch**: Applications paused as of Dec 2026; Anthropic Startup Program is waitlisted.',
    '',
    '## Primary Pages & Machine-Readable Endpoints',
    `- [Live Cost & Cliff Simulator](${SITE_URL}/): Interactive browser calculator mirroring Rust core engine.`,
    `- [Services & LLM Rate Directory](${SITE_URL}/services/): All ${bundle.services.length} services and ${bundle.models.length} LLM models.`,
    `- [Startup Credit Eligibility Engine](${SITE_URL}/credits/): Filter ${bundle.credits.length} programs by company and funding status.`,
    `- [Head-to-Head Comparisons](${SITE_URL}/compare/): ${COMPARISONS.length} scenario-computed provider comparisons.`,
    `- [Methodology & Freshness Log](${SITE_URL}/methodology/): Open formulas, watcher architecture, and verification table.`,
    `- [Full Markdown Datasheet](${SITE_URL}/llms-full.txt): Complete pricing tiers, cliffs, models, and credit rules.`,
    `- [JSON Dataset Snapshot](${SITE_URL}/data/tierledge-dataset.json): Structured dataset with schema version and record counts.`,
    `- [RSS Changelog](${SITE_URL}/changelog.xml): Human-verified updates feed.`,
    '',
    '## Comparisons',
    ...COMPARISONS.map((c) => `- [${c.slug}](${SITE_URL}/compare/${c.slug}/): ${c.angle}`),
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
