import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = JSON.parse(fs.readFileSync(path.join(root, 'web/src/data/bundle.json'), 'utf8'));

// Dynamically transpile TS pricing & credits helpers using Node 22 strip types via temp eval

const tmpDir = path.join(root, '.parity-tmp');
fs.mkdirSync(tmpDir, { recursive: true });
for (const name of ['amounts', 'pricing', 'projectPricing', 'toolPricing', 'credits']) {
  // Node needs the ending of a file it imports, Vite does not.
  const code = fs.readFileSync(path.join(root, `web/src/lib/${name}.ts`), 'utf8').replace(/from '(\.\/\w+)'/g, "from '$1.ts'");
  fs.writeFileSync(path.join(tmpDir, `${name}.ts`), code);
}

const { applyScheduledPrices, estimateActions, estimateCoding, estimateAgent, estimateApp, estimateCopilot, estimateEmbeddings, estimateHosted, estimateImages, estimateJobs, estimateKubernetes, estimateLogs, estimateOldVersion, estimateSpeech, estimateSso, estimatePayments, estimateProjects, estimateRedis, estimateSandbox, estimateSearch, estimateServer, estimateStorage, estimateSupport, estimateTranscription, estimateVectors, simulateStack } = Object.assign({}, ...(await Promise.all(['pricing', 'projectPricing', 'toolPricing'].map((name) => import(path.join(tmpDir, `${name}.ts`))))));
const { evaluateCredits } = await import(path.join(tmpDir, 'credits.ts'));

// Built once and called directly: `cargo run` checks the whole workspace again on each of the hundreds of calls.
const built = execFileSync('cargo', ['build', '-q', '-p', 'tierledge-engine', '--message-format=json'], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 26 });
const engine = built.split('\n').filter(Boolean).map((line) => JSON.parse(line).executable).find(Boolean);

function runRust(args) {
  return JSON.parse(execFileSync(engine, args, { cwd: root, encoding: 'utf8' }));
}

const cases = [
  ...bundle.presets.map((p) => {
    const { id, name, summary, ...inp } = p;
    return { label: `preset:${id}`, inp, credit: 1000, months: 12 };
  }),
  {
    label: 'cliff:clerk-100k-haiku-long',
    inp: {
      hosting_id: 'vercel', database_id: 'supabase', auth_id: 'clerk', email_id: 'resend',
      llm_model_id: 'anthropic/claude-haiku-5.5', mau: 100000, seats: 3, db_gb: 12.5, egress_gb: 1200,
      emails_per_month: 60000, ai_requests_per_day: 200, avg_input_tokens: 120000, avg_output_tokens: 1000,
      cache_hit_pct: 40, commercial: true, need_soc2: true,
    },
    credit: 5000,
    months: 12,
  },
  {
    label: 'cliff:netlify-200gb-3seats',
    inp: {
      hosting_id: 'netlify', database_id: 'turso', auth_id: 'better-auth', email_id: 'aws-ses',
      llm_model_id: 'none', mau: 10000, seats: 3, db_gb: 1.0, egress_gb: 200,
      emails_per_month: 5000, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2: false,
    },
    credit: 0,
    months: 12,
  },
  {
    label: 'fit:hetzner-soc2-no-plan',
    inp: {
      hosting_id: 'hetzner', database_id: 'neon', auth_id: 'supabase-auth', email_id: 'postmark',
      llm_model_id: 'none', mau: 150000, seats: 2, db_gb: 2.0, egress_gb: 60,
      emails_per_month: 49000, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2: true,
    },
    credit: 0,
    months: 12,
  },
  {
    label: 'swap:railway-supabase-150k',
    inp: {
      hosting_id: 'railway', database_id: 'supabase', auth_id: 'supabase-auth', email_id: 'resend',
      llm_model_id: 'none', mau: 150000, seats: 2, db_gb: 0.4, egress_gb: 6,
      emails_per_month: 500, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2: false,
    },
    credit: 0,
    months: 12,
  },
];

// The price for long prompts of every current model, on both sides of the prompt length where it starts.
for (const m of bundle.models.filter((x) => x.long_context_threshold_tokens)) {
  for (const avg_input_tokens of [m.long_context_threshold_tokens, m.long_context_threshold_tokens + 1]) {
    cases.push({
      label: `llm:${m.id}-${avg_input_tokens}`,
      inp: { ...cases.find((c) => c.label === 'cliff:clerk-100k-haiku-long').inp, llm_model_id: m.id, avg_input_tokens },
      credit: 0,
      months: 1,
    });
  }
}

// Supabase Auth with and without Supabase as the database, across its user and SOC2 thresholds.
for (const database_id of ['supabase', 'turso']) {
  for (const [mau, need_soc2] of [[40000, false], [60000, false], [150000, true]]) {
    cases.push({
      label: `auth:supabase-auth-on-${database_id}-${mau / 1000}k${need_soc2 ? '-soc2' : ''}`,
      inp: {
        hosting_id: 'vercel', database_id, auth_id: 'supabase-auth', email_id: 'resend',
        llm_model_id: 'none', mau, seats: 2, db_gb: 0.4, egress_gb: 4,
        emails_per_month: 500, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
        cache_hit_pct: 0, commercial: true, need_soc2,
      },
      credit: 0,
      months: 12,
    });
  }
}

// Cloudflare Email Service next to another host, to an app on Workers Free and to one on Workers Paid.
for (const [hosting_id, mau, emails_per_month, need_soc2] of [['vercel', 25000, 10000, false], ['cloudflare', 25000, 10000, false], ['cloudflare', 60000, 2500, false], ['cloudflare', 60000, 400000, true]]) {
  cases.push({
    label: `email:cloudflare-email-on-${hosting_id}-${mau / 1000}k-${emails_per_month}`,
    inp: {
      hosting_id, database_id: 'neon', auth_id: 'better-auth', email_id: 'cloudflare-email',
      llm_model_id: 'none', mau, seats: 2, db_gb: 2, egress_gb: 40,
      emails_per_month, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2,
    },
    credit: 0,
    months: 12,
  });
}

// Plans whose fee pays for the first dollars of traffic and compute, below and above that credit.
for (const [hosting_id, mau, seats, egress_gb] of [['railway', 10000, 1, 0], ['railway', 5000, 1, 51], ['railway', 40000, 4, 400], ['flyio', 300000, 4, 0], ['flyio', 300000, 4, 5000]]) {
  cases.push({
    label: `credit:${hosting_id}-${mau / 1000}k-${egress_gb}gb`,
    inp: {
      hosting_id, database_id: 'mongodb-atlas', auth_id: 'better-auth', email_id: 'resend',
      llm_model_id: 'none', mau, seats, db_gb: 12, egress_gb,
      emails_per_month: 500, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2: false,
    },
    credit: 0,
    months: 12,
  });
}

// A free plan for testing only, an auth service with no public price for this size, and one that is free.
for (const [hosting_id, auth_id, mau, seats, commercial] of [['render', 'auth0', 5000, 1, false], ['render', 'auth0', 5000, 4, true], ['render', 'auth0', 60000, 1, true], ['render', 'workos', 150000, 5, true], ['render', 'firebase-auth', 25000, 2, true]]) {
  cases.push({
    label: `new:${hosting_id}-${auth_id}-${mau / 1000}k-${seats}`,
    inp: {
      hosting_id, database_id: 'neon', auth_id, email_id: 'resend',
      llm_model_id: 'none', mau, seats, db_gb: 2, egress_gb: 80,
      emails_per_month: 500, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial, need_soc2: false,
    },
    credit: 0,
    months: 12,
  });
}

// Email plans that allow a few people, stop at a number of emails a day, or bill extra emails.
for (const [email_id, emails_per_month, seats] of [['resend', 50_500, 2], ['sendgrid', 300_000, 2], ['sendgrid', 1_000_000, 3], ['mailgun', 1_200, 1], ['mailgun', 1_201, 1], ['mailgun', 300_000, 5], ['postmark', 60_000, 5], ['cloudflare-email', 100_000, 2]]) {
  cases.push({
    label: `email:${email_id}-${emails_per_month}-${seats}`,
    inp: {
      hosting_id: 'cloudflare', database_id: 'neon', auth_id: 'better-auth', email_id,
      llm_model_id: 'none', mau: 20000, seats, db_gb: 1, egress_gb: 5,
      emails_per_month, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2: false,
    },
    credit: 0,
    months: 12,
  });
}

// Database servers by memory: sold as an add-on, by the hour, as separate plans, and not at all.
for (const [database_id, db_memory_gb, need_soc2] of [['supabase', 8, true], ['neon', 16, false], ['neon', 2, true], ['mongodb-atlas', 3, false], ['mongodb-atlas', 64, false], ['turso', 32, false], ['planetscale', 0.5, false], ['planetscale', 16, true], ['render-postgres', 0, false], ['render-postgres', 8, true], ['digitalocean-postgres', 0, false], ['digitalocean-postgres', 8, true], ['amazon-rds', 0, false], ['amazon-rds', 8, true], ['google-cloud-sql', 0, false], ['google-cloud-sql', 16, true]]) {
  cases.push({
    label: `server:${database_id}-${db_memory_gb}gb`,
    inp: {
      hosting_id: 'cloudflare', database_id, auth_id: 'supabase-auth', email_id: 'resend',
      llm_model_id: 'none', mau: 20000, seats: 1, db_gb: 6, db_memory_gb, egress_gb: 100,
      emails_per_month: 500, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2,
    },
    credit: 0,
    months: 12,
  });
}

// Services that share a fee, swaps that only pay together, and swaps too small or too costly to suggest.
for (const [hosting_id, database_id, auth_id, mau, seats, egress_gb, need_soc2] of [
  ['render', 'render-postgres', 'better-auth', 5000, 3, 60, false],
  ['render', 'render-postgres', 'clerk', 25000, 1, 300, true],
  ['render', 'render-postgres', 'supabase-auth', 8000, 1, 20, true],
  ['cloudflare', 'supabase', 'supabase-auth', 60000, 3, 60, false],
  ['cloudflare', 'supabase', 'supabase-auth', 10000, 3, 60, true],
  ['netlify', 'planetscale', 'better-auth', 25000, 3, 200, false],
  ['digitalocean', 'neon', 'better-auth', 12000, 1, 1700, false],
  ['heroku', 'heroku-postgres', 'better-auth', 25000, 3, 200, false],
  ['heroku', 'heroku-postgres', 'clerk', 300000, 5, 2500, true],
]) {
  cases.push({
    label: `swap:${hosting_id}-${database_id}-${auth_id}-${mau / 1000}k${need_soc2 ? '-soc2' : ''}`,
    inp: {
      hosting_id, database_id, auth_id, email_id: 'aws-ses',
      llm_model_id: 'none', mau, seats, db_gb: 2, db_memory_gb: 0, egress_gb,
      emails_per_month: 4000, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2,
    },
    credit: 0,
    months: 12,
  });
}

// Hosts that bill requests, at more and fewer requests per user than the default 100.
for (const [hosting_id, requests_per_user, mau] of [['vercel', 1000, 25000], ['vercel', 20, 25000], ['netlify', 350, 12300], ['netlify', 7, 3300], ['cloudflare', 1500, 40000], ['cloudflare', 5000, 250000], ['vercel', 1000, 55800], ['railway', 1000, 25000]]) {
  cases.push({
    label: `requests:${hosting_id}-${requests_per_user}`,
    inp: {
      hosting_id, database_id: 'neon', auth_id: 'better-auth', email_id: 'resend',
      llm_model_id: 'none', mau, requests_per_user, seats: 2, db_gb: 2, egress_gb: 60,
      emails_per_month: 500, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2: false,
    },
    credit: 0,
    months: 12,
  });
}

// Warnings that depend on what caused the bigger plan, and swaps that prefer the same database engine.
for (const [hosting_id, database_id, mau, egress_gb] of [['vercel', 'neon', 5000, 1500], ['vercel', 'planetscale', 25000, 200], ['digitalocean', 'planetscale', 1000, 1700], ['digitalocean', 'turso', 60000, 1700], ['netlify', 'mongodb-atlas', 100000, 0], ['netlify', 'supabase', 1000, 301]]) {
  cases.push({
    label: `reason:${hosting_id}-${mau}-${egress_gb}`,
    inp: {
      hosting_id, database_id, auth_id: 'better-auth', email_id: 'resend',
      llm_model_id: 'none', mau, seats: 1, db_gb: 2, egress_gb,
      emails_per_month: 500, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2: false,
    },
    credit: 0,
    months: 12,
  });
}

// Render hosting and Render Postgres share one workspace; storage comes in steps of 5 GB.
for (const [hosting_id, seats, mau, db_gb] of [['render', 1, 4000, 0.8], ['render', 3, 25000, 5], ['cloudflare', 3, 25000, 5.1], ['netlify', 1, 60000, 21]]) {
  cases.push({
    label: `workspace:${hosting_id}-${seats}-${mau / 1000}k`,
    inp: {
      hosting_id, database_id: 'render-postgres', auth_id: 'better-auth', email_id: 'resend',
      llm_model_id: 'none', mau, seats, db_gb, egress_gb: 60,
      emails_per_month: 500, ai_requests_per_day: 0, avg_input_tokens: 2000, avg_output_tokens: 500,
      cache_hit_pct: 0, commercial: true, need_soc2: false,
    },
    credit: 0,
    months: 12,
  });
}

// Same stack on both sides of an announced price change, plus a cached long-context prompt.
const llmCase = (label, llm_model_id, avg_input_tokens, date) => ({
  label, date, credit: 0, months: 12,
  inp: {
    hosting_id: 'cloudflare', database_id: 'neon', auth_id: 'better-auth', email_id: 'resend',
    llm_model_id, mau: 5000, seats: 1, db_gb: 1, egress_gb: 5,
    emails_per_month: 500, ai_requests_per_day: 1000, avg_input_tokens, avg_output_tokens: 1000,
    cache_hit_pct: 50, commercial: true, need_soc2: false,
  },
});
cases.push(
  llmCase('llm:gemini-before-change', 'google/gemini-3.8-flash', 10000, '2026-12-31'),
  llmCase('llm:gemini-after-change', 'google/gemini-3.8-flash', 10000, '2027-01-01'),
  llmCase('llm:astra-long-cached', 'openai/gpt-6.3-astra', 300000, '2026-12-31'),
);

let failed = 0;
const layerKey = (o) => o.layers.map((l) => `${l.service_id}:${l.selected_tier}:${l.fits}:${l.monthly_usd}`).join('|');
const swapKey = (o) => o.cheaper_alternative.swaps.map((s) => `${s.from_id}>${s.to_id}:${s.savings_usd}${s.joint ? ' joint' : ''}`).join('|');
for (const c of cases) {
  const failedBefore = failed;
  const date = c.date ?? new Date().toISOString().slice(0, 10);
  const rust = runRust(['simulate', '--data', 'data', '--date', date, '--input', JSON.stringify(c.inp), '--credit-usd', String(c.credit), '--credit-months', String(c.months)]);
  const ts = simulateStack(applyScheduledPrices(bundle, date), { db_memory_gb: 0, requests_per_user: 100, ...c.inp }, c.credit, c.months);
  const checks = [
    ['total_monthly_usd', rust.total_monthly_usd, ts.total_monthly_usd],
    ['total_annual_usd', rust.total_annual_usd, ts.total_annual_usd],
    ['alt_monthly_usd', rust.cheaper_alternative.alt_monthly_usd, ts.cheaper_alternative.alt_monthly_usd],
    ['layers', layerKey(rust), layerKey(ts)],
    ['swaps', swapKey(rust), swapKey(ts)],
    ['formulas', rust.layers.map((l) => l.formula).join('|'), ts.layers.map((l) => l.formula).join('|')],
    ['cliffs', rust.cliffs.map((x) => `${x.headline} ${x.detail}`).join('|'), ts.cliffs.map((x) => `${x.headline} ${x.detail}`).join('|')],
    ['expiry_m13', rust.expiry_cliff_24m[12].billed_usd, ts.expiry_cliff_24m[12].billed_usd],
  ];
  for (let i = 0; i < rust.scaling_curve.length; i++) {
    checks.push([`curve[${i}]`, rust.scaling_curve[i].monthly_usd, ts.scaling_curve[i].monthly_usd]);
  }
  for (const [k, rv, tv] of checks) {
    if (rv !== tv) {
      console.error(`MISMATCH ${c.label} ${k}: rust=${rv} ts=${tv}`);
      failed++;
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: ${c.label} ($${rust.total_monthly_usd}/mo, ${rust.cliffs.length} cliffs)`);
}

const profiles = [
  { company_status: 'none', funding_stage: 'bootstrapped', is_student_or_oss: false, category: 'all' },
  { company_status: 'any_registered', funding_stage: 'bootstrapped', is_student_or_oss: false, category: 'all' },
  { company_status: 'any_registered', funding_stage: 'vc_funded', is_student_or_oss: true, category: 'cloud' },
];
for (const prof of profiles) {
  const rust = runRust(['credits', '--data', 'data', '--profile', JSON.stringify(prof)]);
  const ts = evaluateCredits(bundle, prof);
  if (rust.eligible_count !== ts.eligible_count || rust.realistic_total_usd !== ts.realistic_total_usd || rust.headline_total_usd !== ts.headline_total_usd) {
    console.error(`MISMATCH credits ${JSON.stringify(prof)}: rust=${JSON.stringify(rust)} ts=${JSON.stringify(ts)}`);
    failed++;
  }
  console.log(`PARITY OK: credits ${prof.company_status}/${prof.funding_stage}/${prof.category} (eligible=${rust.eligible_count}, realistic=$${rust.realistic_total_usd})`);
}

for (const [customers, users] of [[1, 20], [1, 30000], [3, 100], [4, 250], [10, 20], [16, 1], [30, 10], [31, 10], [40, 300], [50, 20], [100, 7], [100, 1000], [101, 3]]) {
  const rust = runRust(['sso', '--data', 'data', '--customers', String(customers), '--users', String(users)]);
  const failedBefore = failed;
  for (const svc of bundle.services.filter((s) => s.sso)) {
    const [rv, tv] = [rust[svc.id], estimateSso(svc, customers, users) ?? null].map((e) => JSON.stringify(e));
    if (rv !== tv) {
      console.error(`MISMATCH sso ${svc.id} ${customers}x${users}: rust=${rv} ts=${tv}`);
      failed++;
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: sso ${customers} customers x ${users} users`);
}

const GB = [0, 1, 5, 6, 7, 10, 11, 100, 101, 250, 358, 999, 1000, 1001, 10340, 10341, 50000, 51201, 153701, 1000000];
const OPS = [0, 1, 5000, 5001, 50001, 336000, 1000000, 1000001, 2500000, 10000001, 50000001, 300000000];
for (let i = 0; i < 40; i++) {
  const use = { stored_gb: GB[i % GB.length], egress_gb: GB[(i * 7 + 3) % GB.length], writes: OPS[(i * 5) % OPS.length], reads: OPS[(i * 7 + 1) % OPS.length] };
  const rust = runRust(['storage', '--data', 'data', '--stored', String(use.stored_gb), '--egress', String(use.egress_gb), '--writes', String(use.writes), '--reads', String(use.reads)]);
  const failedBefore = failed;
  for (const svc of bundle.storage) {
    const [rv, tv] = [rust[svc.id], estimateStorage(svc, use) ?? null].map((e) => JSON.stringify(e));
    if (rv !== tv) {
      console.error(`MISMATCH storage ${svc.id} ${JSON.stringify(use)}: rust=${rv} ts=${tv}`);
      failed++;
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: storage ${Object.values(use).join(' / ')}`);
}

for (const [sales, price_usd, international_pct, subscription_pct, moving] of [[0, 29, 40, 100, 0], [1, 1, 0, 0, 0], [10, 5, 40, 100, 1], [1, 5, 0, 0, 0], [1, 0.5, 100, 100, 1], [40, 9.99, 33, 50, 1], [100, 29, 40, 100, 0], [100, 29, 40, 100, 1], [37, 27.03, 0, 100, 0], [200, 99, 65, 0, 0], [1000, 19, 12, 88, 1], [2500, 49.5, 100, 7, 0], [100000, 499, 1, 99, 0]]) {
  const rust = runRust(['payments', '--data', 'data', '--sales', String(sales), '--price', String(price_usd), '--international', String(international_pct), '--subscriptions', String(subscription_pct), '--moving', String(moving)]);
  const failedBefore = failed;
  for (const svc of bundle.payments) {
    const [rv, tv] = [rust[svc.id], estimatePayments(svc, { sales, price_usd, international_pct, subscription_pct, moving })].map((e) => JSON.stringify(e));
    if (rv !== tv) {
      console.error(`MISMATCH payments ${svc.id} ${sales}x${price_usd}: rust=${rv} ts=${tv}`);
      failed++;
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: payments ${sales} sales of $${price_usd}`);
}

for (const [projects, mau, db_gb, egress_gb, awake_hours, commercial] of [[1, 500, 0.3, 1, 2, 0], [2, 0, 0, 0, 1, 1], [3, 500, 0.5, 1, 24, 0], [3, 500, 0.3, 1, 24, 1], [5, 1000, 1, 5, 8, 0], [10, 500, 0.3, 1, 2, 0], [10, 500, 0.3, 1, 2, 1], [10, 5000, 5, 20, 24, 1], [20, 500, 1.1, 1, 4, 0], [25, 2000, 0.5, 100, 2, 0], [50, 100, 0.1, 0.5, 1, 1], [100, 500, 0.2, 1, 2, 0], [100, 5000, 10, 100, 24, 1], [13, 500, 0.3, 1, 2, 0], [16, 500, 0.3, 1, 2, 0], [17, 500, 0.3, 1, 2, 0], [26, 300, 0.4, 3, 2, 0], [47, 5000, 0.2, 100, 1, 0], [60, 500, 0.3, 1, 4, 0], [101, 500, 0.2, 40, 2, 0], [101, 5000, 10, 100, 24, 1]]) {
  const rust = runRust(['projects', '--data', 'data', '--count', String(projects), '--mau', String(mau), '--db', String(db_gb), '--egress', String(egress_gb), '--hours', String(awake_hours), '--commercial', String(commercial)]);
  const failedBefore = failed;
  for (const rule of bundle.project_rules) {
    const svc = bundle.services.find((s) => s.id === rule.service_id);
    const [rv, tv] = [rust[svc.id], estimateProjects(svc, rule, { projects, mau, db_gb, egress_gb, awake_hours, commercial }) ?? null].map((e) => JSON.stringify(e));
    if (rv !== tv) {
      console.error(`MISMATCH projects ${svc.id} x${projects}: rust=${rv} ts=${tv}`);
      failed++;
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: ${projects} projects of ${db_gb} GB, awake ${awake_hours} h a day`);
}

for (const [tasks, calls, input_tokens, cached_pct, output_tokens, lite, balanced, max] of [[60, 15, 40000, 85, 600, 0, 8, 0], [200, 1, 6000, 0, 600, 0, 0, 0], [10, 80, 120000, 92, 900, 0, 0, 2], [0, 1, 1, 0, 0, 10, 3, 1], [1, 1, 1, 0, 1, 0, 0, 0], [333, 7, 272000, 50, 1234, 5, 0, 0], [333, 7, 272001, 50, 1234, 5, 0, 0], [1000, 200, 900000, 99, 20000, 1000, 1000, 1000], [31, 13, 100001, 33, 777, 3, 7, 1]]) {
  const rust = runRust(['copilot', '--data', 'data', '--tasks', String(tasks), '--calls', String(calls), '--input', String(input_tokens), '--cached', String(cached_pct), '--output', String(output_tokens), '--lite', String(lite), '--balanced', String(balanced), '--max', String(max)]);
  const failedBefore = failed;
  for (const m of bundle.copilot.models) {
    for (const plan of bundle.copilot.plans) {
      const [rv, tv] = [rust[m.id][plan.id], estimateCopilot(bundle.copilot, m, plan, { tasks, calls, input_tokens, cached_pct, output_tokens, lite, balanced, max }) ?? null].map((e) => JSON.stringify(e));
      if (rv !== tv) {
        console.error(`MISMATCH copilot ${m.id} on ${plan.id}: rust=${rv} ts=${tv}`);
        failed++;
      }
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: Copilot, ${tasks} tasks of ${calls} calls with ${input_tokens} tokens`);
}

for (const use of [
  { runs: 300, jobs: [{ runner: 'actions_linux', per_run: 2, seconds: 25 }, { runner: 'actions_linux', per_run: 1, seconds: 270 }], artifact_mb: 5, kept_days: 90 },
  { runs: 0, jobs: [], artifact_mb: 0, kept_days: 1 },
  { runs: 100_000, jobs: [{ runner: 'actions_macos', per_run: 50, seconds: 21_600 }], artifact_mb: 5000, kept_days: 400 },
  { runs: 777, jobs: [{ runner: 'actions_linux_slim', per_run: 3, seconds: 61 }, { runner: 'actions_windows_arm', per_run: 1, seconds: 59 }, { runner: 'linux_8_core_arm', per_run: 0, seconds: 300 }], artifact_mb: 3.3, kept_days: 7 },
  { runs: 1234, jobs: [{ runner: 'linux_96_core', per_run: 7, seconds: 333 }, { runner: 'windows_4_core_gpu', per_run: 1, seconds: 1 }], artifact_mb: 0.1, kept_days: 33 },
]) {
  const rust = runRust(['actions', '--data', 'data', '--use', JSON.stringify(use)]);
  const failedBefore = failed;
  for (const plan of bundle.github_actions.plans) {
    const [rv, tv] = [rust[plan.id], estimateActions(bundle.github_actions, plan, use) ?? null].map((e) => JSON.stringify(e));
    if (rv !== tv) {
      console.error(`MISMATCH actions on ${plan.id}: rust=${rv} ts=${tv}`);
      failed++;
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: GitHub Actions, ${use.runs} runs of ${use.jobs.length} kinds of jobs`);
}

for (const [requests, kb_per_request, events_per_request, errors] of [[10_000_000, 4, 2, 20_000], [1_000_000, 0.1, 1, 0], [1_000_000, 5, 1, 5000], [1_000_000, 5.001, 1, 5001], [30_000_000, 1.7, 5, 333_333], [0, 0, 0, 0], [987_654_321, 3.3, 6, 25_000_001], [12_345_678, 27.5, 3, 100_001], [1_000_000_000, 100, 20, 100_000_000]]) {
  const rust = runRust(['logs', '--data', 'data', '--requests', String(requests), '--kb', String(kb_per_request), '--events', String(events_per_request), '--errors', String(errors)]);
  const failedBefore = failed;
  for (const rule of bundle.log_costs) {
    const [rv, tv] = [rust[rule.id], estimateLogs(rule, { requests, kb_per_request, events_per_request, errors }) ?? null].map((e) => JSON.stringify(e));
    if (rv !== tv) {
      console.error(`MISMATCH logs ${rule.id}: rust=${rv} ts=${tv}`);
      failed++;
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: logs of ${requests} requests with ${kb_per_request} KB each`);
}

for (const characters of [0, 1, 219_990, 219_991, 1_000_000, 4_000_001, 1_234_567_890]) {
  const failedBefore = failed;
  for (const [characters_per_minute, openai_request, other_language] of [[800, false, false], [333, false, true], [1000, true, false], [777.7, true, true]]) {
    const use = { characters, characters_per_minute, openai_request, other_language };
    const rust = runRust(['speech', '--data', 'data', '--use', JSON.stringify(use)]);
    for (const m of bundle.text_to_speech) {
      const tv = estimateSpeech(m, use) ?? null;
      if (rust[m.id] !== tv) {
        console.error(`MISMATCH text to speech ${m.id}: rust=${rust[m.id]} ts=${tv}`);
        failed++;
      }
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: ${characters} characters to speech`);
}

for (const images of [0, 1, 60, 2850, 2851, 10_000, 1_234_567]) {
  const failedBefore = failed;
  for (const size_k of [1, 2, 4]) {
    for (const batch of [false, true]) {
      const use = { images, size_k, batch };
      const rust = runRust(['images', '--data', 'data', '--use', JSON.stringify(use)]);
      for (const m of bundle.image_generation) {
        const tv = estimateImages(m, use) ?? null;
        if (rust[m.id] !== tv) {
          console.error(`MISMATCH images ${m.id}: rust=${rust[m.id]} ts=${tv}`);
          failed++;
        }
      }
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: ${images} generated images`);
}

for (const tokens_once of [0, 1, 9_302_325, 9_302_326, 50_000_000, 200_000_001, 5e9]) {
  const failedBefore = failed;
  for (const tokens_per_month of [0, 4_500_000, 279_069_767, 279_069_768, 1_234_567_890]) {
    for (const batch of [false, true]) {
      const use = { tokens_once, tokens_per_month, batch };
      const rust = runRust(['embeddings', '--data', 'data', '--use', JSON.stringify(use)]);
      for (const m of bundle.embeddings) {
        const tv = estimateEmbeddings(m, use);
        if (rust[m.id].once_usd !== tv.once_usd || rust[m.id].monthly_usd !== tv.monthly_usd) {
          console.error(`MISMATCH embeddings ${m.id}: rust=${JSON.stringify(rust[m.id])} ts=${JSON.stringify(tv)}`);
          failed++;
        }
      }
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: ${tokens_once} tokens into vectors`);
}

for (const [requests_per_day, input_tokens, output_tokens] of [[1, 1, 0], [1000, 1500, 300], [300, 60_000, 2000], [20_000, 400, 20], [7777, 123_457, 98_765], [10, 512_000, 300], [10, 512_001, 300]]) {
  const failedBefore = failed;
  for (const cache_pct of [0, 33, 50, 90]) {
    const use = { requests_per_day, input_tokens, output_tokens, cache_pct };
    const rust = runRust(['hosted', '--data', 'data', '--use', JSON.stringify(use)]);
    for (const h of bundle.model_hosts) {
      const ts = h.prices.map((p) => estimateHosted(p, use));
      if (JSON.stringify(rust[h.id]) !== JSON.stringify(ts)) {
        console.error(`MISMATCH open models on ${h.id}: rust=${JSON.stringify(rust[h.id])} ts=${JSON.stringify(ts)}`);
        failed++;
      }
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: ${requests_per_day} requests a day on ${bundle.model_hosts.length} hosts of open models`);
}

for (const vectors of [0, 3255, 15_001, 130_209, 999_999, 1_000_000, 12_345_678, 1e9]) {
  const failedBefore = failed;
  for (const [dimensions, text_bytes] of [[384, 0], [768, 1000], [1536, 1000], [3072, 333]]) {
    for (const [searches, new_vectors] of [[0, 0], [100_000, 10_000], [7_654_321, 1_234_567]]) {
      const use = { vectors, dimensions, text_bytes, searches, new_vectors };
      const rust = runRust(['vectors', '--data', 'data', '--use', JSON.stringify(use)]);
      for (const s of bundle.vector_stores) {
        const [a, b] = [JSON.stringify(rust[s.id]), JSON.stringify(estimateVectors(s, use) ?? null)];
        if (a !== b) {
          console.error(`MISMATCH vectors ${s.id} ${JSON.stringify(use)}: rust=${a} ts=${b}`);
          failed++;
        }
      }
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: ${vectors} stored vectors`);
}

for (const [vcpu, memory_gb] of [[1, 1], [1, 2], [2, 4], [2, 16], [4, 8], [8, 16], [16, 32]]) {
  const failedBefore = failed;
  for (const [sessions, minutes, open] of [[0, 10, 1], [7, 1, 1], [1000, 10, 5], [333, 45, 10], [5001, 47, 101], [200, 1441, 3], [123_456, 3, 1], [40, 43_200, 1]]) {
    for (const [cpu_pct, memory_pct] of [[0, 0], [20, 50], [7, 33], [100, 100]]) {
      const use = { sessions, minutes, vcpu, memory_gb, cpu_pct, memory_pct, open };
      const rust = runRust(['sandboxes', '--data', 'data', '--use', JSON.stringify(use)]);
      for (const b of bundle.sandboxes) {
        const [a, c] = [JSON.stringify(rust[b.id]), JSON.stringify(estimateSandbox(b, use) ?? null)];
        if (a !== c) {
          console.error(`MISMATCH sandboxes ${b.id} ${JSON.stringify(use)}: rust=${a} ts=${c}`);
          failed++;
        }
      }
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: sandboxes with ${vcpu} vCPU and ${memory_gb} GB`);
}

for (const [tasks, steps, start_tokens, result_tokens, output_tokens] of [[0, 5, 1000, 100, 10], [1, 1, 1, 0, 0], [300, 40, 12_000, 2000, 500], [500, 15, 3000, 6000, 500], [3, 200, 15_000, 2500, 600], [1_000_000, 2, 272_000, 1, 0], [77_777, 500, 999, 1234, 56], [12, 0, 500, 500, 500]]) {
  const failedBefore = failed;
  for (const cached of [true, false]) {
    const use = { tasks, steps, start_tokens, result_tokens, output_tokens, cached };
    const rust = runRust(['agents', '--data', 'data', '--use', JSON.stringify(use)]);
    for (const m of [...bundle.models, ...bundle.older_models]) {
      const ts = estimateAgent(m, use);
      const off = Object.keys(ts).filter((key) => (typeof ts[key] === 'number' ? Math.abs(ts[key] - rust[m.id][key]) > 1e-9 : ts[key] !== rust[m.id][key]));
      if (off.length > 0) {
        console.error(`MISMATCH agents ${m.id} ${JSON.stringify(use)} in ${off}: rust=${JSON.stringify(rust[m.id])} ts=${JSON.stringify(ts)}`);
        failed++;
      }
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: ${tasks} agent tasks of ${steps} calls`);
}

for (const memory_gb of [0.25, 0.5, 1, 2, 4, 8, 16, 30, 64]) {
  const failedBefore = failed;
  for (const [containers, cpu, egress_gb, people, soc2] of [[1, 0, 0, 1, false], [1, 0.1, 100, 2, false], [2, 0.25, 777, 3, true], [3, 0.1, 30, 1, false], [10, 1, 2500, 4, false], [11, 0.33, 12_345.6, 25, true], [1, 0.1, 30.5, 26, false], [26, 0, 5, 1, false]]) {
    const use = { memory_gb, containers, cpu, egress_gb, people, soc2 };
    const rust = runRust(['apps', '--data', 'data', '--use', JSON.stringify(use)]);
    for (const h of bundle.app_hosts) {
      const [a, b] = [JSON.stringify(rust[h.id]), JSON.stringify(estimateApp(h, use) ?? null)];
      if (a !== b) {
        console.error(`MISMATCH apps ${h.id} ${JSON.stringify(use)}: rust=${a} ts=${b}`);
        failed++;
      }
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: apps with ${memory_gb} GB of memory`);
}

{
  const failedBefore = failed;
  const loads = [[1, 0, false, 0, 0], [1, 0, true, 100, 10], [4, 100, false, 3172.5, 0], [2, 50, true, 12_345.6, 777], [8, 500, false, 1073.75, 9999], [1, 0, false, 60_000.01, 0]];
  const needs = ['usa', 'europe', 'asia', 'other', ''].flatMap((area) => [0.5, 1, 2, 4, 7, 8, 16, 20, 32, 64, 100, 300, 1000].flatMap((memory_gb) =>
    loads.map(([vcpus, disk_gb, dedicated, out_gb, in_gb]) => ({ area, memory_gb, vcpus, disk_gb, dedicated, out_gb, in_gb }))));
  runRust(['servers', '--data', 'data', '--use', JSON.stringify(needs)]).forEach((rust, i) => {
    for (const l of bundle.server_lists) {
      const [a, b] = [JSON.stringify(rust[l.id]), JSON.stringify(estimateServer(l, needs[i]) ?? null)];
      if (a !== b) {
        console.error(`MISMATCH servers ${l.id} ${JSON.stringify(needs[i])}: rust=${a} ts=${b}`);
        failed++;
      }
    }
  });
  if (failed === failedBefore) console.log(`PARITY OK: ${needs.length} needs on ${bundle.server_lists.length} server lists`);
}

{
  const failedBefore = failed;
  for (const people of [1, 2, 7, 50, 51, 101, 151, 201]) {
    for (const [budget_usd, yearly, sso] of [[0, false, false], [16.67, true, false], [20, false, false], [25, true, true], [30, false, true], [124.99, false, false], [100, true, false], [1000, true, true]]) {
      const use = { people, budget_usd, yearly, sso };
      const rust = runRust(['coding', '--data', 'data', '--use', JSON.stringify(use)]);
      for (const t of bundle.coding_plans) {
        const [a, b] = [JSON.stringify(rust[t.id]), JSON.stringify(estimateCoding(t, use) ?? null)];
        if (a !== b) {
          console.error(`MISMATCH coding ${t.id} ${JSON.stringify(use)}: rust=${a} ts=${b}`);
          failed++;
        }
      }
    }
  }
  if (failed === failedBefore) console.log('PARITY OK: plans of coding tools');
}

{
  const failedBefore = failed;
  const uses = [];
  for (const jobs of [0, 1, 999, 10_000, 30_001, 100_000, 333_334, 777_777, 1_000_000, 4_999_999, 12_345_678, 100_000_000]) {
    for (const [steps, seconds] of [[1, 0], [1, 5], [2, 0.3], [3, 5], [7, 61.5], [30, 600]]) uses.push({ jobs, steps, seconds });
  }
  const rust = runRust(['jobs', '--data', 'data', '--use', JSON.stringify(uses)]);
  uses.forEach((use, i) => {
    for (const s of bundle.job_services) {
      const [a, b] = [JSON.stringify(rust[i][s.id]), JSON.stringify(estimateJobs(s, use) ?? null)];
      if (a !== b) {
        console.error(`MISMATCH jobs ${s.id} ${JSON.stringify(use)}: rust=${a} ts=${b}`);
        failed++;
      }
    }
  });
  if (failed === failedBefore) console.log(`PARITY OK: ${uses.length} months of background jobs`);
}

{
  const failedBefore = failed;
  const uses = [];
  for (const bill_usd of [0, 1, 322.22, 322.23, 966.67, 1428.57, 7777.77, 10_000, 10_000.5, 50_000, 80_000, 123_456.78, 250_000, 499_999.99, 1_000_000, 7_654_321]) {
    for (const accounts of [1, 2, 3, 7, 30, 400]) uses.push({ bill_usd, accounts });
  }
  const rust = runRust(['support', '--data', 'data', '--use', JSON.stringify(uses)]);
  uses.forEach((use, i) => {
    for (const v of bundle.support_plans) {
      const [a, b] = [JSON.stringify(rust[i][v.id]), JSON.stringify(v.plans.map((p) => estimateSupport(p, use)))];
      if (a !== b) {
        console.error(`MISMATCH support ${v.id} ${JSON.stringify(use)}: rust=${a} ts=${b}`);
        failed++;
      }
    }
  });
  if (failed === failedBefore) console.log(`PARITY OK: support plans for ${uses.length} bills`);
}

{
  const failedBefore = failed;
  const uses = [];
  for (const [from, until] of [['2027-01-01', '2027-07-01'], ['2023-01-01', '2035-01-01'], ['2027-02-28', '2027-03-01'], ['2028-02-28', '2028-03-01'], ['2026-07-31', '2029-07-31'], ['2027-05-01', '2027-04-01'], ['2027-01-01', '2027-01-01']]) {
    for (const [vcpus, servers] of [[1, 1], [2, 1], [2, 2], [3, 7], [96, 3], [0.5, 1]]) uses.push({ vcpus, servers, from, until });
  }
  const rust = runRust(['old-versions', '--data', 'data', '--use', JSON.stringify(uses)]);
  uses.forEach((use, i) => {
    for (const o of bundle.old_versions) {
      const [a, b] = [JSON.stringify(rust[i][o.id]), JSON.stringify(o.regions.map((r) => o.versions.map((v) => estimateOldVersion(r, v, use))))];
      if (a !== b) {
        console.error(`MISMATCH old versions ${o.id} ${JSON.stringify(use)}: rust=${a} ts=${b}`);
        failed++;
      }
    }
  });
  if (failed === failedBefore) console.log(`PARITY OK: old database versions for ${uses.length} cases`);
}

{
  const failedBefore = failed;
  const uses = [];
  for (const nodes of [1, 3, 100]) {
    for (const memory_gb of [2, 4, 7.5, 33]) {
      for (const vcpus of [1, 2, 4, 9]) {
        for (let flags = 0; flags < 8; flags++) uses.push({ nodes, memory_gb, vcpus, dedicated: (flags & 1) > 0, safe: (flags & 2) > 0, old: (flags & 4) > 0 });
      }
    }
  }
  const rust = runRust(['kubernetes', '--data', 'data', '--use', JSON.stringify(uses)]);
  uses.forEach((use, i) => {
    for (const h of bundle.kubernetes_hosts) {
      const [a, b] = [JSON.stringify(rust[i][h.id]), JSON.stringify(estimateKubernetes(h, use))];
      if (a !== b) {
        console.error(`MISMATCH kubernetes ${h.id} ${JSON.stringify(use)}: rust=${a} ts=${b}`);
        failed++;
      }
    }
  });
  if (failed === failedBefore) console.log(`PARITY OK: Kubernetes for ${uses.length} cases`);
}

{
  const failedBefore = failed;
  const uses = [];
  for (const data_gb of [0.01, 0.0976, 0.25, 0.5, 1, 1.0275, 1.3, 3.5, 4, 7.7, 10, 12, 33.3, 52, 88, 100, 250, 600]) {
    for (const [commands_m, command_kb] of [[0, 1], [0.5, 1], [0.6, 0.2], [50, 1], [262.8, 1], [777.7, 3.2], [10_000, 0.1], [90_000, 12]]) {
      for (const standby of [false, true]) uses.push({ data_gb, commands_m, command_kb, standby });
    }
  }
  const rust = runRust(['redis', '--data', 'data', '--use', JSON.stringify(uses)]);
  uses.forEach((use, i) => {
    for (const h of bundle.redis_hosts) {
      const [a, b] = [JSON.stringify(rust[i][h.id]), JSON.stringify(estimateRedis(h, use))];
      if (a !== b) {
        console.error(`MISMATCH redis ${h.id} ${JSON.stringify(use)}: rust=${a} ts=${b}`);
        failed++;
      }
    }
  });
  if (failed === failedBefore) console.log(`PARITY OK: Redis for ${uses.length} cases`);
}

for (const searches of [0, 1, 250, 999, 1000, 1428, 1429, 2501, 5000, 7777, 10_000, 45_678, 50_000, 100_000, 300_001, 777_777, 1_000_000, 9_999_999]) {
  const failedBefore = failed;
  const rust = runRust(['searches', '--data', 'data', '--use', JSON.stringify({ searches })]);
  for (const api of bundle.search_apis) {
    const [a, b] = [JSON.stringify(rust[api.id]), JSON.stringify(estimateSearch(api, { searches }) ?? null)];
    if (a !== b) {
      console.error(`MISMATCH searches ${api.id} ${searches}: rust=${a} ts=${b}`);
      failed++;
    }
  }
  if (failed === failedBefore) console.log(`PARITY OK: ${searches} web searches`);
}

for (const hours of [0, 0.5, 100, 107, 107.1, 8333.3, 8334, 50_000, 123_456.7]) {
  for (const mode of ['recorded', 'live']) {
    const failedBefore = failed;
    for (const [speaker_labels, timestamps, translate] of [[false, 'none', false], [true, 'none', false], [false, 'segment', false], [true, 'word', false], [false, 'word', true], [true, 'none', true], [false, 'segment', true]]) {
      const use = { mode, hours, speaker_labels, timestamps, translate };
      const rust = runRust(['transcription', '--data', 'data', '--use', JSON.stringify(use)]);
      for (const m of bundle.transcription) {
        const tv = estimateTranscription(m, use) ?? null;
        if (rust[m.id] !== tv) {
          console.error(`MISMATCH speech to text ${m.id}: rust=${rust[m.id]} ts=${tv}`);
          failed++;
        }
      }
    }
    if (failed === failedBefore) console.log(`PARITY OK: ${hours} hours of ${mode} audio to text`);
  }
}

fs.rmSync(tmpDir, { recursive: true, force: true });
if (failed > 0) process.exit(1);
console.log('ALL PARITY CHECKS PASSED.');
