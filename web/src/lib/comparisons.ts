import type { StackInput } from './types';

export interface ComparisonDef {
  slug: string;
  leftId: string;
  rightId: string;
  category: 'hosting' | 'database' | 'auth' | 'email';
  angle: string;
}

export const COMPARISONS: ComparisonDef[] = [
  {
    slug: 'vercel-vs-cloudflare',
    leftId: 'vercel',
    rightId: 'cloudflare',
    category: 'hosting',
    angle: 'Compares Vercel commercial Pro per-seat pricing against Cloudflare Workers & Pages free commercial hosting.',
  },
  {
    slug: 'netlify-vs-cloudflare',
    leftId: 'netlify',
    rightId: 'cloudflare',
    category: 'hosting',
    angle: 'Compares Netlify 300-credit (~15 GB) hard pause and 20 credits/GB bandwidth rates against Cloudflare Pages.',
  },
  {
    slug: 'vercel-vs-netlify',
    leftId: 'vercel',
    rightId: 'netlify',
    category: 'hosting',
    angle: 'Contrasts Vercel $20/seat Pro with 1 TB egress against Netlify flat $20 Pro (unlimited seats, 150 GB max).',
  },
  {
    slug: 'github-pages-vs-cloudflare',
    leftId: 'github-pages',
    rightId: 'cloudflare',
    category: 'hosting',
    angle: 'Contrasts GitHub Pages non-commercial static limits (1 GB / 100 GB soft) against Cloudflare commercial static hosting.',
  },
  {
    slug: 'supabase-vs-neon',
    leftId: 'supabase',
    rightId: 'neon',
    category: 'database',
    angle: 'Compares Supabase Pro/Team flat tiers ($25 and $599 SOC2 cliff) against Neon serverless CU-hour pricing.',
  },
  {
    slug: 'supabase-vs-turso',
    leftId: 'supabase',
    rightId: 'turso',
    category: 'database',
    angle: 'Compares Postgres managed bundles on Supabase against read-heavy SQLite/libSQL quotas on Turso.',
  },
  {
    slug: 'clerk-vs-better-auth',
    leftId: 'clerk',
    rightId: 'better-auth',
    category: 'auth',
    angle: 'Contrasts Clerk 50K MRU tax ($1,025/mo at 100K) against self-hosted open-source Better Auth ($0 license).',
  },
  {
    slug: 'resend-vs-aws-ses',
    leftId: 'resend',
    rightId: 'aws-ses',
    category: 'email',
    angle: 'Contrasts Resend 100 emails/day free cap against Amazon SES post-July-2026 pay-as-you-go Essentials ($0.16/1K).',
  },
];

export interface NamedScenario {
  label: string;
  input: StackInput;
}

export function buildScenarioInputs(category: string): NamedScenario[] {
  const base: StackInput = {
    hosting_id: 'cloudflare',
    database_id: 'turso',
    auth_id: 'better-auth',
    email_id: 'aws-ses',
    llm_model_id: 'none',
    mau: 1000,
    seats: 1,
    db_gb: 0.4,
    egress_gb: 10,
    emails_per_month: 500,
    ai_requests_per_day: 0,
    avg_input_tokens: 2000,
    avg_output_tokens: 500,
    cache_hit_pct: 0,
    commercial: false,
    need_soc2: false,
  };
  const emailLow = category === 'email' ? 500 : 500;
  return [
    {
      label: 'Hobby / Non-Commercial',
      input: { ...base, mau: 1000, seats: 1, db_gb: 0.4, egress_gb: 10, emails_per_month: emailLow, commercial: false, need_soc2: false },
    },
    {
      label: 'Commercial Solo Launch',
      input: { ...base, mau: 5000, seats: 1, db_gb: 1.5, egress_gb: 30, emails_per_month: 2000, commercial: true, need_soc2: false },
    },
    {
      label: 'Growing Team (3 Seats, 25K MAU)',
      input: { ...base, mau: 25000, seats: 3, db_gb: 6, egress_gb: 200, emails_per_month: 20000, commercial: true, need_soc2: false },
    },
    {
      label: 'Scale + SOC2 (100K MAU, 5 Seats)',
      input: { ...base, mau: 100000, seats: 5, db_gb: 20, egress_gb: 1200, emails_per_month: 100000, commercial: true, need_soc2: true },
    },
  ];
}
