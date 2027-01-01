import job_services from 'virtual:data/job_services';
import { esc } from '../lib/display';
import { JOB_EXAMPLES, JOB_FIELDS, jobCells, jobHeadline, rankJobs, type JobState } from '../lib/backgroundJobs';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { job_services };
const state: JobState = { ...JOB_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => JOB_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;

function render(): void {
  for (const b of buttons) {
    const active = JOB_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = rankJobs(ds, state);
  const headline = jobHeadline(rows, state);
  el('bj-headline').textContent = headline;
  el('bj-rows').innerHTML = rows.map((r) => {
    const c = jobCells(r, state);
    return `<tr>
    <td><strong>${esc(r.service.name)}</strong>${c.plan ? ` · ${esc(c.plan)}` : ''}<div class="field-note">${esc(c.detail)}</div></td>
    <td class="num">${esc(c.counted)}</td>
    <td class="num${r.est ? '' : ' words'}">${r.est ? `<strong>${esc(c.month)}</strong>` : esc(c.month)}</td>
  </tr>`;
  }).join('');
  announce('bj-status', headline);
}

const refresh = bindNumberInputs(state, JOB_FIELDS, '/background-job-pricing/', 'bj-copy', render);
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
