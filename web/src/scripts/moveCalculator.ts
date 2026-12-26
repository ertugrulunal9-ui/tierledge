import models from 'virtual:data/models';
import olderModels from 'virtual:data/older_models';
import { esc, shutdownDay } from '../lib/display';
import { WORKLOADS } from '../lib/llm';
import { applyScheduledPrices } from '../lib/pricing';
import { closingLlms, MOVE_FIELDS, moveBill, moveStart } from '../lib/shutdowns';
import { announce, bindNumberInputs } from './numberInputs';

const ds = applyScheduledPrices({ models, older_models: olderModels }, new Date().toISOString().slice(0, 10));
const closing = closingLlms(ds);
const state = moveStart(closing);
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-workload]')];
const workload = (b: HTMLButtonElement) => WORKLOADS.find((w) => w.id === b.dataset.workload)!;

function render(): void {
  for (const b of buttons) {
    const w = workload(b);
    const active = w.requestsPerDay === state.requestsPerDay && w.inputTokens === state.inputTokens && w.outputTokens === state.outputTokens && w.cachePct === state.cachePct;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const old = closing[state.model];
  const newer = ds.models.find((m) => m.id === old.successor_id)!;
  const bill = moveBill(ds, old, state);
  el('mv-headline').textContent = bill.headline;
  el('mv-even').textContent = bill.even;
  el('mv-switch').textContent = `Shutdown date: ${shutdownDay(old.shutdown)}. ${old.shutdown.switching_note}`;
  el('mv-notes').innerHTML = bill.notes.map((n) => `<li>${esc(n)}</li>`).join('');
  for (const cell of document.querySelectorAll('[data-newer]')) cell.textContent = newer.name;
  for (const cell of document.querySelectorAll('[data-old]')) cell.textContent = old.name;
  el('mv-thinking-rows').innerHTML = bill.thinking.map((r) => `<tr${r.own ? ' class="is-subject"' : ''}><td><strong>${r.tokens}</strong></td><td class="num">${r.price}</td><td class="num">${r.gap}</td></tr>`).join('');
  el('mv-others').innerHTML = bill.others.map((r) => `<tr${r.recommended ? ' class="is-subject"' : ''}><td><a href="/llm/${esc(r.slug)}/"><strong>${esc(r.name)}</strong></a><div class="field-note">${esc(r.provider)}${r.recommended ? ', recommended instead' : ''}</div></td><td class="num">${r.price}</td><td class="num">${r.gap}</td></tr>`).join('');
  announce('mv-status', `${bill.headline} ${bill.even}`);
}

const refresh = bindNumberInputs(state, [{ key: 'model', id: 'mv-model', param: 'model' }, ...MOVE_FIELDS], '/llm/shutdown-dates/', 'mv-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    const { requestsPerDay, inputTokens, outputTokens, cachePct } = workload(b);
    Object.assign(state, { requestsPerDay, inputTokens, outputTokens, cachePct });
    refresh();
  });
}
