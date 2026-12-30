import type { NumberField } from '../scripts/numberInputs';
import { LLM_BOXES, WORKLOADS, type LlmUsage } from './llm';
import { esc, listNames, rate, usd } from './display';
import { estimateHosted, hostedRates } from './pricing';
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

/** The model families, each with its own page. `lead` is the model that its answer and calculator start with; {n} is the number of hosts. */
export const FAMILIES = [
  { slug: 'gpt-oss', lead: 'gpt-oss-120b', name: 'gpt-oss', title: 'gpt-oss API Pricing: {n} Hosts' },
  { slug: 'kimi', lead: 'kimi-k3.1-pro', name: 'Kimi', title: 'Kimi API Pricing: {n} Hosts' },
  { slug: 'glm', lead: 'glm-5.3', name: 'GLM', title: 'GLM API Pricing: {n} Hosts' },
  { slug: 'deepseek', lead: 'deepseek-v4.1-flash-1214', name: 'DeepSeek', title: 'DeepSeek on {n} Other Hosts' },
  { slug: 'qwen', lead: 'qwen3.8-27b', name: 'Qwen', title: 'Qwen API Pricing: {n} Hosts' },
  { slug: 'llama', lead: 'llama-3.3-70b', name: 'Llama', title: 'Llama API Pricing: {n} Hosts' },
  { slug: 'minimax', lead: 'minimax-m4', name: 'MiniMax', title: 'MiniMax API Pricing: {n} Hosts' },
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
  /** The host made this model. */
  own: boolean;
  /** The host does not say what repeated input costs, so the bill can be lower than `usd`. */
  atMost: boolean;
  /** Set when the prompt or its answer does not fit, or may not fit. */
  tooLong: '' | 'Too long' | 'May be too long';
}

export const offers = (ds: Data, model: string): { host: ModelHost; price: HostedPrice }[] =>
  ds.model_hosts.flatMap((host) => host.prices.filter((p) => p.model === model).map((price) => ({ host, price })));

/** Every host of a model: the cheapest month first, and what is too long for it last. The maker comes first among equals. */
export function rankHosted(ds: Data, model: string, u: LlmUsage): HostedRow[] {
  const all = offers(ds, model);
  const { maker } = ds.open_models.find((m) => m.id === model)!;
  const tokens = u.inputTokens + u.outputTokens;
  // Where one host stops, another that states no limit may stop too.
  const shortest = Math.min(...all.map((o) => o.price.max_tokens ?? Infinity));
  const use = { requests_per_day: u.requestsPerDay, input_tokens: u.inputTokens, output_tokens: u.outputTokens, cache_pct: u.cachePct };
  return all
    .map(({ host, price }): HostedRow => ({
      host,
      price,
      usd: estimateHosted(price, use),
      name: `${host.name}${price.when ? ` (${price.when.toLowerCase()})` : ''}`,
      own: host.makes === maker,
      atMost: price.cached_unstated && u.cachePct > 0,
      tooLong: tokens > (price.max_tokens ?? Infinity) || u.outputTokens > (price.max_output_tokens ?? Infinity) ? 'Too long' : price.max_tokens === null && tokens > shortest ? 'May be too long' : '',
    }))
    .sort((a, b) => Number(!!a.tooLong) - Number(!!b.tooLong) || a.usd - b.usd || Number(!a.own) - Number(!b.own) || a.name.localeCompare(b.name));
}

export interface HostedSpread {
  low: HostedRow;
  high: HostedRow;
  cheapest: HostedRow[];
  dearest: HostedRow[];
  /** Hosts, not rows: one with peak hours has two. */
  hosts: number;
  same: boolean;
}

/** The two ends of a ranked list. A bill that is only a maximum cannot be the dearest. */
export function hostedSpread(rows: HostedRow[]): HostedSpread {
  const sure = rows.filter((r) => !r.atMost);
  const [low, high] = [rows[0], sure[sure.length - 1] ?? rows[rows.length - 1]];
  return { low, high, cheapest: rows.filter((r) => r.usd === low.usd), dearest: sure.filter((r) => r.usd === high.usd), hosts: new Set(rows.map((r) => r.host.id)).size, same: rows.every((r) => r.usd === low.usd) };
}

const count = (n: number): string => n.toLocaleString('en-US');

/** "$0.037 in, $0.17 out" */
export const inOut = (p: Pick<HostedPrice, 'input_per_1m_usd' | 'output_per_1m_usd'>): string => `${rate(p.input_per_1m_usd)} in, ${rate(p.output_per_1m_usd)} out`;

/** "4-bit weights. Up to 131,072 tokens." */
export function hostedDetail(p: HostedPrice): string {
  return [
    p.weights && `${p.weights} weights.`,
    p.max_tokens && `Up to ${count(p.max_tokens)} tokens${p.max_output_tokens ? `, ${count(p.max_output_tokens)} of them in the answer` : ''}.`,
    p.long && `Above ${count(p.long.above_tokens)} input tokens: ${inOut(p.long)}.`,
    p.note,
  ].filter(Boolean).join(' ');
}

export const cachedRate = (p: HostedPrice, r: Pick<HostedPrice, 'cached_input_per_1m_usd'> = p): string => (p.cached_unstated ? 'Not stated' : r.cached_input_per_1m_usd === null ? 'None listed' : rate(r.cached_input_per_1m_usd));

/** "both hosts", "all 7 hosts" */
export const allHosts = (n: number): string => (n === 2 ? 'both hosts' : `all ${n} hosts`);

/** One or two sentences on who is cheapest and how far the others are. */
export function hostedHeadline(m: OpenModel, rows: HostedRow[]): string {
  const fits = rows.filter((r) => !r.tooLong);
  if (fits.length === 0) return `No host here lists a price for prompts and answers this long on ${m.name}.`;
  const s = hostedSpread(fits);
  const cheapest = listNames(s.cheapest.map((r) => r.name));
  const low = `${s.low.atMost ? 'at most ' : ''}${usd(s.low.usd)}`;
  if (fits.length === 1) return `${m.name} costs ${low} a month on ${cheapest}${rows.length > 1 ? '. The other hosts do not take prompts and answers this long, or may not' : ', the only host here that sells it'}.`;
  if (s.same) return `${m.name} costs ${low} a month on ${allHosts(s.hosts)}.`;
  const times = s.high.usd / s.low.usd;
  const unsure = fits.filter((r) => r.atMost && r !== s.low).map((r) => r.name);
  return `${m.name} costs least on ${cheapest}: ${low} a month. ${s.hosts === 1 ? `${s.high.name} takes` : `The dearest of ${s.hosts} hosts takes`} ${usd(s.high.usd)}${s.low.usd >= 0.01 && times >= 1.95 ? `, ${times >= 9.95 ? Math.round(times) : Number(times.toFixed(1))} times as much` : ''}.${unsure.length > 0 ? ` ${listNames(unsure)} does not say what repeated input costs, so that bill can be lower than shown.` : ''}`;
}

/** The rows of the calculator, the same on the server and in the browser. */
export const hostedRowsHtml = (rows: HostedRow[], inputTokens: number): string => rows.map((r) => {
  const detail = hostedDetail(r.price);
  const now = hostedRates(r.price, inputTokens);
  return `<tr>
    <td><strong>${esc(r.name)}</strong>${r.own ? ' <span class="badge badge-neutral">Makes the model</span>' : ''}${r.tooLong ? ` <span class="badge badge-cliff">${r.tooLong}</span>` : ''}${detail ? `<div class="field-note">${esc(detail)}</div>` : ''}</td>
    <td class="num" data-label="Input">${rate(now.input_per_1m_usd)}</td>
    <td class="num" data-label="Cached input">${cachedRate(r.price, now)}</td>
    <td class="num" data-label="Output">${rate(now.output_per_1m_usd)}</td>
    <td class="num" data-label="Your month"><strong>${usd(r.usd)}</strong>${r.atMost ? '<div class="field-note">At most</div>' : ''}</td>
  </tr>`;
}).join('');

/** The lowest price of each kind, which can be on two hosts, and how many hosts sell the model. */
export function lowest(ds: Data, model: string): { input: number; output: number; hosts: number } {
  const all = offers(ds, model);
  return { input: Math.min(...all.map((o) => o.price.input_per_1m_usd)), output: Math.min(...all.map((o) => o.price.output_per_1m_usd)), hosts: new Set(all.map((o) => o.host.id)).size };
}

/** What a host's rules say, for a list. Leaves out what the vendor does not state. */
export function hostRules(h: ModelHost): [string, string][] {
  return ([['If it can wait', h.waiting], ['Cached input', h.caching], ['Region', h.region], ['Weights', h.weights], ['Free', h.free], ['Also', h.note]] as [string, string | null][]).filter((r): r is [string, string] => r[1] !== null);
}
