import model_hosts from 'virtual:data/model_hosts';
import open_models from 'virtual:data/open_models';
import { WORKLOADS } from '../lib/llm';
import { HOSTED_FIELDS, hostedHeadline, hostedRowsHtml, hostedStart, rankHosted } from '../lib/openModels';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { open_models, model_hosts };
const el = (id: string) => document.getElementById(id)!;
const panel = el('calculator');
const state = hostedStart(ds, open_models.find((m) => m.id === panel.dataset.model)!);
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-workload]')];
const workload = (b: HTMLButtonElement) => WORKLOADS.find((w) => w.id === b.dataset.workload)!;

function render(): void {
  for (const b of buttons) {
    const w = workload(b);
    const active = w.requestsPerDay === state.requestsPerDay && w.inputTokens === state.inputTokens && w.outputTokens === state.outputTokens && w.cachePct === state.cachePct;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const model = open_models[state.model];
  const rows = rankHosted(ds, model.id, state);
  const headline = hostedHeadline(model, rows);
  el('om-headline').textContent = headline;
  el('om-rows').innerHTML = hostedRowsHtml(rows, state.inputTokens);
  announce('om-status', headline);
}

const refresh = bindNumberInputs(state, HOSTED_FIELDS, panel.dataset.path!, 'om-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    const { requestsPerDay, inputTokens, outputTokens, cachePct } = workload(b);
    Object.assign(state, { requestsPerDay, inputTokens, outputTokens, cachePct });
    refresh();
  });
}
