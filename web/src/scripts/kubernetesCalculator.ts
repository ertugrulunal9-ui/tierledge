import kubernetes_hosts from 'virtual:data/kubernetes_hosts';
import { esc, planPrice } from '../lib/display';
import { KUBERNETES_EXAMPLES, KUBERNETES_FIELDS, kubernetesHeadline, kubernetesMissing, kubernetesRows, kubernetesText, type KubernetesState } from '../lib/kubernetesPrices';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { kubernetes_hosts };
const state: KubernetesState = { ...KUBERNETES_EXAMPLES[0].state };
const el = (id: string) => document.getElementById(id)!;
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-example]')];
const example = (b: HTMLButtonElement) => KUBERNETES_EXAMPLES.find((e) => e.id === b.dataset.example)!.state;
/** The headings of the four parts, as the table has them. */
const labels = [...document.querySelectorAll('#ku-table th')].map((th) => th.textContent!);

const refresh = bindNumberInputs(state, KUBERNETES_FIELDS, '/kubernetes-pricing/', 'ku-copy', () => {
  for (const b of buttons) {
    const active = KUBERNETES_FIELDS.every((f) => example(b)[f.key] === state[f.key]);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  const rows = kubernetesRows(ds, state);
  const headline = kubernetesHeadline(rows, state);
  el('ku-headline').textContent = headline;
  el('ku-rows').innerHTML = rows.map((r) => {
    const parts = r.est ? [r.est.cluster_usd, r.est.nodes_usd, r.est.extras_usd, r.est.balancer_usd] : [];
    return `<tr>
    <td><strong><a href="#${esc(r.host.id)}">${esc(r.host.name)}</a></strong><div class="field-note">${esc(kubernetesText(r, state))}</div></td>
    ${[0, 1, 2, 3].map((i) => `<td class="num" data-label="${esc(labels[i + 1])}">${r.est ? esc(planPrice(parts[i])) : '–'}</td>`).join('')}
    <td class="num" data-label="${esc(labels[5])}"><strong>${r.est ? esc(planPrice(r.est.monthly_usd)) : kubernetesMissing(r.host, state)}</strong></td>
  </tr>`;
  }).join('');
  announce('ku-status', headline);
});
for (const b of buttons) {
  b.addEventListener('click', () => {
    Object.assign(state, example(b));
    refresh();
  });
}
