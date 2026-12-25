import rawBundle from '../data/bundle.json';
import { ACTIONS_FIELDS, actionsBill, actionsExamples, type ActionsState } from '../lib/actions';
import { esc } from '../lib/display';
import type { Dataset } from '../lib/types';
import { announce, bindNumberInputs } from './numberInputs';

const rules = (rawBundle as unknown as Dataset).github_actions;
const examples = actionsExamples(rules);
const state: ActionsState = { ...examples[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => examples.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = ACTIONS_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const bill = actionsBill(rules, state);
  el('ga-headline').textContent = bill.headline;
  el('ga-notes').innerHTML = [...bill.warnings.map((w) => `<li><strong>${esc(w)}</strong></li>`), ...bill.notes.map((n) => `<li>${esc(n)}</li>`)].join('');
  el('ga-plans').innerHTML = bill.plans.map((p) => `<tr${p.own ? ' class="is-subject"' : ''}><td><strong>${esc(p.plan.name)}</strong></td><td class="num">${p.compute}</td><td class="num">${p.storage}</td><td class="num"><strong>${p.total}</strong></td></tr>`).join('');
  el('ga-changes').innerHTML = bill.changes.map((c, i) => `<tr${i === 0 ? ' class="is-subject"' : ''}><td><strong>${esc(c.what)}</strong>${c.detail ? `<div class="field-note">${esc(c.detail)}</div>` : ''}</td><td class="num">${c.minutes}</td><td class="num">${c.compute}</td><td class="num"><strong>${c.total}</strong></td></tr>`).join('');
  el('ga-less').hidden = bill.changes.length === 0;
  announce('ga-status', `${bill.warnings.join(' ')} ${bill.headline}`.trim());
}

const refresh = bindNumberInputs(state, ACTIONS_FIELDS, '/github-actions-pricing/', 'ga-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
