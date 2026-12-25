import rawBundle from '../data/bundle.json';
import { brandBill, LLM_BRANDS } from '../lib/llmBrands';
import { applyScheduledPrices } from '../lib/pricing';
import type { Dataset } from '../lib/types';
import { bindLlm } from './llmControls';

const { models, older_models } = applyScheduledPrices(rawBundle as Dataset, new Date().toISOString().slice(0, 10));
const panel = document.getElementById('calculator')!;
const brand = LLM_BRANDS.find((b) => b.slug === panel.dataset.brand)!;

bindLlm(brand.path, panel, (state) => {
  const bill = brandBill(models, older_models, brand, state);
  document.getElementById('brand-usage')!.textContent = bill.usage;
  document.getElementById('brand-own')!.innerHTML = bill.own;
  document.getElementById('brand-others')!.innerHTML = bill.others;
  const older = document.getElementById('brand-older');
  if (older) older.innerHTML = bill.older;
  return bill.status;
});
