import { REQUESTS_PER_USER } from './pricing';
import type { StackData, StackInput } from './types';

export type NumericField =
  | 'mau' | 'requests_per_user' | 'seats' | 'db_gb' | 'egress_gb' | 'emails_per_month'
  | 'ai_requests_per_day' | 'avg_input_tokens' | 'avg_output_tokens' | 'cache_hit_pct';

/** Allowed range per numeric input, shared by the URL reader and the form controls. */
export const LIMITS: Record<NumericField, { min: number; max: number; integer: boolean }> = {
  mau: { min: 100, max: 250000, integer: true },
  requests_per_user: { min: 1, max: 5000, integer: true },
  seats: { min: 1, max: 20, integer: true },
  db_gb: { min: 0.1, max: 200, integer: false },
  egress_gb: { min: 1, max: 5000, integer: false },
  emails_per_month: { min: 0, max: 500000, integer: true },
  ai_requests_per_day: { min: 0, max: 50000, integer: true },
  avg_input_tokens: { min: 100, max: 1000000, integer: true },
  avg_output_tokens: { min: 50, max: 20000, integer: true },
  cache_hit_pct: { min: 0, max: 90, integer: true },
};

/** Database server sizes a user can ask for, in GB of memory. 0 means the smallest plan that fits. */
export const DB_MEMORY_GB = [0, 1, 2, 4, 8, 16, 32];

/** Parses raw text into the allowed range, or undefined when it is not a number. */
export function parseField(field: NumericField, raw: string): number | undefined {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n)) return undefined;
  const { min, max, integer } = LIMITS[field];
  return Math.min(max, Math.max(min, integer ? Math.round(n) : n));
}

function readNum(params: URLSearchParams, key: string, field: NumericField, fallback: StackInput): number {
  return parseField(field, params.get(key) ?? '') ?? fallback[field];
}

function validServiceId(ds: StackData | undefined, id: string | null, category: string, fallback: string): string {
  if (!id) return fallback;
  if (!ds) return id;
  return ds.services.some((s) => s.id === id && s.category === category) ? id : fallback;
}

function validModelId(ds: StackData | undefined, id: string | null, fallback: string): string {
  if (!id) return fallback;
  if (id === 'none') return 'none';
  if (!ds) return id;
  return ds.models.some((m) => m.id === id) ? id : fallback;
}

export function readStackFromUrl(fallback: StackInput, ds?: StackData): StackInput {
  const p = new URLSearchParams(window.location.search);
  if (!p.toString()) return { ...fallback };
  return {
    hosting_id: validServiceId(ds, p.get('hosting'), 'hosting', fallback.hosting_id),
    database_id: validServiceId(ds, p.get('db'), 'database', fallback.database_id),
    auth_id: validServiceId(ds, p.get('auth'), 'auth', fallback.auth_id),
    email_id: validServiceId(ds, p.get('email'), 'email', fallback.email_id),
    llm_model_id: validModelId(ds, p.get('llm'), fallback.llm_model_id),
    mau: readNum(p, 'mau', 'mau', fallback),
    seats: readNum(p, 'seats', 'seats', fallback),
    db_gb: readNum(p, 'db_gb', 'db_gb', fallback),
    db_memory_gb: DB_MEMORY_GB.find((g) => String(g) === p.get('db_mem')) ?? fallback.db_memory_gb,
    requests_per_user: readNum(p, 'rpu', 'requests_per_user', fallback),
    egress_gb: readNum(p, 'egress_gb', 'egress_gb', fallback),
    emails_per_month: readNum(p, 'emails', 'emails_per_month', fallback),
    ai_requests_per_day: readNum(p, 'ai_req', 'ai_requests_per_day', fallback),
    avg_input_tokens: readNum(p, 'in_tok', 'avg_input_tokens', fallback),
    avg_output_tokens: readNum(p, 'out_tok', 'avg_output_tokens', fallback),
    cache_hit_pct: readNum(p, 'cache', 'cache_hit_pct', fallback),
    commercial: p.get('commercial') === null ? fallback.commercial : p.get('commercial') === '1',
    need_soc2: p.get('soc2') === null ? fallback.need_soc2 : p.get('soc2') === '1',
  };
}

export function buildStackUrl(partial: Partial<StackInput>, basePreset: StackInput): string {
  const inp: StackInput = { ...basePreset, ...partial };
  const p = new URLSearchParams({
    hosting: inp.hosting_id,
    db: inp.database_id,
    auth: inp.auth_id,
    email: inp.email_id,
    llm: inp.llm_model_id,
    mau: String(inp.mau),
    seats: String(inp.seats),
    db_gb: String(inp.db_gb),
    egress_gb: String(inp.egress_gb),
    emails: String(inp.emails_per_month),
    ai_req: String(inp.ai_requests_per_day),
    in_tok: String(inp.avg_input_tokens),
    out_tok: String(inp.avg_output_tokens),
    cache: String(inp.cache_hit_pct),
    commercial: inp.commercial ? '1' : '0',
    soc2: inp.need_soc2 ? '1' : '0',
  });
  if (inp.db_memory_gb > 0) p.set('db_mem', String(inp.db_memory_gb));
  if (inp.requests_per_user !== REQUESTS_PER_USER) p.set('rpu', String(inp.requests_per_user));
  return `/?${p.toString()}`;
}

export function writeStackToUrl(inp: StackInput): string {
  const next = buildStackUrl(inp, inp);
  window.history.replaceState({}, '', next);
  return window.location.href;
}
