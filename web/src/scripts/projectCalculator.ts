import projectRules from 'virtual:data/project_rules';
import services from 'virtual:data/services';
import { esc, listNames, usd } from '../lib/display';
import { cheapestOf, describeProjects, plainName, PROJECT_START, projectCells, rankProjects, type ProjectKind } from '../lib/projects';
import { announce, bindNumberInputs } from './numberInputs';

const ds = { project_rules: projectRules, services };
const state = { ...PROJECT_START };
const el = (id: string) => document.getElementById(id)!;

function draw(kind: ProjectKind, body: string, shared: boolean): string {
  const rows = rankProjects(ds, kind, state);
  el(body).innerHTML = rows.map((r) => {
    const c = projectCells(ds, r, state);
    return `<tr>
    <td><a href="#${esc(r.svc.id)}"><strong>${esc(plainName(r.svc))}</strong></a><div class="field-note"><strong>${esc(c.plan)}.</strong> ${esc(c.detail)}</div></td>
    <td class="num"><strong>${c.price}</strong></td>
    <td class="num">${c.next}</td>${shared ? `
    <td class="num">${c.shared}</td>` : ''}
  </tr>`;
  }).join('');
  const low = cheapestOf(rows);
  return `${listNames(low.names)} at ${usd(low.monthly_usd)}`;
}

function render(): void {
  el('pj-usage').textContent = describeProjects(state);
  const db = draw('database', 'pj-db', true);
  const host = draw('hosting', 'pj-host', false);
  announce('pj-status', `Cheapest database: ${db}. Cheapest host: ${host}.`);
}

bindNumberInputs(state, [
  { key: 'projects', id: 'pj-count', param: 'projects' },
  { key: 'mau', id: 'pj-users', param: 'users' },
  { key: 'db_gb', id: 'pj-data', param: 'db' },
  { key: 'egress_gb', id: 'pj-traffic', param: 'traffic' },
  { key: 'awake_hours', id: 'pj-awake', param: 'awake' },
  { key: 'commercial', id: 'pj-money', param: 'money' },
], '/side-projects/', 'pj-copy', render);
