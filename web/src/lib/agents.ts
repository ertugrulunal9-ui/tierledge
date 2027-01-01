import type { NumberField } from '../scripts/numberInputs';
import { isPeakPriced, listNames, longFrom, rate, shortName, usd } from './display';
import { offPeakPrices, requestLimit, takesPrompt } from './llm';
import { estimateAgent } from './pricing';
import type { AgentEstimate, AgentUse, LlmModel } from './types';

/** The calculator's state, all tokens for one call. `cached` is 1 when the vendor's cache is used. */
export type AgentState = Record<'tasks' | 'steps' | 'start' | 'result' | 'output' | 'cached', number>;
export const AGENT_BOXES: (NumberField<keyof AgentState> & { label: string; min: number; max: number })[] = [
  { key: 'tasks', id: 'ag-tasks', param: 'tasks', label: 'Tasks a month', min: 1, max: 10_000_000 },
  { key: 'steps', id: 'ag-steps', param: 'steps', label: 'Model calls in one task', min: 1, max: 500 },
  { key: 'start', id: 'ag-start', param: 'start', label: 'Tokens in the first prompt', min: 1, max: 1_000_000 },
  { key: 'result', id: 'ag-result', param: 'result', label: 'Tokens a tool returns each time', min: 0, max: 200_000 },
  { key: 'output', id: 'ag-output', param: 'output', label: 'Tokens the model writes each time', min: 0, max: 100_000 },
];
export const AGENT_FIELDS: NumberField<keyof AgentState>[] = [...AGENT_BOXES, { key: 'cached', id: 'ag-cached', param: 'cached' }];

/** Example tasks. The token counts are our assumptions, not vendor figures. */
export const AGENT_EXAMPLES: { id: string; label: string; state: AgentState }[] = [
  { id: 'coding', label: 'Coding task', state: { tasks: 300, steps: 40, start: 15_000, result: 2_000, output: 500, cached: 1 } },
  { id: 'support', label: 'Support answer', state: { tasks: 5_000, steps: 4, start: 3_000, result: 800, output: 250, cached: 1 } },
  { id: 'research', label: 'Web research', state: { tasks: 500, steps: 15, start: 3_000, result: 6_000, output: 500, cached: 1 } },
  { id: 'long', label: 'Long run', state: { tasks: 20, steps: 150, start: 15_000, result: 2_500, output: 600, cached: 1 } },
];

export const agentUse = (s: AgentState): AgentUse => ({ tasks: s.tasks, steps: s.steps, start_tokens: s.start, result_tokens: s.result, output_tokens: s.output, cached: s.cached === 1 });

export interface AgentRow {
  model: LlmModel;
  est: AgentEstimate;
  /** False when the last call is longer than the model takes. */
  fits: boolean;
}

/** Cheapest first. Models that cannot take the last prompt come at the end. */
export const rankAgents = (models: LlmModel[], s: AgentState): AgentRow[] =>
  models
    .map((model) => {
      const est = estimateAgent(model, agentUse(s));
      return { model, est, fits: takesPrompt(model, est.longest_prompt, s.output) };
    })
    .sort((a, b) => Number(!a.fits) - Number(!b.fits) || a.est.task_usd - b.est.task_usd || a.model.name.localeCompare(b.model.name));

const count = (n: number) => n.toLocaleString('en-US');
/** A task always costs something, so an amount that rounds to nothing is said to be small. */
const month = ({ est }: AgentRow) => (est.monthly_usd === 0 ? 'under $0.01' : usd(est.monthly_usd));
/** The price of one task: cents from a dollar on, finer below. */
export const perTask = (n: number): string => (n === 0 ? 'under $0.0001' : n >= 1 ? usd(n) : rate(n));

/** The first call of a task whose prompt is billed at the rates for long prompts. */
export function firstLongCall(model: LlmModel, s: AgentState): number {
  const most = model.long_context_threshold_tokens!;
  return s.start > most ? 1 : Math.floor((most - s.start) / (s.result + s.output)) + 2;
}

const offPeak = ({ model }: AgentRow, s: AgentState): AgentEstimate => estimateAgent(offPeakPrices(model), agentUse(s));
/** The model that costs less than all others at the hours when its vendor charges half. */
export function offPeakWinner(rows: AgentRow[], s: AgentState): { name: string; est: AgentEstimate } | undefined {
  const [best] = rows.filter((r) => r.fits && isPeakPriced(r.model)).map((r) => ({ name: shortName(r.model.name), est: offPeak(r, s) })).sort((a, b) => a.est.task_usd - b.est.task_usd);
  return best && best.est.task_usd < rows[0].est.task_usd ? best : undefined;
}

/** Why a model that caches finds nothing in its cache. */
function missReason({ cache_rules: rules }: LlmModel, s: AgentState): string {
  const old = s.start + (s.steps - 2) * (s.result + s.output);
  return rules && s.result + s.output < rules.tail_tokens && old >= rules.min_tokens ? 'Too little new text in each call for its cache' : 'These prompts are too short for its cache';
}

export function agentCells(r: AgentRow, s: AgentState): { task: string; month: string; detail: string } {
  const { model, est } = r;
  if (!r.fits) return { task: '', month: 'Prompt too long', detail: `Takes ${requestLimit(model)}` };
  const from = est.long_context ? firstLongCall(model, s) : 0;
  return {
    task: perTask(est.task_usd),
    month: month(r),
    detail: [
      s.cached === 1 && est.cached_tokens > 0 ? `${perTask(estimateAgent(model, { ...agentUse(s), cached: false }).task_usd)} a task without the cache` : '',
      s.cached === 1 && est.cached_tokens === 0 && s.steps > 1 ? missReason(model, s) : '',
      est.long_context ? `${from === 1 ? 'All prompts are' : `From call ${from} on, prompts are`} ${longFrom(model.long_context_threshold_tokens!).replace('from', 'at least').replace('above', 'over')} tokens and cost more` : '',
      isPeakPriced(model) ? `${perTask(offPeak(r, s).task_usd)} outside peak hours` : '',
    ].filter(Boolean).join('. '),
  };
}

/** One sentence about the cheapest and the dearest model. */
export function agentHeadline(rows: AgentRow[], s: AgentState): string {
  const fits = rows.filter((r) => r.fits);
  if (fits.length === 0) return 'No model in this list takes a prompt that long. Start a new conversation before it gets there.';
  const say = (r: AgentRow) => {
    const same = fits.filter((x) => x.est.task_usd === r.est.task_usd).map((x) => x.model.name);
    return `${month(r)} on ${same.length > 3 ? `${same.length} of the models below` : listNames(same)}`;
  };
  const what = `${count(s.tasks)} task${s.tasks === 1 ? '' : 's'} with ${count(s.steps)} model call${s.steps === 1 ? '' : 's'}${s.tasks === 1 ? '' : ' each'} cost${s.tasks === 1 ? 's' : ''}`;
  const last = fits[fits.length - 1];
  return `${what} ${say(fits[0])}${month(last) !== month(fits[0]) ? `, and ${say(last)}` : ''}.`;
}

/** Why the bill is what it is: how much a task sends, and how much of it the cheapest model has seen before. */
export function agentNote(rows: AgentRow[], s: AgentState): string {
  const { input_tokens: sent, cached_tokens: cached, longest_prompt: longest } = rows[0].est;
  const winner = offPeakWinner(rows, s);
  const cheaper = winner ? ` Outside its peak hours ${winner.name} costs less: ${winner.est.monthly_usd === 0 ? 'under $0.01' : usd(winner.est.monthly_usd)}.` : '';
  if (s.steps === 1) return `One task sends ${count(sent)} token${sent === 1 ? '' : 's'} in one call. The cache helps from the second call on.${cheaper}`;
  // The first prompt is never in the cache, so it is never all of them.
  const share = `On ${shortName(rows[0].model.name)} ${Math.min(99, Math.round((cached / sent) * 100))}% of them come from the cache`;
  return `One task sends ${count(sent)} tokens in ${count(s.steps)} calls. ${s.cached === 1 ? share : 'All of them are billed in full'}. The last prompt has ${count(longest)} tokens.${cheaper}`;
}
