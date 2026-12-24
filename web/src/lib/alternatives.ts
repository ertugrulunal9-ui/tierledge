/**
 * Services people actually look to leave. Every other service still appears as a candidate
 * on these pages; a page per service would mostly repeat the same category table.
 */
export const ALTERNATIVE_PAGE_IDS = [
  'vercel', 'netlify', 'railway', 'render', 'flyio', 'digitalocean', 'supabase', 'neon', 'planetscale', 'mongodb-atlas', 'clerk', 'auth0', 'firebase-auth', 'resend', 'postmark',
];

/** Databases are only a drop-in swap for one another when the engine matches. */
export const DATABASE_ENGINE: Record<string, string> = {
  supabase: 'Postgres',
  neon: 'Postgres',
  planetscale: 'Postgres',
  'render-postgres': 'Postgres',
  turso: 'SQLite (libSQL)',
  'mongodb-atlas': 'MongoDB',
};
