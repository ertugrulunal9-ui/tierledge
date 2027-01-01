import { usd } from './display';
import { estimateLayer, REQUESTS_PER_USER } from './pricing';
import { estimateProjects } from './projectPricing';
import type { Dataset, ProjectEstimate, ProjectRule, ProjectUse, Service, StackInput } from './types';

export const PROJECT_START: ProjectUse = { projects: 10, mau: 500, db_gb: 0.3, egress_gb: 1, awake_hours: 2, commercial: 0 };
export const PROJECT_LIMITS = { projects: 100, mau: 5000, db_gb: 10, egress_gb: 100 };
/** Hours a day a project is awake, as the page offers them. */
export const AWAKE: [number, string][] = [
  [1, '1 hour a day'],
  [2, '2 hours a day'],
  [4, '4 hours a day'],
  [8, '8 hours a day'],
  [24, 'Always'],
];

type Projects = Pick<Dataset, 'services' | 'project_rules'>;
export type ProjectKind = 'database' | 'hosting';

export interface ProjectRow {
  svc: Service;
  rule: ProjectRule;
  est: ProjectEstimate | undefined;
}

export const projectRule = (ds: Projects, id: string): ProjectRule | undefined => ds.project_rules.find((r) => r.service_id === id);

/** Every host or database with a known rule, cheapest first. The ones that cannot take the projects come last. */
export const rankProjects = (ds: Projects, kind: ProjectKind, use: ProjectUse): ProjectRow[] =>
  ds.project_rules
    .map((rule) => ({ rule, svc: ds.services.find((s) => s.id === rule.service_id)! }))
    .filter((r) => r.svc.category === kind)
    .map((r) => ({ ...r, est: estimateProjects(r.svc, r.rule, use) }))
    .sort((a, b) => (a.est?.monthly_usd ?? Infinity) - (b.est?.monthly_usd ?? Infinity) || a.svc.name.localeCompare(b.svc.name));

/** The names that share the lowest price. */
export function cheapestOf(rows: ProjectRow[]): { names: string[]; monthly_usd: number } {
  const low = rows[0].est!.monthly_usd;
  return { names: rows.filter((r) => r.est?.monthly_usd === low).map((r) => plainName(r.svc)), monthly_usd: low };
}

/** "Supabase" for "Supabase (Postgres)". */
export const plainName = (svc: Service): string => svc.name.replace(/ \(.*\)$/, '');

/**
 * The same data and users in one database, as a single project of the summed size. It is awake whenever one of the apps is.
 * The rules hold the small sizes only. When it outgrows them, the service's own price table takes over.
 */
export function inOneDatabase(ds: Pick<Dataset, 'services'>, row: ProjectRow, use: ProjectUse): { plan: string; monthly_usd: number } | undefined {
  const [mau, db_gb] = [use.mau * use.projects, use.db_gb * use.projects];
  const small = estimateProjects(row.svc, row.rule, { ...use, projects: 1, mau, db_gb, awake_hours: Math.min(24, use.awake_hours * use.projects) });
  if (small) return small;
  const inp: StackInput = {
    hosting_id: '', database_id: row.svc.id, auth_id: '', email_id: '', llm_model_id: '', mau, seats: 1, db_gb, db_memory_gb: 0,
    requests_per_user: REQUESTS_PER_USER, egress_gb: 0, emails_per_month: 0, ai_requests_per_day: 0, avg_input_tokens: 0, avg_output_tokens: 0,
    cache_hit_pct: 0, commercial: use.commercial > 0, need_soc2: false,
  };
  const est = estimateLayer(ds, row.svc, inp);
  return est.fits ? { plan: est.selected_tier, monthly_usd: est.monthly_usd } : undefined;
}

/** "10 projects with 500 users, 0.3 GB of data and 1 GB of traffic a month each, awake about 2 hours a day." */
export function describeProjects(use: ProjectUse): string {
  const n = use.projects;
  const each = n === 1 ? '' : ' each';
  const users = `${use.mau.toLocaleString('en-US')} ${use.mau === 1 ? 'user' : 'users'}`;
  const awake = use.awake_hours >= 24 ? 'never asleep' : `awake about ${use.awake_hours} ${use.awake_hours === 1 ? 'hour' : 'hours'} a day`;
  return `${n} ${n === 1 ? 'project' : 'projects'} with ${users}, ${use.db_gb} GB of data and ${use.egress_gb} GB of traffic a month${each}, ${awake}. ${use.commercial > 0 ? 'At least one makes money.' : 'None makes money.'}`;
}

/** What the browser and the server print in each row. */
export function projectCells(ds: Pick<Dataset, 'services'>, row: ProjectRow, use: ProjectUse): { plan: string; detail: string; price: string; next: string; shared: string } {
  if (!row.est) return { plan: 'No plan fits', detail: noFit(row, use), price: '—', next: '', shared: '' };
  const est = row.est;
  const more = estimateProjects(row.svc, row.rule, { ...use, projects: use.projects + 1 });
  const step = more && Math.round((more.monthly_usd - est.monthly_usd) * 100) / 100;
  const plans = est.tier_ids.map((id) => row.rule.plans.find((p) => p.tier_id === id)!);
  const notes = [...new Set(plans.map((p) => p.note).filter(Boolean))].join(' ');
  // "Pro. $15.00 once + ..." instead of "Pro. Pro $15.00 once + ...", and nothing to add up on a free plan.
  const formula = est.formula.replace(`${est.plan} $`, '$');
  const most = plans[0].max_projects;
  const room = est.monthly_usd === 0 && most > 0 ? `Up to ${most} ${most === 1 ? 'project' : 'projects'}.` : '';
  const one = row.svc.category === 'database' && use.projects > 1 ? inOneDatabase(ds, row, use) : undefined;
  return {
    plan: est.plan,
    detail: [est.monthly_usd === 0 || formula === usd(est.monthly_usd) ? room : `${formula}.`, notes].filter(Boolean).join(' '),
    price: usd(est.monthly_usd),
    next: step === undefined ? 'over the limit' : step <= 0 ? 'nothing' : `+${usd(step)}`,
    shared: one ? usd(one.monthly_usd) : row.svc.category === 'database' && use.projects > 1 ? 'does not fit' : '',
  };
}

function noFit(row: ProjectRow, use: ProjectUse): string {
  const most = Math.max(...row.rule.plans.map((p) => (p.max_projects === 0 ? Infinity : p.max_projects)));
  return use.projects > most && row.rule.plans.every((p) => p.billing !== 'server') ? `The plans we price stop at ${most} projects.` : 'Your numbers are above every plan we price here.';
}
