import type { NumberField } from '../scripts/numberInputs';
import { LLM_BOXES, WORKLOADS, type LlmUsage } from './llm';
import { esc, listNames, rate, usd } from './display';
import { estimateHosted } from './pricing';
import type { Dataset, HostedPrice, ModelHost, OpenModel } from './types';

type Data = Pick<Dataset, 'open_models' | 'model_hosts'>;

/** The calculator's state. `model` is a place in data/open_models.json; links carry the model's id instead. */
export type HostedState = LlmUsage & { model: number };
export const HOSTED_BOXES = LLM_BOXES.map((b) => ({ ...b, id: b.id.replace('llm-', 'om-') }));
export const HOSTED_FIELDS: NumberField<keyof HostedState>[] = [{ key: 'model', id: 'om-model', param: 'model' }, ...HOSTED_BOXES.map(({ key, id, param }) => ({ key, id, param }))];
export const hostedStart = (ds: Data, m: OpenModel): HostedState => {
  const { requestsPerDay, inputTokens, outputTokens, cachePct } = WORKLOADS[0];
  return { model: ds.open_models.indexOf(m), requestsPerDay, inputTokens, outputTokens, cachePct };
};

/** The model families, each with its own page. `lead` is the model that its answer and calculator start with. */
export const FAMILIES = [
  { slug: 'gpt-oss', lead: 'gpt-oss-120b', name: 'gpt-oss', title: 'gpt-oss API Pricing' },
  { slug: 'kimi', lead: 'kimi-k3.1-pro', name: 'Kimi', title: 'Kimi API Pricing' },
  { slug: 'glm', lead: 'glm-5.3', name: 'GLM', title: 'GLM API Pricing' },
  { slug: 'deepseek', lead: 'deepseek-v4.1-flash-1214', name: 'DeepSeek', title: 'DeepSeek on Other Hosts' },
  { slug: 'qwen', lead: 'qwen3.8-27b', name: 'Qwen', title: 'Qwen API Pricing' },
  { slug: 'llama', lead: 'llama-3.3-70b', name: 'Llama', title: 'Llama API Pricing' },
  { slug: 'minimax', lead: 'minimax-m4', name: 'MiniMax', title: 'MiniMax API Pricing' },
] as const;
export type Family = (typeof FAMILIES)[number];
export const familyPath = (slug: string): string => `/open-model-pricing/${slug}/`;
export const familyModels = (ds: Data, slug: string): OpenModel[] => ds.open_models.filter((m) => m.family === slug);

export interface HostedRow {
  host: ModelHost;
  price: HostedPrice;
  usd: number;
  /** "DeepSeek (peak hours)" */
  name: string;
  /** Set when the prompt with its answer does not fit, or may not fit. */
  tooLong: '' | 'Too long' | 'May be too long';
}

export const offers = (ds: Data, model: string): { host: ModelHost; price: HostedPrice }[] =>
  ds.model_hosts.flatMap((host) => host.prices.filter((p) => p.model === model).map((price) => ({ host, price })));

/** Every host of a model: the cheapest month first, and what is too long for it last. The maker comes first among equals. */
export function rankHosted(ds: Data, model: string, u: LlmUsage): HostedRow[] {
  const all = offers(ds, model);
  const tokens = u.inputTokens + u.outputTokens;
  const longest = Math.max(0, ...all.map((o) => o.price.max_tokens ?? 0));
  const use = { requests_per_day: u.requestsPerDay, input_tokens: u.inputTokens, output_tokens: u.outputTokens, cache_pct: u.cachePct };
  return all
    .map(({ host, price }): HostedRow => ({
      host,
      price,
      usd: estimateHosted(price, use),
      name: `${host.name}${price.when ? ` (${price.when.toLowerCase()})` : ''}`,
      tooLong: price.max_tokens !== null ? (tokens > price.max_tokens ? 'Too long' : '') : longest > 0 && tokens > longest ? 'May be too long' : '',
    }))
    .sort((a, b) => Number(!!a.tooLong) - Number(!!b.tooLong) || a.usd - b.usd || Number(!a.host.makes) - Number(!b.host.makes) || a.name.localeCompare(b.name));
}

/** "4-bit weights. Up to 131,072 tokens." */
export function hostedDetail(p: HostedPrice): string {
  return [
    p.weights && `${p.weights} weights.`,
    p.max_tokens && `Up to ${p.max_tokens.toLocaleString('en-US')} tokens.`,
    p.note,
  ].filter(Boolean).join(' ');
}

export const cachedRate = (p: HostedPrice): string => (p.cached_input_per_1m_usd === null ? 'None listed' : rate(p.cached_input_per_1m_usd));

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** One or two sentences on who is cheapest and how far the others are. */
export function hostedHeadline(m: OpenModel, rows: HostedRow[]): string {
  const fits = rows.filter((r) => !r.tooLong);
  if (fits.length === 0) return `No host here lists a price for prompts this long on ${m.name}.`;
  const low = fits[0].usd;
  const high = fits[fits.length - 1].usd;
  const cheapest = fits.filter((r) => r.usd === low).map((r) => r.name);
  const hosts = new Set(fits.map((r) => r.host.id)).size;
  if (fits.length === 1) return `${m.name} costs ${usd(low)} a month on ${cheapest[0]}, the only host here ${rows.length > 1 ? 'that surely takes prompts this long' : 'that sells it'}.`;
  if (low === high) return `${m.name} costs ${usd(low)} a month on all ${hosts} hosts.`;
  const times = high / low;
  return `${m.name} costs least on ${listNames(cheapest)}: ${usd(low)} a month. The dearest of ${plural(hosts, 'host')} takes ${usd(high)}${low >= 0.01 && times >= 1.95 ? `, ${times >= 9.95 ? Math.round(times) : Number(times.toFixed(1))} times as much` : ''}.`;
}

/** The rows of the calculator, the same on the server and in the browser. */
export const hostedRowsHtml = (rows: HostedRow[]): string => rows.map((r) => {
  const detail = hostedDetail(r.price);
  return `<tr>
    <td><strong>${esc(r.name)}</strong>${r.host.makes ? ' <span class="badge badge-neutral">Makes the model</span>' : ''}${r.tooLong ? ` <span class="badge badge-cliff">${r.tooLong}</span>` : ''}${detail ? `<div class="field-note">${esc(detail)}</div>` : ''}</td>
    <td class="num" data-label="Input">${rate(r.price.input_per_1m_usd)}</td>
    <td class="num" data-label="Cached input">${cachedRate(r.price)}</td>
    <td class="num" data-label="Output">${rate(r.price.output_per_1m_usd)}</td>
    <td class="num" data-label="Your month"><strong>${usd(r.usd)}</strong></td>
  </tr>`;
}).join('');

/** The lowest price of each kind, which can be on two hosts, and how many hosts sell the model. */
export function lowest(ds: Data, model: string): { input: number; output: number; hosts: number } {
  const all = offers(ds, model);
  return { input: Math.min(...all.map((o) => o.price.input_per_1m_usd)), output: Math.min(...all.map((o) => o.price.output_per_1m_usd)), hosts: new Set(all.map((o) => o.host.id)).size };
}

/** "$0.037 in, $0.17 out" */
export const inOut = (p: Pick<HostedPrice, 'input_per_1m_usd' | 'output_per_1m_usd'>): string => `${rate(p.input_per_1m_usd)} in, ${rate(p.output_per_1m_usd)} out`;

/** What a host's rules say, for a list. Leaves out what the vendor does not state. */
export function hostRules(h: ModelHost): [string, string][] {
  return ([['If it can wait', h.waiting], ['Cached input', h.caching], ['Region', h.region], ['Free', h.free], ['Also', h.note]] as [string, string | null][]).filter((r): r is [string, string] => r[1] !== null);
}
