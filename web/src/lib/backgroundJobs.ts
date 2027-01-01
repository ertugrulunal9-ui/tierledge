import type { NumberField } from '../scripts/numberInputs';
import { listNames, planPrice, rate, usd } from './display';
import { estimateJobs } from './toolPricing';
import type { Dataset, JobEstimate, JobPlan, JobService } from './types';

type Data = Pick<Dataset, 'job_services'>;

/** The calculator's state: jobs a month, saved steps in each, and the seconds its code works. */
export type JobState = Record<'jobs' | 'steps' | 'seconds', number>;
export const JOB_FIELDS: NumberField<keyof JobState>[] = (['jobs', 'steps', 'seconds'] as const).map((key) => ({ key, id: `bj-${key}`, param: key }));
export const MAX_JOBS = 100_000_000;
export const MAX_STEPS = 1_000;
export const MAX_SECONDS = 86_400;

export const JOB_EXAMPLES: { id: string; label: string; state: JobState }[] = [
  { id: 'start', label: '100,000 jobs, 3 steps', state: { jobs: 100_000, steps: 3, seconds: 5 } },
  { id: 'small', label: '5,000 jobs, 3 steps', state: { jobs: 5_000, steps: 3, seconds: 5 } },
  { id: 'simple', label: '1 million simple jobs', state: { jobs: 1_000_000, steps: 1, seconds: 1 } },
  { id: 'agent', label: '10,000 AI agent runs', state: { jobs: 10_000, steps: 20, seconds: 60 } },
];

export interface JobRow {
  service: JobService;
  /** Undefined when no plan with a public price takes so many jobs, or one service does not start them all. */
  est?: JobEstimate;
}

/** The services that can do such a job, cheapest first. A job in one piece needs no engine where the same vendor has a queue. */
export const rankJobs = (ds: Data, s: JobState): JobRow[] =>
  ds.job_services
    .filter((j) => (s.steps <= 1 ? j.units_one : j.units_run) !== null)
    .map((service) => ({ service, est: estimateJobs(service, s) }))
    .sort((a, b) => Number(!a.est) - Number(!b.est) || (a.est?.monthly_usd ?? 0) - (b.est?.monthly_usd ?? 0) || a.service.name.localeCompare(b.service.name));

export const count = (n: number): string => n.toLocaleString('en-US');
const units = (n: number, unit: string): string => `${count(n)} ${unit}${n === 1 ? '' : 's'}`;
const planOf = ({ service, est }: JobRow): JobPlan | undefined => service.plans.find((p) => p.name === est?.plan);

/** Where the code runs, after a colon. Names keep their capital letter. */
export const runsOn = (text: string): string => (/^(A|Any|Your|Their) /.test(text) ? `${text[0].toLowerCase()}${text.slice(1)}` : text);

/** Some services name a price but limit how many jobs one of them starts. The others stop their price list. */
const startLimit = (j: JobService): boolean => j.hour_usd !== null && j.plans.every((p) => p.prices.length === 0);

/** The month as the table shows it. */
export function jobMonth(r: JobRow, s: JobState): string {
  const plan = planOf(r);
  if (!r.est || !plan) return startLimit(r.service) ? 'Too many for one service' : 'No public price for so many';
  const billed = r.est.units > plan.units || (r.service.hour_usd !== null && s.jobs * Math.max(s.seconds, r.service.min_seconds) > 0);
  if (r.est.monthly_usd === 0) return billed && plan.credit_usd === 0 ? 'under $0.01' : '$0';
  return `${r.service.at_most && r.est.units > plan.units ? 'at most ' : ''}${usd(r.est.monthly_usd)}`;
}

export function jobCells(r: JobRow, s: JobState): { plan: string; counted: string; month: string; detail: string } {
  const plan = planOf(r);
  if (!r.est || !plan) return { plan: '', counted: '', month: jobMonth(r, s), detail: startLimit(r.service) ? 'One service does not start so many in a month.' : 'Its price list ends below this number.' };
  const { service, est } = r;
  return {
    plan: plan.name,
    counted: est.units > 0 ? units(est.units, service.unit) : '',
    month: jobMonth(r, s),
    detail: [est.formula && `${est.formula[0].toUpperCase()}${est.formula.slice(1)}.`, plan.only_for && `Only for ${plan.only_for}.`, `Runs on: ${runsOn(service.runs_on)}.`].filter(Boolean).join(' '),
  };
}

/** One sentence about the two ends of the list. */
export function jobHeadline(rows: JobRow[], s: JobState): string {
  const fits = rows.filter((r) => r.est);
  const what = `${units(s.jobs, 'job')} a month${s.steps > 1 ? ` with ${count(s.steps)} steps ${s.jobs === 1 ? '' : 'each'}`.trimEnd() : ''}`;
  if (fits.length === 0) return `No service in this list has a public price for ${what}.`;
  const say = (r: JobRow) => {
    const month = jobMonth(r, s);
    const same = fits.filter((x) => jobMonth(x, s) === month).map((x) => x.service.name);
    return `${month === '$0' ? 'nothing' : month === 'under $0.01' ? 'less than a cent' : month} on ${same.length === rows.length ? `all ${rows.length} services` : same.length > 4 ? `${same.length} of the ${rows.length} services` : listNames(same)}`;
  };
  const [first, last] = [fits[0], fits[fits.length - 1]];
  return `${what} cost${s.jobs === 1 ? 's' : ''} ${say(first)}${jobMonth(first, s) === jobMonth(last, s) ? '' : ` and ${say(last)}`}.`;
}

const million = (n: number): string => (n >= 1_000_000 && n % 10_000 === 0 ? `${n / 1_000_000} million` : count(n));
/** The price of a second on the vendor's machine. */
export const perSecond = (j: JobService): string => `$${(j.hour_usd! / 3600).toFixed(7)}`;

/** One plan as a line: "Pro, $99: 1 million executions a month, then $50 per million". */
export function jobPlanLine(j: JobService, p: JobPlan): string {
  const from = p.prices[0]?.usd_per_million;
  const falls = p.prices.length > 1 ? `, falling to ${planPrice(p.prices[p.prices.length - 1].usd_per_million)}` : '';
  const price = from === undefined ? '' : `${planPrice(from)} per million ${j.unit}s${falls}`;
  const time = j.hour_usd ? (from === undefined ? `${rate(j.hour_usd)} for an hour of work with half a CPU and 0.5 GB` : `${perSecond(j)} for each second`) : '';
  const rates = [price, time].filter(Boolean).join(' and ');
  const credit = p.credit_usd > 0 ? `${planPrice(p.credit_usd)} of usage a month` : '';
  const included = p.units > 0 ? `${million(p.units)} ${j.unit}s a month` : credit;
  if (p.units > 0 && from === undefined && time) return `${p.name}, ${planPrice(p.base_usd)}: ${time}, for up to ${million(p.units)} ${j.unit}s a month in one service`;
  const text = p.stops ? `${included}, counted at ${rates}, then it stops` : included && rates ? `${included}, then ${rates}` : included || rates;
  const fee = p.fee_pct > 0 ? `, or ${p.fee_pct}% of the usage if that is more` : '';
  return `${p.name}, ${planPrice(p.base_usd)}${fee}: ${text}${p.only_for ? `, only for ${p.only_for}` : ''}`;
}

/** The price in a few words, for a search result. */
export function jobPrice(j: JobService): string {
  if (j.hour_usd && j.plans[0].prices.length === 0) return 'Billed by the time a job works';
  const open = j.plans.find((p) => p.base_usd === 0 && p.prices.length > 0 && !p.stops);
  const paid = j.plans.find((p) => p.base_usd > 0);
  const free = j.plans.some((p) => p.base_usd === 0 && (p.stops || p.units > 0 || p.credit_usd > 0)) ? 'Free to start, then ' : '';
  const text = open ? `${planPrice(open.prices[0].usd_per_million)} per million ${j.unit}s` : `${paid!.name} from ${planPrice(paid!.base_usd)} a month`;
  return `${(free + text)[0].toUpperCase()}${(free + text).slice(1)}`;
}

/** What a million more jobs cost when everything that is free or included is used up. */
export function nextMillion(j: JobService, steps: number, seconds: number): { each: string; unit: string; usd: number } {
  const n = steps <= 1 ? j.units_one! : j.units_run! + j.units_step! * steps;
  const plan = j.plans.find((p) => p.prices.length > 0 && !p.stops);
  const price = plan?.prices[0].usd_per_million ?? 0;
  const work = ((j.hour_usd ?? 0) / 3600) * Math.max(seconds, j.min_seconds) * 1e6;
  return { each: units(n, j.unit), unit: price > 0 ? rate(price) : '–', usd: n * price + work + (plan?.job_usd_per_million ?? 0) };
}
