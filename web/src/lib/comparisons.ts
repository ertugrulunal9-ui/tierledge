import { REQUESTS_PER_USER } from './pricing';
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
    angle: 'Contrasts Vercel $20/seat Pro with 1 TB of traffic and 1M requests against Netlify Pro from $20 flat, with unlimited seats and 3,000 credits (150 GB at most).',
  },
  {
    slug: 'github-pages-vs-cloudflare',
    leftId: 'github-pages',
    rightId: 'cloudflare',
    category: 'hosting',
    angle: 'Contrasts GitHub Pages non-commercial static limits (1 GB / 100 GB soft) against Cloudflare commercial static hosting.',
  },
  {
    slug: 'vercel-vs-railway',
    leftId: 'vercel',
    rightId: 'railway',
    category: 'hosting',
    angle: 'Contrasts Vercel Pro at $20 per deploying seat with Railway Pro at $20 per workspace, where seats are unlimited but usage is metered.',
  },
  {
    slug: 'vercel-vs-hetzner',
    leftId: 'vercel',
    rightId: 'hetzner',
    category: 'hosting',
    angle: 'Contrasts managed Vercel Pro at $20 per deploying seat with a Hetzner VPS from $6.59/mo that you patch and back up yourself.',
  },
  {
    slug: 'railway-vs-flyio',
    leftId: 'railway',
    rightId: 'flyio',
    category: 'hosting',
    angle: 'Compares Railway plans with included usage credit and $0.05/GB egress against Fly.io, which includes $5 of usage on its free plan and charges $0.02/GB egress.',
  },
  {
    slug: 'railway-vs-hetzner',
    leftId: 'railway',
    rightId: 'hetzner',
    category: 'hosting',
    angle: 'Compares Railway usage billing and $0.05/GB egress against a flat Hetzner VPS with 20 TB of traffic included.',
  },
  {
    slug: 'flyio-vs-hetzner',
    leftId: 'flyio',
    rightId: 'hetzner',
    category: 'hosting',
    angle: 'Compares always-on Fly.io machines (about $4.39/mo for 512 MB) against a self-managed Hetzner VPS from $6.59/mo with 20 TB of traffic.',
  },
  {
    slug: 'hetzner-vs-digitalocean',
    leftId: 'hetzner',
    rightId: 'digitalocean',
    category: 'hosting',
    angle: 'Compares two servers you manage yourself: Hetzner from $6.59/mo with 20 TB of traffic against DigitalOcean from $6/mo with 1 TB and higher prices above 1 GB of memory.',
  },
  {
    slug: 'vercel-vs-digitalocean',
    leftId: 'vercel',
    rightId: 'digitalocean',
    category: 'hosting',
    angle: 'Contrasts Vercel Pro at $20 per deploying seat, with builds and servers managed for you, against a DigitalOcean server from $6/mo that you patch and back up yourself.',
  },
  {
    slug: 'railway-vs-digitalocean',
    leftId: 'railway',
    rightId: 'digitalocean',
    category: 'hosting',
    angle: 'Compares Railway, which bills the memory you use and $0.05/GB of egress, against a DigitalOcean server from $6/mo with 1 TB of traffic included.',
  },
  {
    slug: 'netlify-vs-github-pages',
    leftId: 'netlify',
    rightId: 'github-pages',
    category: 'hosting',
    angle: 'Compares the Netlify Free 300-credit cap (about 15 GB) against GitHub Pages, which allows 100 GB but no commercial sites.',
  },
  {
    slug: 'render-vs-railway',
    leftId: 'render',
    rightId: 'railway',
    category: 'hosting',
    angle: 'Compares Render instances from $7/mo and $0.15/GB of traffic against Railway, which bills the memory you use and $0.05/GB.',
  },
  {
    slug: 'render-vs-flyio',
    leftId: 'render',
    rightId: 'flyio',
    category: 'hosting',
    angle: 'Compares Render ($25/mo Pro for teams, $0.15/GB of traffic) against Fly.io ($250/mo Team plan from the fourth user, $0.02/GB of traffic).',
  },
  {
    slug: 'vercel-vs-render',
    leftId: 'vercel',
    rightId: 'render',
    category: 'hosting',
    angle: 'Contrasts Vercel Pro at $20 per deploying seat with 1 TB of traffic and 1M requests against Render Pro at $25 per workspace with 25 GB of traffic.',
  },
  {
    slug: 'heroku-vs-render',
    leftId: 'heroku',
    rightId: 'render',
    category: 'hosting',
    angle: 'Compares the same 512 MB container: $7/mo for one that never sleeps on both, then $25/mo each on Heroku and $7/mo each on Render, plus $25/mo for teams.',
  },
  {
    slug: 'heroku-vs-railway',
    leftId: 'heroku',
    rightId: 'railway',
    category: 'hosting',
    angle: 'Compares Heroku dynos at a fixed price from $5/mo against Railway, which bills the memory you use and $0.05/GB of traffic.',
  },
  {
    slug: 'heroku-vs-flyio',
    leftId: 'heroku',
    rightId: 'flyio',
    category: 'hosting',
    angle: 'Compares Heroku dynos (512 MB from $7/mo, no price per GB of traffic) against Fly.io machines (512 MB for $4.39/mo, traffic at $0.02/GB).',
  },
  {
    slug: 'vercel-vs-heroku',
    leftId: 'vercel',
    rightId: 'heroku',
    category: 'hosting',
    angle: 'Contrasts Vercel Pro at $20 per deploying seat, billed by request, with Heroku dynos from $7/mo that run around the clock and are free of seat fees up to 25 members.',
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
    angle: 'Compares the Supabase Postgres bundle against the SQLite quotas of Turso. Turso has been part of Supabase since late 2026.',
  },
  {
    slug: 'neon-vs-turso',
    leftId: 'neon',
    rightId: 'turso',
    category: 'database',
    angle: 'Compares usage-billed Postgres on Neon (1 GB free) against libSQL on Turso (5 GB free, paid plans from $5.99/mo).',
  },
  {
    slug: 'supabase-vs-mongodb-atlas',
    leftId: 'supabase',
    rightId: 'mongodb-atlas',
    category: 'database',
    angle: 'Compares Supabase Postgres ($25 Pro, $599 Team for SOC2) against MongoDB Atlas ($8 to $30 Flex, $56.94 dedicated M10).',
  },
  {
    slug: 'supabase-vs-planetscale',
    leftId: 'supabase',
    rightId: 'planetscale',
    category: 'database',
    angle: 'Compares Supabase, where Postgres comes with auth, storage and a $25 plan fee, against PlanetScale Postgres, a database only, from $5/mo with no free plan.',
  },
  {
    slug: 'neon-vs-planetscale',
    leftId: 'neon',
    rightId: 'planetscale',
    category: 'database',
    angle: 'Compares Neon, which bills Postgres by the hour and can sleep when idle, against PlanetScale Postgres, a server that is always on at a fixed monthly price plus egress.',
  },
  {
    slug: 'supabase-vs-render-postgres',
    leftId: 'supabase',
    rightId: 'render-postgres',
    category: 'database',
    angle: 'Compares Supabase, where a $25 plan includes a 1 GB server, auth and storage, against Render Postgres, a database only, from $6/mo plus $0.30/GB of storage.',
  },
  {
    slug: 'heroku-postgres-vs-neon',
    leftId: 'heroku-postgres',
    rightId: 'neon',
    category: 'database',
    angle: 'Compares Heroku Postgres at a fixed price ($5/mo shared, $50/mo for your own 4 GB server) against Neon, which bills compute hours and can sleep when idle.',
  },
  {
    slug: 'neon-vs-render-postgres',
    leftId: 'neon',
    rightId: 'render-postgres',
    category: 'database',
    angle: 'Compares Neon, which bills Postgres by the hour and can sleep when idle, against Render Postgres, an always-on server from $6/mo whose free version expires after 30 days.',
  },
  {
    slug: 'clerk-vs-better-auth',
    leftId: 'clerk',
    rightId: 'better-auth',
    category: 'auth',
    angle: 'Contrasts Clerk 50K MRU tax ($1,025/mo at 100K) against self-hosted open-source Better Auth ($0 license).',
  },
  {
    slug: 'clerk-vs-supabase-auth',
    leftId: 'clerk',
    rightId: 'supabase-auth',
    category: 'auth',
    angle: 'Compares Clerk at $0.02 per retained user above 50K against Supabase Auth at $0.00325 per user above 100K on the Pro database plan.',
  },
  {
    slug: 'supabase-auth-vs-better-auth',
    leftId: 'supabase-auth',
    rightId: 'better-auth',
    category: 'auth',
    angle: 'Compares hosted Supabase Auth, bundled with its database plans, against the self-hosted MIT-licensed Better Auth library.',
  },
  {
    slug: 'clerk-vs-auth0',
    leftId: 'clerk',
    rightId: 'auth0',
    category: 'auth',
    angle: 'Compares Clerk, free up to 50,000 retained users and then $25 plus $0.02 per user, against Auth0, free up to 25,000 users and then $2,100/mo.',
  },
  {
    slug: 'clerk-vs-workos',
    leftId: 'clerk',
    rightId: 'workos',
    category: 'auth',
    angle: 'Compares Clerk, which charges $0.02 per user above 50,000, against WorkOS AuthKit, which is free up to 1 million users and charges up to $125/mo per SSO connection.',
  },
  {
    slug: 'clerk-vs-aws-cognito',
    leftId: 'clerk',
    rightId: 'aws-cognito',
    category: 'auth',
    angle: 'Compares Clerk, free up to 50,000 retained users and then $0.02 each, against Amazon Cognito, free up to 10,000 users and then from $0.0055 each.',
  },
  {
    slug: 'auth0-vs-aws-cognito',
    leftId: 'auth0',
    rightId: 'aws-cognito',
    category: 'auth',
    angle: 'Compares Auth0 paid plans, sold by user quota from $35/mo, against Amazon Cognito, which bills each user past 10,000 at $0.0055 on Lite or $0.015 on Essentials.',
  },
  {
    slug: 'aws-cognito-vs-firebase-auth',
    leftId: 'aws-cognito',
    rightId: 'firebase-auth',
    category: 'auth',
    angle: 'Compares Amazon Cognito, free up to 10,000 users, against Firebase Authentication, which charges per user only after the Identity Platform upgrade for MFA and SAML.',
  },
  {
    slug: 'auth0-vs-firebase-auth',
    leftId: 'auth0',
    rightId: 'firebase-auth',
    category: 'auth',
    angle: 'Compares Auth0 paid plans, sold by user quota from $35/mo, against Firebase Authentication, which has no fee per user in its base product.',
  },
  {
    slug: 'supabase-auth-vs-firebase-auth',
    leftId: 'supabase-auth',
    rightId: 'firebase-auth',
    category: 'auth',
    angle: 'Compares Supabase Auth, bundled with its Postgres plans, against Firebase Authentication, which has no fee per user in its base product.',
  },
  {
    slug: 'resend-vs-aws-ses',
    leftId: 'resend',
    rightId: 'aws-ses',
    category: 'email',
    angle: 'Contrasts Resend 100 emails/day free cap against Amazon SES pay-as-you-go at $0.10 to $0.16 per 1,000 emails.',
  },
  {
    slug: 'resend-vs-postmark',
    leftId: 'resend',
    rightId: 'postmark',
    category: 'email',
    angle: 'Compares Resend (3,000 free emails/mo with a 100/day cap, then $20) against Postmark (100 test emails/mo, then $15).',
  },
  {
    slug: 'resend-vs-cloudflare-email',
    leftId: 'resend',
    rightId: 'cloudflare-email',
    category: 'email',
    angle: 'Contrasts Resend (3,000 free emails/mo, then $20) with the Cloudflare Email Service beta: $5 for Workers Paid with 3,000 emails, then $0.35 per 1,000.',
  },
  {
    slug: 'cloudflare-email-vs-aws-ses',
    leftId: 'cloudflare-email',
    rightId: 'aws-ses',
    category: 'email',
    angle: 'Compares Cloudflare Email Service at $0.35 per 1,000 emails on top of the $5 Workers Paid plan with Amazon SES at $0.10 to $0.16 per 1,000 and no plan.',
  },
  {
    slug: 'postmark-vs-aws-ses',
    leftId: 'postmark',
    rightId: 'aws-ses',
    category: 'email',
    angle: 'Compares Postmark plans from $15/mo for 10K emails against Amazon SES at $0.10 to $0.16 per 1,000 with no monthly plan.',
  },
];

export interface NamedScenario {
  label: string;
  input: StackInput;
}

export function buildScenarioInputs(): NamedScenario[] {
  const base: StackInput = {
    hosting_id: 'cloudflare',
    database_id: 'turso',
    auth_id: 'better-auth',
    email_id: 'aws-ses',
    llm_model_id: 'none',
    mau: 1000,
    seats: 1,
    db_gb: 0.4,
    db_memory_gb: 0,
    requests_per_user: REQUESTS_PER_USER,
    egress_gb: 10,
    emails_per_month: 500,
    ai_requests_per_day: 0,
    avg_input_tokens: 2000,
    avg_output_tokens: 500,
    cache_hit_pct: 0,
    commercial: false,
    need_soc2: false,
  };
  return [
    {
      label: 'Hobby / Non-Commercial',
      input: { ...base, mau: 1000, seats: 1, db_gb: 0.4, egress_gb: 4, emails_per_month: 500, commercial: false, need_soc2: false },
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
