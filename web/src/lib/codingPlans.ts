import type { NumberField } from '../scripts/numberInputs';
import { listNames, planPrice } from './display';
import { estimateCoding } from './pricing';
import type { CodingEstimate, CodingPlan, CodingTool, Dataset } from './types';

type Data = Pick<Dataset, 'coding_plans'>;

/** The calculator's state. `budget` is for each person. `yearly` and `sso` are 1 or 0. */
export type CodingState = Record<'people' | 'budget' | 'yearly' | 'sso', number>;
export const CODING_FIELDS: NumberField<keyof CodingState>[] = (['people', 'budget', 'yearly', 'sso'] as const).map((key) => ({ key, id: `cg-${key}`, param: key }));
export const MAX_PEOPLE = 1_000;
export const MAX_BUDGET = 1_000;

export const CODING_EXAMPLES: { id: string; label: string; state: CodingState }[] = [
  { id: 'start', label: 'One person, $20', state: { people: 1, budget: 20, yearly: 0, sso: 0 } },
  { id: 'heavy', label: 'One person, $100', state: { people: 1, budget: 100, yearly: 0, sso: 0 } },
  { id: 'free', label: 'Free', state: { people: 1, budget: 0, yearly: 0, sso: 0 } },
  { id: 'team', label: '10 people, $30 each', state: { people: 10, budget: 30, yearly: 0, sso: 0 } },
  { id: 'sso', label: '10 people with SSO', state: { people: 10, budget: 30, yearly: 0, sso: 1 } },
];

export interface CodingRow {
  tool: CodingTool;
  /** Both are undefined when the tool has no plan for the people or the sign-in that is asked for. */
  plan?: CodingPlan;
  est?: CodingEstimate;
}

/** "Grok Build (was Cursor)": many people still look for the old name. */
export const toolName = (t: CodingTool): string => (t.former ? `${t.name} (was ${t.former.name})` : t.name);

/** The plans within the budget first, cheapest first. Then what costs more, and last the tools without a plan. */
export const rankCoding = (ds: Data, s: CodingState): CodingRow[] =>
  ds.coding_plans
    .map((tool): CodingRow => {
      const est = estimateCoding(tool, { people: s.people, budget_usd: s.budget, yearly: s.yearly === 1, sso: s.sso === 1 });
      return { tool, est, plan: tool.plans.find((p) => p.id === est?.plan) };
    })
    .sort((a, b) => Number(!a.est) - Number(!b.est) || Number(!a.est?.fits) - Number(!b.est?.fits) || (a.est?.monthly_usd ?? 0) - (b.est?.monthly_usd ?? 0) || a.tool.name.localeCompare(b.tool.name));

/** Why a tool has no plan for this choice. */
function whyNot(t: CodingTool, s: CodingState): string {
  const plans = t.plans.filter((p) => p.sold_to !== 'person');
  if (s.sso === 1 && !plans.some((p) => p.sso && !p.needs)) {
    const needs = plans.find((p) => p.sso && p.needs)?.needs;
    if (needs) return `Its plan with SSO needs ${needs}.`;
    return plans.some((p) => p.sso === null) ? "The vendor's pages we read do not say whether a team plan has SSO." : 'No plan with a public price has SSO.';
  }
  const most = Math.max(0, ...plans.map((p) => p.max_people ?? 0));
  return `Its plans with a public price end at ${most} people.`;
}

/** The price as the page shows it, with what it is for. */
export const planCost = (p: CodingPlan): string => (p.monthly_usd === 0 ? '$0' : `${planPrice(p.monthly_usd)}${p.flat ? ' for all' : p.sold_to === 'person' ? '' : ' each'}`);
/** What a plan comes with, in full sentences. */
export const planIncludes = (p: CodingPlan): string =>
  [`${p.usage}.`, p.api_credit_usd > 0 ? `${planPrice(p.api_credit_usd)} of API credit a month${p.sold_to === 'team' ? ' for each seat' : ''}.` : '', p.sso ? 'With SSO.' : '', p.max_people ? `Up to ${p.max_people} people.` : '', p.needs ? `Needs ${p.needs}.` : ''].filter(Boolean).join(' ');
/** A year paid at once, for each month. */
export const yearCost = (p: CodingPlan): string => (p.yearly_usd === null ? '–' : planPrice(Math.round((p.yearly_usd / 12) * 100) / 100));

export function codingCells({ tool, plan, est }: CodingRow, s: CodingState): { plan: string; month: string; each: string; usage: string } {
  if (!plan || !est) return { plan: '', month: 'No plan', each: '', usage: whyNot(tool, s) };
  const each = [
    est.fits ? '' : 'above your budget',
    s.people > 1 && est.monthly_usd > 0 ? `${planPrice(est.per_person_usd)} each` : '',
    est.seats > s.people ? `at least ${est.seats} seats` : '',
    est.yearly ? `${planPrice(plan.yearly_usd! * est.seats)} once a year` : s.yearly === 1 && est.monthly_usd > 0 ? 'monthly price' : '',
  ].filter(Boolean);
  return { plan: plan.name, month: planPrice(est.monthly_usd), each: each.join(', '), usage: planIncludes(plan) };
}

/** One sentence about what the budget buys. */
export function codingHeadline(rows: CodingRow[], s: CodingState): string {
  const people = s.people === 1 ? 'one person' : `${s.people.toLocaleString('en-US')} people`;
  const within = rows.filter((r) => r.est?.fits);
  if (s.budget === 0) return within.length === 0 ? `No tool in this list is free for ${people}${s.sso === 1 ? ' with SSO' : ''}.` : `${within.length} of the ${rows.length} tools ${within.length === 1 ? 'has' : 'have'} a free plan for ${people}.`;
  const paid = within.filter((r) => r.est!.monthly_usd > 0);
  const money = `${planPrice(s.budget)} a month${s.people === 1 ? '' : ' each'}`;
  const all = paid.length === rows.length ? `all ${rows.length} tools` : `${paid.length} of the ${rows.length} tools`;
  const what = `for ${people}${s.sso === 1 ? ' with SSO' : ''}`;
  if (paid.length === 0) return `No tool in this list has a paid plan ${what} for up to ${money}.`;
  const low = paid[0].est!.monthly_usd;
  const names = paid.filter((r) => r.est!.monthly_usd === low).map((r) => r.tool.name);
  return `For up to ${money}, ${all} ${paid.length === 1 ? 'has' : 'have'} a paid plan ${what}. The least you pay is ${planPrice(low)}${s.people === 1 ? '' : ' in total'}, at ${listNames(names)}.`;
}
