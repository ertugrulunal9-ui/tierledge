import rawBundle from '../data/bundle.json';
import { listNames, modelSlug, rate, usd } from '../lib/display';
import { batchPrices, describeUsage, longPromptNote, rankModels, tiedModels } from '../lib/llm';
import { applyScheduledPrices } from '../lib/pricing';
import type { Dataset } from '../lib/types';
import { bindLlm } from './llmControls';
import { esc } from './numberInputs';

const { models } = applyScheduledPrices(rawBundle as Dataset, new Date().toISOString().slice(0, 10));
const body = document.getElementById('llm-body')!;

bindLlm('/llm/', body, (state) => {
  const batch = state.batch === 1;
  document.getElementById('llm-usage')!.textContent = `${describeUsage(state)}${batch ? ', at batch prices where the vendor has them' : ''}. Price only: a cheaper model may need more retries or give weaker answers. ${longPromptNote(state)}`;
  const ranked = rankModels(batch ? models.map(batchPrices) : models, state);
  body.innerHTML = ranked.map(({ model: m, est, cost, rates }) => `<tr>
    <td><a href="/llm/${esc(modelSlug(m))}/#calculator"><strong>${esc(m.name)}</strong></a>${est.cliffs.length > 0 ? ' <span class="badge badge-cliff">Long-context rate</span>' : ''}${batch && m.batch_discount_pct === null ? ' <span class="badge badge-neutral">No batch price</span>' : ''}<div class="field-note">${esc(m.provider)}</div></td>
    <td class="num" data-label="Monthly"><strong>${usd(cost)}</strong></td>
    <td class="num" data-label="Per 1,000 requests">${rate((cost / (state.requestsPerDay * 30)) * 1000)}</td>
    <td class="num" data-label="Input / 1M">${rate(rates.input)}</td>
    <td class="num" data-label="Cached / 1M">${rate(rates.cached)}</td>
    <td class="num" data-label="Output / 1M">${rate(rates.output)}</td>
  </tr>`).join('');
  const low = tiedModels(ranked, 'cheapest');
  return `Cheapest: ${listNames(low.map((r) => r.model.name))} at ${usd(low[0].cost)} per month.`;
});
