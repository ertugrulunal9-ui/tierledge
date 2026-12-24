import rawBundle from '../data/bundle.json';
import { listNames, modelSlug, rate, usd } from '../lib/display';
import { batchPrices, describeUsage, rankModels, tiedModels, WORKLOADS, type LlmUsage, type RankedModel } from '../lib/llm';
import { applyScheduledPrices } from '../lib/pricing';
import type { Dataset } from '../lib/types';

const { models } = applyScheduledPrices(rawBundle as Dataset, new Date().toISOString().slice(0, 10));
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const FIELDS: { key: keyof LlmUsage; id: string; param: string }[] = [
  { key: 'requestsPerDay', id: 'llm-req', param: 'req' },
  { key: 'inputTokens', id: 'llm-in', param: 'in' },
  { key: 'outputTokens', id: 'llm-out', param: 'out' },
  { key: 'cachePct', id: 'llm-cache', param: 'cache' },
];

const COPY_LABEL = 'Copy link to this estimate';
const usage: LlmUsage = { ...WORKLOADS[0] };
const batchBox = el<HTMLInputElement>('llm-batch');
let announceTimer: number | undefined;

/** The value held to the input's own min and max, or undefined when it is not a number. */
function parse(input: HTMLInputElement, raw: string): number | undefined {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n)) return undefined;
  return Math.min(Number(input.max), Math.max(Number(input.min), Math.round(n)));
}

function shareUrl(): string {
  const p = new URLSearchParams(FIELDS.map((f) => [f.param, String(usage[f.key])]));
  if (batchBox.checked) p.set('batch', '1');
  return `${window.location.origin}/llm/?${p.toString()}`;
}

function render(): RankedModel[] {
  const batch = batchBox.checked;
  el('llm-usage').textContent = `${describeUsage(usage)}${batch ? ', at batch prices where the vendor has them' : ''}. Price only: a cheaper model may need more retries or give weaker answers.`;
  const ranked = rankModels(batch ? models.map(batchPrices) : models, usage);
  el('llm-body').innerHTML = ranked.map(({ model: m, est, cost, rates }) => `<tr>
    <td><a href="/llm/${esc(modelSlug(m))}/"><strong>${esc(m.name)}</strong></a>${est.cliffs.length > 0 ? ' <span class="badge badge-cliff">Long-context rate</span>' : ''}${batch && m.batch_discount_pct === null ? ' <span class="badge badge-neutral">No batch price</span>' : ''}<div class="field-note">${esc(m.provider)}</div></td>
    <td class="num"><strong>${usd(cost)}</strong></td>
    <td class="num">${rate((cost / (usage.requestsPerDay * 30)) * 1000)}</td>
    <td class="num">${rate(rates.input)}</td>
    <td class="num">${rate(rates.cached)}</td>
    <td class="num">${rate(rates.output)}</td>
  </tr>`).join('');
  document.querySelectorAll<HTMLButtonElement>('[data-workload]').forEach((b) => {
    const w = WORKLOADS.find((x) => x.id === b.dataset.workload);
    const active = !!w && FIELDS.every((f) => w[f.key] === usage[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  return ranked;
}

function syncInputs(): void {
  for (const f of FIELDS) el<HTMLInputElement>(f.id).value = String(usage[f.key]);
}

function update(): void {
  const ranked = render();
  window.history.replaceState({}, '', shareUrl());
  // Screen readers get one short line once the user pauses, not a full table on every keystroke.
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => {
    const low = tiedModels(ranked, 'cheapest');
    el('llm-status').textContent = `Cheapest: ${listNames(low.map((r) => r.model.name))} at ${usd(low[0].cost)} per month.`;
  }, 700);
}

const params = new URLSearchParams(window.location.search);
for (const f of FIELDS) {
  const input = el<HTMLInputElement>(f.id);
  usage[f.key] = parse(input, params.get(f.param) ?? '') ?? usage[f.key];
  // While typing, only accept values already in range; clamp and tidy the box on blur.
  input.addEventListener('input', () => {
    const n = parse(input, input.value);
    // Half-typed numbers can be too small, so they wait. One above the maximum is priced at the maximum.
    if (n === undefined || (n !== Number(input.value) && n !== Number(input.max))) return;
    usage[f.key] = n;
    update();
  });
  input.addEventListener('change', () => {
    const n = parse(input, input.value) ?? usage[f.key];
    const changed = n !== usage[f.key];
    usage[f.key] = n;
    syncInputs();
    // Skip the redundant redraw: it would replace a link the user is clicking right now.
    if (changed) update();
  });
}

batchBox.checked = params.get('batch') === '1';
batchBox.addEventListener('change', update);

document.querySelectorAll<HTMLButtonElement>('[data-workload]').forEach((b) => {
  b.addEventListener('click', () => {
    const w = WORKLOADS.find((x) => x.id === b.dataset.workload);
    if (!w) return;
    for (const f of FIELDS) usage[f.key] = w[f.key];
    syncInputs();
    update();
  });
});

el('llm-copy').addEventListener('click', async () => {
  const btn = el('llm-copy');
  try {
    await navigator.clipboard.writeText(shareUrl());
    btn.textContent = 'Link copied';
  } catch {
    window.history.replaceState({}, '', shareUrl());
    btn.textContent = 'Copy the link from the address bar';
  }
  setTimeout(() => { btn.textContent = COPY_LABEL; }, 2000);
});

syncInputs();
render();
