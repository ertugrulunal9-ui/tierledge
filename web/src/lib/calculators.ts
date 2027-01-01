import bundle from '../data/bundle.json';

export interface Calculator {
  path: string;
  name: string;
  /** What it answers, for a link in a list. */
  note: string;
}

/** Every page that prices one thing. The menu, the home page, the footer and /calculators/ read this list. */
export const CALCULATOR_GROUPS: { name: string; items: Calculator[] }[] = [
  {
    name: 'AI',
    items: [
      { path: '/llm/', name: 'LLM API prices', note: `${bundle.models.length} models on your own token volume.` },
      { path: '/open-model-pricing/', name: 'Open model prices', note: `Kimi, GLM, Qwen, Llama and gpt-oss on ${bundle.model_hosts.length} hosts.` },
      { path: '/llm/shutdown-dates/', name: 'LLM shutdown dates', note: 'When GPT-4o closes, and what its replacement costs.' },
      { path: '/image-generation-pricing/', name: 'Image generation prices', note: 'What an image costs on GPT Image, Nano Banana and FLUX.' },
      { path: '/speech-to-text-pricing/', name: 'Speech-to-text prices', note: 'What an hour of audio costs, and what replaces whisper-1.' },
      { path: '/text-to-speech-pricing/', name: 'Text-to-speech prices', note: 'What a million characters cost, and where tts-1 code can go.' },
      { path: '/embedding-pricing/', name: 'Embedding prices', note: 'What a million chunks cost on OpenAI, Gemini, Voyage and others.' },
      { path: '/vector-database-pricing/', name: 'Vector database prices', note: 'The same million vectors on Pinecone, S3 Vectors and pgvector.' },
      { path: '/sandbox-pricing/', name: 'AI sandbox prices', note: 'What a machine for agent code costs on E2B, Vercel or Modal.' },
      { path: '/search-api-pricing/', name: 'Web search API prices', note: "What a search costs on Brave, Tavily or Exa, and what replaces Google's API." },
      { path: '/ai-agent-cost/', name: 'AI agent cost', note: 'What a coding or support task costs, call by call, on each model.' },
      { path: '/ai-coding-pricing/', name: 'AI coding tool prices', note: 'Cursor, Claude Code, Codex, Copilot and more, on your budget.' },
      { path: '/github-copilot-credits/', name: 'GitHub Copilot credits', note: 'What they buy, and what a code review costs.' },
    ],
  },
  {
    name: 'Hosting and data',
    items: [
      { path: '/hosting-pricing/', name: 'Hosting pricing', note: 'The same app on Render, Railway, Fly.io, Vercel and six more.' },
      { path: '/vps-pricing/', name: 'VPS pricing', note: `Hetzner, Vultr, Linode and ${bundle.server_lists.length - 3} more, by memory and place.` },
      { path: '/bandwidth/', name: 'Bandwidth pricing', note: 'What 1 TB of traffic costs on each host.' },
      { path: '/postgres-pricing/', name: 'Postgres pricing', note: `Neon, Supabase, Amazon RDS and ${bundle.services.filter((s) => s.database_engine === 'Postgres').length - 3} more, by server size.` },
      { path: '/database-extended-support/', name: 'Old database versions', note: 'What PostgreSQL 14 or MySQL 8.0 costs extra at AWS, Google and Azure.' },
      { path: '/kubernetes-pricing/', name: 'Kubernetes pricing', note: 'EKS, GKE, AKS, DigitalOcean and Linode with all fees of a cluster.' },
      { path: '/redis-pricing/', name: 'Redis and Valkey pricing', note: 'Upstash, Redis Cloud, ElastiCache and more, by data and commands.' },
      { path: '/storage-pricing/', name: 'Object storage pricing', note: `S3, R2 and ${bundle.storage.length - 3} more on your own files and traffic.` },
      { path: '/background-job-pricing/', name: 'Background jobs and cron', note: 'Inngest, Trigger.dev, Temporal, QStash and SQS on your own jobs.' },
      { path: '/log-pricing/', name: 'Log pricing', note: 'Which hosts charge for logs, and what errors cost on Sentry.' },
      { path: '/cloud-support-pricing/', name: 'Cloud support plans', note: 'AWS Business Support+, Google Cloud and Azure for your own bill.' },
      { path: '/github-actions-pricing/', name: 'GitHub Actions minutes', note: 'How many you really get, and what your jobs cost.' },
      { path: '/heroku-migration/', name: 'Heroku migration', note: 'The same dynos and database on other hosts.' },
    ],
  },
  {
    name: 'A smaller bill',
    items: [
      { path: '/price-changes/', name: 'Coming price changes', note: 'New prices and shutdowns by date, with a calendar to subscribe to.' },
      { path: '/free-tiers/', name: 'Free tiers compared', note: "Limits, commercial use and the next plan's price." },
      { path: '/spending-limits/', name: 'Spending limits', note: 'Who stops at your budget and who sends the bill.' },
      { path: '/side-projects/', name: 'Several projects', note: 'Who charges for every project and who for the account.' },
      { path: '/compare/', name: 'Head-to-head comparisons', note: 'Vercel vs Cloudflare, Supabase vs Neon and more.' },
      { path: '/credits/', name: 'Startup credits', note: `${bundle.credits.length} programs and who really qualifies.` },
    ],
  },
  {
    name: 'Users and payments',
    items: [
      { path: '/auth-pricing/', name: 'Auth pricing', note: 'The same users on Clerk, Auth0, Cognito and four more.' },
      { path: '/sso-pricing/', name: 'SSO pricing', note: 'What SAML costs for each business customer.' },
      { path: '/email-pricing/', name: 'Email pricing', note: 'The same emails on Amazon SES, SendGrid, Resend and three more.' },
      { path: '/payment-fees/', name: 'Payment fees', note: 'Lemon Squeezy closes in March. What the others take.' },
    ],
  },
];

export const CALCULATORS: Calculator[] = CALCULATOR_GROUPS.flatMap((g) => g.items);
