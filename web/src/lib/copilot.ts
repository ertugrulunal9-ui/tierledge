import { usd } from './display';
import { copilotBill, copilotTaskUsd, estimateCopilot } from './toolPricing';
import type { CopilotModel, CopilotPlan, CopilotRules, CopilotUse, Dataset, LlmModel } from './types';

/** Example tasks. The token counts are our assumptions, not GitHub's figures. */
export const COPILOT_TASKS: { id: string; label: string; calls: number; input_tokens: number; cached_pct: number; output_tokens: number }[] = [
  { id: 'question', label: 'A question in chat', calls: 1, input_tokens: 6000, cached_pct: 0, output_tokens: 600 },
  { id: 'fix', label: 'A small fix by an agent', calls: 15, input_tokens: 40000, cached_pct: 85, output_tokens: 600 },
  { id: 'session', label: 'A long agent session', calls: 80, input_tokens: 120000, cached_pct: 92, output_tokens: 900 },
];

/** What the page holds: the usage, and the place of the model in the list. */
export type CopilotState = CopilotUse & { model: number };
const START_MODEL = 'claude-sonnet-5.6';
export function copilotStart(rules: CopilotRules): CopilotState {
  const { calls, input_tokens, cached_pct, output_tokens } = COPILOT_TASKS[1];
  return { model: rules.models.findIndex((m) => m.id === START_MODEL), tasks: 60, calls, input_tokens, cached_pct, output_tokens, lite: 0, balanced: 8, max: 0 };
}

export const COPILOT_FIELDS: { key: Exclude<keyof CopilotState, 'model'>; id: string; param: string; label: string; min: number; max: number }[] = [
  { key: 'tasks', id: 'cp-tasks', param: 'tasks', label: 'Tasks a month', min: 0, max: 10_000 },
  { key: 'calls', id: 'cp-calls', param: 'calls', label: 'Model calls in a task', min: 1, max: 1000 },
  { key: 'input_tokens', id: 'cp-in', param: 'in', label: 'Tokens sent in each call', min: 1, max: 1_000_000 },
  { key: 'cached_pct', id: 'cp-cached', param: 'cached', label: 'Of those, from cache (%)', min: 0, max: 99 },
  { key: 'output_tokens', id: 'cp-out', param: 'out', label: 'Tokens written in each call', min: 0, max: 100_000 },
  { key: 'lite', id: 'cp-lite', param: 'lite', label: 'Lite reviews a month', min: 0, max: 5000 },
  { key: 'balanced', id: 'cp-balanced', param: 'balanced', label: 'Balanced reviews', min: 0, max: 5000 },
  { key: 'max', id: 'cp-max', param: 'max', label: 'Max reviews', min: 0, max: 5000 },
];

export const count = (n: number): string => n.toLocaleString('en-US');

/** Whole credits, with decimals only where a small number needs them. */
export function credits(n: number): string {
  if (n > 0 && n < 0.01) return 'under 0.01';
  const digits = n < 1 ? 2 : n < 100 ? 1 : 0;
  return n.toLocaleString('en-US', { maximumFractionDigits: digits });
}

/** How many times something fits into a plan's credits. */
export const fits = (included: number, each: number): number => Math.floor(included / each + 1e-9);

export interface CopilotRow {
  plan: CopilotPlan;
  /** "—" when the plan does not offer the model. */
  price: string;
  detail: string;
  cheapest: boolean;
}

/** The plans one kind of buyer can choose from, cheapest first. The ones without the model come last. */
export function planRows(rules: CopilotRules, soldTo: CopilotPlan['sold_to'], s: CopilotState): CopilotRow[] {
  const m = rules.models[s.model];
  const rows = rules.plans
    .filter((p) => p.sold_to === soldTo)
    .map((plan) => ({ plan, est: estimateCopilot(rules, m, plan, s) }))
    .sort((a, b) => (a.est?.monthly_usd ?? Infinity) - (b.est?.monthly_usd ?? Infinity) || a.plan.price_usd - b.plan.price_usd);
  const low = rows[0].est?.monthly_usd;
  return rows.map(({ plan, est }) => {
    const included = `${plan.credits > 0 ? `${count(plan.credits)} credits` : 'No credits'} for $${plan.price_usd}`;
    if (!est) return { plan, price: '—', detail: `Does not offer ${m.name}.`, cheapest: false };
    const rest = plan.credits - est.credits_used;
    const use = est.credits_extra > 0 ? `${credits(est.credits_extra)} more at $${rules.credit_usd} each` : rest > 0 ? `${credits(rest)} left over` : 'all used';
    return { plan, price: usd(est.monthly_usd), detail: `${included}, ${use}.`, cheapest: est.monthly_usd === low };
  });
}

export interface CopilotModelRow {
  model: CopilotModel;
  credits: string;
  /** Tasks that fit in the credits of Pro, Pro+ and Max, or "—" on a plan without the model. */
  tasks: string[];
  own: boolean;
}

export const personPlans = (rules: CopilotRules): CopilotPlan[] => rules.plans.filter((p) => p.sold_to === 'person');

/** Every model at this task, cheapest first. */
export const modelRows = (rules: CopilotRules, s: CopilotState): CopilotModelRow[] =>
  rules.models
    .map((model, i) => ({ model, own: i === s.model, each: copilotTaskUsd(model, s) / rules.credit_usd }))
    .sort((a, b) => a.each - b.each || a.model.name.localeCompare(b.model.name))
    .map(({ model, own, each }) => ({
      model,
      own,
      credits: credits(each),
      tasks: personPlans(rules).map((p) => (model.plans.includes(p.id) ? count(fits(p.credits, each)) : '—')),
    }));

/** The model at its vendor's own API prices, where we track it. */
export const apiModel = (ds: Pick<Dataset, 'models' | 'older_models'>, m: CopilotModel): LlmModel | undefined =>
  [...ds.models, ...ds.older_models].find((x) => x.id === m.model_id);

const RATE_KEYS = ['input_per_1m_usd', 'cached_input_per_1m_usd', 'output_per_1m_usd'] as const;
const LONG_KEYS = ['long_context_threshold_tokens', 'long_context_input_per_1m_usd', 'long_context_cached_input_per_1m_usd', 'long_context_output_per_1m_usd'] as const;

/** How GitHub's price for a model differs from the vendor's: in the plain rates, only in the long-context price, only in the charge for cache writes, or not at all. */
export function rateGap(m: CopilotModel, api: LlmModel): 'rates' | 'long' | 'write' | undefined {
  // One token is no difference: GitHub charges for long prompts above 200,000 tokens, xAI from 200,000 on.
  const differs = (keys: readonly (keyof CopilotModel & keyof LlmModel)[]) => keys.some((k) => (k === 'long_context_threshold_tokens' ? Math.abs((m[k] ?? 0) - (api[k] ?? 0)) > 1 : (m[k] ?? null) !== (api[k] ?? null)));
  return differs(RATE_KEYS) ? 'rates' : differs(LONG_KEYS) ? 'long' : differs(['cache_write_per_1m_usd', 'long_context_cache_write_per_1m_usd']) ? 'write' : undefined;
}

/** "The same tasks cost $18.30 through Anthropic's own API." or that GitHub's rates are the same. */
export function apiNote(ds: Pick<Dataset, 'models' | 'older_models' | 'copilot'>, s: CopilotState): string {
  const m = ds.copilot.models[s.model];
  const api = apiModel(ds, m);
  if (s.tasks === 0) return 'Add tasks to see what they cost through an API key.';
  if (!api) return `We do not track ${m.vendor}'s own API price for this model.`;
  const [here, there] = [m, api].map((x) => s.tasks * copilotTaskUsd(x, s));
  if (Math.abs(here - there) < 0.005) return `GitHub charges ${api.provider}'s own API rates for ${m.name}: with an API key the same tasks cost ${usd(there)} too.`;
  return `With an ${api.provider} API key the same tasks cost ${usd(there)}. At GitHub's rates they use ${usd(here)} of credits.`;
}

/** One line on what the month needs. */
export function describeMonth(rules: CopilotRules, s: CopilotState): string {
  const m = rules.models[s.model];
  const each = copilotTaskUsd(m, s) / rules.credit_usd;
  const reviews = rules.reviews.reduce((sum, r) => sum + s[r.id] * r.average_usd, 0) / rules.credit_usd;
  const total = estimateCopilot(rules, m, rules.plans.find((p) => m.plans.includes(p.id))!, s)!.credits_used;
  const one = credits(each);
  const tasks = `${count(s.tasks)} ${s.tasks === 1 ? 'task' : 'tasks'}`;
  const month = reviews > 0 ? `${tasks} and ${credits(reviews)} credits of code reviews make` : `${tasks} a month ${s.tasks === 1 ? 'makes' : 'make'}`;
  return `One task on ${m.name} uses ${one.startsWith('under') ? one : `about ${one}`} ${one === '1' ? 'credit' : 'credits'}. ${month} ${total === 0 && each * s.tasks > 0 ? 'under 0.01' : credits(total)} credits${reviews > 0 ? ' a month' : ''}.`;
}

/** From how many credits a month the next bigger plan costs less. */
export function planSwitches(rules: CopilotRules): { from: CopilotPlan; to: CopilotPlan; credits: number }[] {
  const plans = personPlans(rules);
  return plans.slice(1).map((to, i) => ({ from: plans[i], to, credits: Math.round((to.price_usd - plans[i].price_usd) / rules.credit_usd + plans[i].credits) }));
}

export const billAt = (rules: CopilotRules, id: string, used: number): number => copilotBill(rules, rules.plans.find((p) => p.id === id)!, used).monthly_usd;
