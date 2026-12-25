import { LLM_FIELDS, LLM_START, WORKLOADS, type LlmState } from '../lib/llm';
import { announce, bindNumberInputs, carryNumbers } from './numberInputs';

/**
 * Wires the controls of LlmControls.astro. `draw` shows the state and returns one line for screen readers.
 * It also runs at the start, so a price that changed after the page was built is up to date.
 */
export function bindLlm(path: string, rows: HTMLElement, draw: (state: LlmState) => string): void {
  const state = { ...LLM_START };
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-workload]')];
  const workload = (b: HTMLButtonElement) => WORKLOADS.find((w) => w.id === b.dataset.workload)!;
  const show = () => {
    for (const b of buttons) {
      const w = workload(b);
      const active = w.requestsPerDay === state.requestsPerDay && w.inputTokens === state.inputTokens && w.outputTokens === state.outputTokens && w.cachePct === state.cachePct;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    }
    return draw(state);
  };
  show();
  const refresh = bindNumberInputs(state, LLM_FIELDS, path, 'llm-copy', () => announce('llm-status', show()));
  for (const box of [rows, ...document.querySelectorAll<HTMLElement>('[data-carry]')]) carryNumbers(box, state, LLM_FIELDS);
  for (const b of buttons) {
    b.addEventListener('click', () => {
      const { requestsPerDay, inputTokens, outputTokens, cachePct } = workload(b);
      Object.assign(state, { requestsPerDay, inputTokens, outputTokens, cachePct });
      refresh();
    });
  }
}
