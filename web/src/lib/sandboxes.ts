import type { NumberField } from '../scripts/numberInputs';
import { listNames, rate, usd } from './display';
import { estimateSandbox, sandboxesOpen, sandboxMeters, sandboxSize } from './toolPricing';
import type { Dataset, Sandbox, SandboxEstimate, SandboxPlan, SandboxUse } from './types';

type Data = Pick<Dataset, 'sandboxes'>;

/** The calculator's state. `cpu` is the part of the time in which the CPU works, `used` the part of the memory in use, both in percent. */
export type SandboxState = Record<'runs' | 'minutes' | 'vcpu' | 'memory' | 'cpu' | 'used' | 'open', number>;
export const SANDBOX_FIELDS: NumberField<keyof SandboxState>[] = (['runs', 'minutes', 'vcpu', 'memory', 'cpu', 'used', 'open'] as const).map((key) => ({ key, id: `sb-${key}`, param: key }));
export const MAX_RUNS = 10_000_000;
/** A month of 30 days. */
export const MAX_MINUTES = 43_200;
export const VCPUS = [1, 2, 4, 8, 16];
export const MEMORY_GB = [1, 2, 4, 8, 16, 32];

export const SANDBOX_EXAMPLES: { id: string; label: string; state: SandboxState }[] = [
  { id: 'start', label: '1,000 short runs', state: { runs: 1_000, minutes: 10, vcpu: 2, memory: 4, cpu: 20, used: 50, open: 5 } },
  { id: 'coding', label: 'Coding agent', state: { runs: 500, minutes: 60, vcpu: 4, memory: 8, cpu: 15, used: 40, open: 20 } },
  { id: 'chat', label: 'Code in a chat', state: { runs: 50_000, minutes: 2, vcpu: 1, memory: 2, cpu: 20, used: 50, open: 20 } },
  { id: 'long', label: 'Long research', state: { runs: 300, minutes: 240, vcpu: 2, memory: 4, cpu: 5, used: 40, open: 10 } },
  { id: 'tests', label: 'Test runs', state: { runs: 5_000, minutes: 10, vcpu: 4, memory: 8, cpu: 80, used: 60, open: 30 } },
];

export const sandboxUse = (s: SandboxState): SandboxUse => ({ sessions: s.runs, minutes: s.minutes, vcpu: s.vcpu, memory_gb: s.memory, cpu_pct: s.cpu, memory_pct: s.used, open: s.open });

export interface SandboxRow {
  box: Sandbox;
  /** Undefined when no plan takes the runs. */
  est?: SandboxEstimate;
}

/** Machines you start yourself, cheapest first. Vendors without a plan for the runs come last. Tools inside a model API are left out. */
export const rankSandboxes = (ds: Data, s: SandboxState): SandboxRow[] =>
  ds.sandboxes
    .filter((box) => !box.only_with)
    .map((box) => ({ box, est: estimateSandbox(box, sandboxUse(s)) }))
    .sort((a, b) => Number(!a.est) - Number(!b.est) || (a.est?.monthly_usd ?? 0) - (b.est?.monthly_usd ?? 0) || Number(tiny(a, s)) - Number(tiny(b, s)) || a.box.name.localeCompare(b.box.name));

const count = (n: number) => n.toLocaleString('en-US');
/** "45 minutes", "1 hour", "24 hours". */
export const duration = (minutes: number): string => (minutes < 60 ? `${minutes} minutes` : minutes === 60 ? '1 hour' : `${count(minutes / 60)} hours`);
const atOnce = (p: SandboxPlan): string => (p.max_open !== null ? count(p.max_open) : p.pool_vcpu !== null ? `${count(p.pool_vcpu)} vCPU` : '');

/** What to show where no plan takes the runs. */
export function doesNotFit(box: Sandbox, s: SandboxState): string {
  const use = sandboxUse(s);
  const bigEnough = box.plans.filter((p) => {
    const size = sandboxSize(p, use);
    return size && (size.vcpu ?? 0) <= (p.max_vcpu ?? Infinity) && size.memory_gb <= (p.max_memory_gb ?? Infinity);
  });
  if (bigEnough.length === 0) {
    if (box.size_unconfirmed) return 'Not confirmed at this size';
    const last = box.plans[box.plans.length - 1];
    const biggest = last.sizes[last.sizes.length - 1];
    return `Up to ${biggest?.vcpu ?? last.max_vcpu} vCPU and ${biggest?.memory_gb ?? last.max_memory_gb} GB`;
  }
  const longest = Math.max(...bigEnough.map((p) => p.max_minutes ?? Infinity));
  if (s.minutes > longest) return `Runs up to ${duration(longest)}`;
  const top = bigEnough[bigEnough.length - 1];
  const size = sandboxSize(top, use)!;
  const open = sandboxesOpen(use);
  const limit = open > (top.max_open ?? Infinity) ? atOnce(top) : open * (size.vcpu ?? 0) > (top.pool_vcpu ?? Infinity) ? `${count(top.pool_vcpu!)} vCPU` : `${count(top.pool_memory_gb!)} GB`;
  return `Up to ${limit} at a time${box.open_scope ? ` ${box.open_scope}` : ''}`;
}

/** Usage that rounds to nothing, on a plan that includes none. */
const tiny = ({ box, est }: SandboxRow, s: SandboxState): boolean => {
  if (!est) return false;
  const p = box.plans.find((x) => x.name === est.plan)!;
  return s.runs > 0 && est.monthly_usd === 0 && !p.hard_stop && p.credit_usd === 0 && Object.values(p.included).every((n) => n === 0);
};

export function sandboxCells(r: SandboxRow, s: SandboxState): { month: string; hour: string; plan: string; detail: string } {
  const { box, est } = r;
  if (!est) return { month: doesNotFit(box, s), hour: '', plan: '', detail: box.note };
  const bigger = est.vcpu !== null && (est.vcpu > s.vcpu || est.memory_gb > s.memory) ? `The next size up: ${est.vcpu} vCPU and ${est.memory_gb} GB` : '';
  return { month: tiny(r, s) ? 'under $0.01' : usd(est.monthly_usd), hour: rate(est.hour_usd), plan: est.plan, detail: [est.formula, bigger, box.note].filter(Boolean).join('. ') };
}

/** One sentence about the cheapest vendors. */
export function sandboxHeadline(rows: SandboxRow[], s: SandboxState): string {
  const fits = rows.filter((r) => r.est);
  const hours = (s.runs * s.minutes) / 60;
  const total = hours < 10 ? hours.toLocaleString('en-US', { maximumFractionDigits: 1 }) : count(Math.round(hours));
  const what = `${count(s.runs)} run${s.runs === 1 ? '' : 's'} of ${count(s.minutes)} minute${s.minutes === 1 ? '' : 's'}${hours < 1 ? '' : ` (${total} hour${total === '1' ? '' : 's'})`} with ${s.vcpu} vCPU and ${s.memory} GB`;
  if (fits.length === 0) return `No vendor in this list has a price for ${what}.`;
  const say = (r: SandboxRow) => {
    const { month } = sandboxCells(r, s);
    const same = fits.filter((x) => sandboxCells(x, s).month === month).map((x) => x.box.name);
    return `${month === '$0.00' ? 'nothing' : month === 'under $0.01' ? 'less than a cent' : month} on ${same.length > 3 ? `${same.length} of the products below` : listNames(same)}`;
  };
  const next = fits.find((r) => sandboxCells(r, s).month !== sandboxCells(fits[0], s).month);
  return `${what} cost${s.runs === 1 ? 's' : ''} ${say(fits[0])}${next ? ` or ${say(next)}` : ''}.${openNote(s)}`;
}

/** Said after the headline when the runs of a month cannot all fit one after another. */
function openNote(s: SandboxState): string {
  const open = sandboxesOpen(sandboxUse(s));
  return open > s.open ? ` So many hours need at least ${count(open)} sandboxes at the same time, and the plans are chosen for that.` : '';
}

/** What the vendor's meter counts. */
export function billedFor(box: Sandbox): string {
  if (box.plans.some((p) => p.sizes.some((size) => size.usd_per_hour !== null))) return box.only_with ? 'One price an hour' : 'One price an hour, or the CPU alone';
  if (box.cpu.kept_share === 1) return 'The whole size';
  if (box.cpu.kept_share > 0) return 'A base size, and what it uses above that';
  return box.memory.kept_share === 1 ? 'The CPU at work, and all of the memory' : 'What the program uses';
}

/** One value when all plans agree, otherwise one for each plan. */
function byPlan(box: Sandbox, value: (p: SandboxPlan) => string): string {
  const values = box.plans.map(value);
  if (values.every((v) => v === values[0])) return values[0] || '–';
  return box.plans.filter((p, i) => value(p) && values.indexOf(value(p)) === i).map((p) => `${value(p)} on ${p.name}`).join(', ');
}
export const longestRun = (box: Sandbox): string => byPlan(box, (p) => (p.max_minutes === null ? '' : duration(p.max_minutes)));
export const openAtOnce = (box: Sandbox): string => byPlan(box, atOnce) + (box.open_scope ? `, ${box.open_scope}` : '');

/** Hours of one sandbox a month that a plan without a fee includes. 0 when it includes none or has no such size. */
export function freeHours(box: Sandbox, s: Pick<SandboxState, 'vcpu' | 'memory' | 'cpu' | 'used'>): number {
  const use = sandboxUse({ ...s, runs: 1, minutes: 1, open: 1 });
  const hours = box.plans
    .filter((p) => p.base_usd === 0)
    .map((p) => {
      const size = sandboxSize(p, use);
      if (!size || (size.vcpu ?? 0) > (p.max_vcpu ?? Infinity) || size.memory_gb > (p.max_memory_gb ?? Infinity)) return 0;
      const meters = sandboxMeters(box, p, size, use).filter(([, each, , price]) => each * price > 0);
      if (p.credit_usd > 0) return p.credit_usd / meters.reduce((sum, [, each, , price]) => sum + each * price, 0);
      return Math.min(...meters.map(([, each, included]) => included / each));
    });
  return Math.floor(Math.max(0, ...hours));
}
