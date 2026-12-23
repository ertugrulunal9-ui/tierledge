import type { Dataset, StackInput } from './types';

function readNum(params: URLSearchParams, key: string, fallback: number, min: number, max: number): number {
  const raw = params.get(key);
  if (raw === null) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function validServiceId(ds: Dataset | undefined, id: string | null, category: string, fallback: string): string {
  if (!id) return fallback;
  if (!ds) return id;
  return ds.services.some((s) => s.id === id && s.category === category) ? id : fallback;
}

function validModelId(ds: Dataset | undefined, id: string | null, fallback: string): string {
  if (!id) return fallback;
  if (id === 'none') return 'none';
  if (!ds) return id;
  return ds.models.some((m) => m.id === id) ? id : fallback;
}

export function readStackFromUrl(fallback: StackInput, ds?: Dataset): StackInput {
  const p = new URLSearchParams(window.location.search);
  if (!p.toString()) return { ...fallback };
  return {
    hosting_id: validServiceId(ds, p.get('hosting'), 'hosting', fallback.hosting_id),
    database_id: validServiceId(ds, p.get('db'), 'database', fallback.database_id),
    auth_id: validServiceId(ds, p.get('auth'), 'auth', fallback.auth_id),
    email_id: validServiceId(ds, p.get('email'), 'email', fallback.email_id),
    llm_model_id: validModelId(ds, p.get('llm'), fallback.llm_model_id),
    mau: Math.round(readNum(p, 'mau', fallback.mau, 100, 250000)),
    seats: Math.round(readNum(p, 'seats', fallback.seats, 1, 20)),
    db_gb: readNum(p, 'db_gb', fallback.db_gb, 0.1, 200),
    egress_gb: readNum(p, 'egress_gb', fallback.egress_gb, 1, 5000),
    emails_per_month: Math.round(readNum(p, 'emails', fallback.emails_per_month, 0, 500000)),
    ai_requests_per_day: Math.round(readNum(p, 'ai_req', fallback.ai_requests_per_day, 0, 50000)),
    avg_input_tokens: Math.round(readNum(p, 'in_tok', fallback.avg_input_tokens, 100, 200000)),
    avg_output_tokens: Math.round(readNum(p, 'out_tok', fallback.avg_output_tokens, 50, 20000)),
    cache_hit_pct: Math.round(readNum(p, 'cache', fallback.cache_hit_pct, 0, 90)),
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
  return `/?${p.toString()}`;
}

export function writeStackToUrl(inp: StackInput): string {
  const next = buildStackUrl(inp, inp);
  window.history.replaceState({}, '', next);
  return window.location.href;
}
