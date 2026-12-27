import modelPrices from 'virtual:data/models';
import olderModels from 'virtual:data/older_models';
import { esc, modelSlug } from '../lib/display';
import { modelBill } from '../lib/llm';
import { applyScheduledPrices } from '../lib/pricing';
import { bindLlm } from './llmControls';

const { models: current, older_models } = applyScheduledPrices({ models: modelPrices, older_models: olderModels }, new Date().toISOString().slice(0, 10));
const m = [...current, ...older_models].find((x) => x.id === document.getElementById('calculator')!.dataset.model)!;
const models = m.successor_id ? [...current, m] : current;
const body = document.getElementById('calc-body')!;

bindLlm(`/llm/${modelSlug(m)}/`, body, (state) => {
  const bill = modelBill(models, m.id, state);
  document.getElementById('calc-price')!.textContent = bill.price;
  document.getElementById('calc-unit')!.textContent = bill.perThousand;
  document.getElementById('calc-formula')!.textContent = bill.formula;
  document.getElementById('calc-notes')!.innerHTML = bill.notes.map((n) => `<li>${esc(n)}</li>`).join('');
  body.innerHTML = bill.rows.map((r) => `<tr${r.own ? ' class="is-subject"' : ''}>
    <td>${r.own ? `<strong>${esc(r.name)}</strong>` : `<a href="/llm/${esc(r.slug)}/#calculator"><strong>${esc(r.name)}</strong></a>`}<div class="field-note">${esc(r.provider)}</div></td>
    <td class="num">${r.price}</td>
    <td class="num">${r.difference}</td>
  </tr>`).join('');
  return `${m.name}: ${bill.price}, ${bill.perThousand}.`;
});
