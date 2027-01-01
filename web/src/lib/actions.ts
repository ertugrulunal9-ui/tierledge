import { usd } from './display';
import type { NumberField } from '../scripts/numberInputs';
import { estimateActions } from './toolPricing';
import type { ActionsEstimate, ActionsPlan, ActionsRules, ActionsRunner, ActionsUse } from './types';

export const count = (n: number): string => n.toLocaleString('en-US');

/** The calculator's state. Every value is a number, `plan` and `r1` to `r3` are places in the lists of the record. */
export type ActionsState = Record<'plan' | 'runs' | 'n1' | 's1' | 'r1' | 'n2' | 's2' | 'r2' | 'n3' | 's3' | 'r3' | 'mb' | 'days', number>;
export const JOB_ROWS = [
  { n: 'n1', s: 's1', r: 'r1', label: 'Quick checks' },
  { n: 'n2', s: 's2', r: 'r2', label: 'Tests and builds' },
  { n: 'n3', s: 's3', r: 'r3', label: 'One more kind' },
] as const;
export const ACTIONS_FIELDS: NumberField<keyof ActionsState>[] = (['plan', 'runs', ...JOB_ROWS.flatMap((j) => [j.n, j.s, j.r]), 'mb', 'days'] as const).map((key) => ({ key, id: `ga-${key}`, param: key }));
export const ACTIONS_LIMITS = { runs: 1_000_000, jobs: 500, seconds: 21_600, mb: 100_000 };

/** Example months. `jobs` are the number in one run, their seconds and the runner. */
const EXAMPLES = [
  { id: 'web', label: 'Web app', plan: 'free', runs: 300, jobs: [[2, 25, 'actions_linux'], [1, 270, 'actions_linux'], [0, 600, 'actions_macos']], mb: 5, days: 90 },
  { id: 'ios', label: 'iPhone app', plan: 'free', runs: 60, jobs: [[1, 25, 'actions_linux'], [1, 200, 'actions_linux'], [1, 720, 'actions_macos']], mb: 60, days: 90 },
  { id: 'team', label: 'Team of ten', plan: 'team', runs: 2000, jobs: [[4, 40, 'actions_linux'], [3, 380, 'actions_linux'], [0, 600, 'actions_macos']], mb: 20, days: 90 },
] as const;

export function actionsExamples(rules: ActionsRules): { id: string; label: string; state: ActionsState }[] {
  const runner = (id: string) => rules.runners.findIndex((r) => r.id === id);
  return EXAMPLES.map(({ id, label, plan, runs, jobs: [a, b, c], mb, days }) => ({
    id,
    label,
    state: { plan: rules.plans.findIndex((p) => p.id === plan), runs, n1: a[0], s1: a[1], r1: runner(a[2]), n2: b[0], s2: b[1], r2: runner(b[2]), n3: c[0], s3: c[1], r3: runner(c[2]), mb, days },
  }));
}

/** GitHub stops a job at its runner's limit, so longer ones are priced up to it. */
export const actionsUse = (rules: ActionsRules, s: ActionsState): ActionsUse => ({
  runs: s.runs,
  jobs: JOB_ROWS.map((j) => ({ runner: rules.runners[s[j.r]], per_run: s[j.n], seconds: s[j.s] })).filter((j) => j.per_run > 0).map((j) => ({ ...j, runner: j.runner.id, seconds: Math.min(j.seconds, j.runner.max_minutes * 60) })),
  artifact_mb: s.mb,
  kept_days: s.days,
});

/** Whole minutes an amount of money buys. */
export const minutesFor = (dollars: number, r: ActionsRunner): number => Math.floor(dollars / r.usd_per_minute + 1e-6);
const size = (mb: number): string => (mb < 1024 ? `${count(mb)} MB` : `${count(Math.round((mb / 1024) * 10) / 10)} GB`);
const minutes = (n: number): string => `${count(n)} minute${n === 1 ? '' : 's'}`;

export interface ActionsBill {
  headline: string;
  notes: string[];
  warnings: string[];
  plans: { plan: ActionsPlan; own: boolean; compute: string; storage: string; total: string }[];
  /** The month as typed, then one change at a time. Empty when nothing would help. */
  changes: { what: string; detail: string; minutes: string; compute: string; total: string }[];
}

/** One change at a time that lowers what GitHub counts. */
function changedUses(rules: ActionsRules, u: ActionsUse): { what: string; detail: string; use: ActionsUse }[] {
  const out: { what: string; detail: string; use: ActionsUse }[] = [];
  const runner = (id: string) => rules.runners.find((r) => r.id === id)!;
  const groups = [...new Set(u.jobs.map((j) => j.runner))].map((id) => {
    const jobs = u.jobs.filter((j) => j.runner === id);
    const [before, seconds] = [jobs.reduce((n, j) => n + j.per_run, 0), jobs.reduce((n, j) => n + j.per_run * j.seconds, 0)];
    return { id, jobs, before, seconds, merge: before > 1 && seconds <= runner(id).max_minutes * 60 };
  });
  const merged = groups.filter((g) => g.merge);
  if (merged.length > 0) {
    out.push({
      what: `One job in place of ${merged.map((g) => `${g.before} on ${runner(g.id).name}`).join(' and ')}`,
      detail: 'The same steps one after another. Only the last minute is rounded up, but a run takes longer.',
      use: { ...u, jobs: groups.flatMap((g) => (g.merge ? [{ runner: g.id, per_run: 1, seconds: g.seconds }] : g.jobs)) },
    });
  }
  const X64 = 'actions_linux';
  const swap = (to: string, seconds: (n: number) => number, which: (n: number) => boolean) => ({ ...u, jobs: u.jobs.map((j) => (j.runner === X64 && which(j.seconds) ? { ...j, runner: to, seconds: seconds(j.seconds) } : j)) });
  if (u.jobs.some((j) => j.runner === X64 && j.seconds <= 120)) {
    out.push({ what: 'Linux jobs of up to 2 minutes on Linux 1-core', detail: 'Counted as twice as slow there. Good for lint and labels, not for Docker builds.', use: swap('actions_linux_slim', (n) => n * 2, (n) => n <= 120) });
  }
  if (u.jobs.some((j) => j.runner === X64)) {
    out.push({ what: 'Linux jobs on arm64', detail: 'Counted as equally fast. Your tools need arm64 versions.', use: swap('actions_linux_arm', (n) => n, () => true) });
  }
  if (u.artifact_mb > 0 && u.kept_days > 7) out.push({ what: 'Artifacts kept 7 days', detail: 'Set retention-days in the upload step.', use: { ...u, kept_days: 7 } });
  return out;
}

const uncapped = (e: ActionsEstimate): number => e.compute_usd + e.storage_extra_usd;

export function actionsBill(rules: ActionsRules, s: ActionsState): ActionsBill {
  const use = actionsUse(rules, s);
  const plan = rules.plans[s.plan];
  const est = estimateActions(rules, plan, use);
  const runnerOf = (id: string) => rules.runners.find((r) => r.id === id)!;
  const plans = rules.plans.map((p) => {
    const e = estimateActions(rules, p, use);
    return { plan: p, own: p === plan, compute: e ? usd(e.compute_extra_usd) : 'No larger runners', storage: e ? usd(e.storage_extra_usd) : '', total: e ? usd(e.monthly_usd) : 'Not possible' };
  });
  const stopped = JOB_ROWS.filter((j) => s[j.n] > 0 && s[j.s] > rules.runners[s[j.r]].max_minutes * 60).map((j) => rules.runners[s[j.r]]);
  const warnings = [...new Set(stopped)].map((r) => `GitHub stops a job on ${r.name} after ${r.max_minutes} minutes. It is priced up to there.`);
  if (!est) {
    const large = use.jobs.map((j) => runnerOf(j.runner)).find((r) => r.larger)!;
    return { headline: `${large.name} is a larger runner. ${plan.name} does not have those.`, notes: ['They need an organization on GitHub Team or GitHub Enterprise Cloud.'], warnings, plans, changes: [] };
  }
  const notes = [`${minutes(est.billed_minutes)} billed at ${usd(est.compute_usd)}. ${plan.name} includes ${usd(plan.included_usd)}, so ${est.compute_extra_usd > 0 ? `you pay ${usd(est.compute_extra_usd)}` : 'you pay nothing for them'}.`];
  const real = use.jobs.reduce((sum, j) => sum + (use.runs * j.per_run * j.seconds) / 60, 0);
  const realUsd = use.jobs.reduce((sum, j) => sum + ((use.runs * j.per_run * j.seconds) / 60) * runnerOf(j.runner).usd_per_minute, 0);
  if (est.billed_minutes - real >= 1) notes.push(`The jobs run for ${real < 1 ? 'under 1 minute' : minutes(Math.round(real))}. Rounding each one up to a whole minute adds ${usd(est.compute_usd - realUsd)}.`);
  if (est.compute_extra_usd > 0) {
    const day = Math.floor((plan.included_usd / est.compute_usd) * 30);
    notes.push(`At an even pace the included amount is gone ${day < 1 ? 'on the first day' : `after ${day} day${day === 1 ? '' : 's'}`} of 30.${plan === rules.plans[0] ? ' Without a payment method your jobs stop there.' : ''}`);
  }
  if (est.storage_mb > 0) notes.push(`Artifacts take up ${size(est.storage_mb)} once the first ones are ${use.kept_days} day${use.kept_days === 1 ? '' : 's'} old. ${size(plan.storage_mb)} is included${est.storage_extra_usd > 0 ? `, the rest costs ${usd(est.storage_extra_usd)}` : ''}.`);
  const row = (what: string, detail: string, e: ActionsEstimate) => ({ what, detail, minutes: count(e.billed_minutes), compute: usd(e.compute_usd), total: usd(e.monthly_usd) });
  const changes = changedUses(rules, use)
    .map((c) => ({ c, e: estimateActions(rules, plan, c.use)! }))
    .filter(({ e }) => uncapped(e) < uncapped(est) - 0.005)
    .sort((a, b) => a.e.monthly_usd - b.e.monthly_usd || uncapped(a.e) - uncapped(b.e))
    .map(({ c, e }) => row(c.what, c.detail, e));
  return {
    headline: est.monthly_usd > 0 ? `GitHub Actions costs ${usd(est.monthly_usd)} a month on top of ${plan.name}.` : `Nothing to pay: this month fits in ${plan.name}.`,
    notes,
    warnings,
    plans,
    changes: changes.length > 0 ? [row('As you typed it', '', est), ...changes] : [],
  };
}
