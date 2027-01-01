import type { NumberField } from '../scripts/numberInputs';
import { buildScenarioInputs } from './comparisons';
import { listNames, shortName, usd } from './display';
import { rankCategory, type RankedService } from './ranking';
import type { Dataset, Service, StackInput } from './types';

type Data = Pick<Dataset, 'services'>;

/** The calculator's state. `gone` are the users of the month who signed up and never came back after the first day. */
export type AuthState = Record<'users' | 'gone' | 'seats' | 'mfa' | 'soc2' | 'supabase', number>;
export const AUTH_FIELDS: NumberField<keyof AuthState>[] = (['users', 'gone', 'seats', 'mfa', 'soc2', 'supabase'] as const).map((key) => ({ key, id: `au-${key}`, param: key }));
/** The highest number of users that the published prices of every pay-as-you-go service here cover. */
export const MAX_AUTH_USERS = 1_000_000;
export const MAX_AUTH_SEATS = 100;

const START: AuthState = { users: 100_000, gone: 0, seats: 3, mfa: 0, soc2: 0, supabase: 0 };
export const AUTH_EXAMPLES: { id: string; label: string; state: AuthState }[] = [
  { id: 'grown', label: '100,000 users', state: START },
  { id: 'small', label: '10,000 users', state: { ...START, users: 10_000 } },
  { id: 'mfa', label: '100,000 with MFA', state: { ...START, mfa: 1 } },
  { id: 'soc2', label: '30,000 with a SOC2 report', state: { ...START, users: 30_000, soc2: 1 } },
  { id: 'big', label: '500,000 users', state: { ...START, users: 500_000 } },
];

/** Clerk bills only users who come back a day after they signed up. */
export const billsReturningUsers = (svc: Pick<Service, 'id'>): boolean => svc.id === 'clerk';
export const billedUsers = (svc: Pick<Service, 'id'>, s: AuthState): number => (billsReturningUsers(svc) ? Math.max(0, s.users - s.gone) : s.users);

/** A library in your own app: there is no vendor whose report you could show. */
export const hasNoReport = (svc: Pick<Service, 'id'>, s: Pick<AuthState, 'soc2'>): boolean => svc.id === 'better-auth' && s.soc2 === 1;

const count = (n: number) => n.toLocaleString('en-US');

const toInput = (s: AuthState): StackInput => ({
  ...buildScenarioInputs()[2].input,
  mau: s.users, seats: s.seats, commercial: true, need_soc2: s.soc2 === 1,
  // Only decides whether Supabase Auth has to bring its own Supabase plan.
  database_id: s.supabase === 1 ? 'supabase' : '',
});

/** Every auth service at this size, cheapest first. Services without a public price or report for it come last. */
export function rankAuth(ds: Data, s: AuthState): RankedService[] {
  // A plan without MFA is no choice for an app that needs it.
  const services = ds.services.map((svc) => (s.mfa === 1 && svc.category === 'auth' ? { ...svc, tiers: svc.tiers.filter((t) => t.mfa_included) } : svc));
  const at = (mau: number) => rankCategory({ services }, 'auth', { ...toInput(s), mau });
  const returning = at(billedUsers({ id: 'clerk' }, s)).filter((r) => billsReturningUsers(r.svc));
  return [...at(s.users).filter((r) => !billsReturningUsers(r.svc)), ...returning]
    .map((r) => (hasNoReport(r.svc, s) ? { ...r, est: { ...r.est, fits: false } } : r))
    .sort((a, b) => Number(b.est.fits) - Number(a.est.fits) || a.est.monthly_usd - b.est.monthly_usd || a.svc.name.localeCompare(b.svc.name));
}

/** What the plan that a new Cognito user pool starts on costs, when it is not the one in the table. */
function defaultPlanNote(r: RankedService, s: AuthState): string {
  const [first] = r.svc.tiers;
  if (r.svc.id !== 'aws-cognito' || !r.est.fits || r.est.selected_tier === first.name) return '';
  return ` For these users ${first.name} costs ${usd((s.users - first.mau_overage_after) * first.mau_overage_usd)}.`;
}

export interface AuthCells {
  month: string;
  plan: string;
  detail: string;
}

export function authCells(r: RankedService, s: AuthState): AuthCells {
  if (hasNoReport(r.svc, s)) return { month: 'No vendor report', plan: '', detail: 'A library without a bill. It runs in your own app, so the report of your hosting and your own audit count.' };
  if (!r.est.fits) {
    const last = r.svc.tiers.reduce((a, b) => (b.max_mau > a.max_mau ? b : a));
    return { month: 'No public price', plan: '', detail: `The largest plan with a price is ${last.name} at ${usd(last.base_usd)}. Above that you ask sales.` };
  }
  const returning = billsReturningUsers(r.svc) && s.gone > 0 ? (billedUsers(r.svc, s) === 0 ? ' Nobody came back, so nobody is counted.' : ` Counted for the ${count(billedUsers(r.svc, s))} who came back.`) : '';
  const upgrade = r.svc.bundled_with_id && s.supabase === 1 && s.soc2 === 1 ? ' If you are on Pro, the move to Team is not in this price.' : '';
  return { month: usd(r.est.monthly_usd), plan: r.est.selected_tier, detail: `${r.est.caveat}${defaultPlanNote(r, s)}${returning}${upgrade}` };
}

/** One sentence about the cheapest services. */
export function authHeadline(rows: RankedService[], s: AuthState): string {
  const fits = rows.filter((r) => r.est.fits);
  const at = (price: number) => listNames(fits.filter((r) => r.est.monthly_usd === price).map((r) => shortName(r.svc.name)));
  const prices = [...new Set(fits.map((r) => r.est.monthly_usd))];
  const needs = [s.mfa === 1 && 'MFA', s.soc2 === 1 && 'a SOC2 report'].filter(Boolean).join(' and ');
  const say = (price: number) => `${price === 0 ? 'nothing' : `${usd(price)} a month`} on ${at(price)}`;
  return `${count(s.users)} monthly user${s.users === 1 ? '' : 's'}${needs && ` with ${needs}`} cost${s.users === 1 ? 's' : ''} ${prices.slice(0, 2).map(say).join(', and ')}.`;
}
