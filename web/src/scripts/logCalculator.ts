import rawBundle from '../data/bundle.json';
import { esc, usd } from '../lib/display';
import { describeLogs, LOG_START, logCells, rankLogs, type LogRow } from '../lib/logs';
import type { Dataset, LogRule } from '../lib/types';
import { announce, bindNumberInputs } from './numberInputs';

const ds = rawBundle as unknown as Dataset;
const state = { ...LOG_START };
const el = (id: string) => document.getElementById(id)!;

function draw(kind: LogRule['kind'], body: string): LogRow[] {
  const rows = rankLogs(ds, kind, state);
  el(body).innerHTML = rows.map((r) => {
    const c = logCells(r);
    return `<tr>
    <td><a href="#${esc(r.rule.id)}"><strong>${esc(r.rule.name)}</strong></a><div class="field-note"><strong>${esc(c.plan)}.</strong> ${esc(c.detail)}</div></td>
    <td class="num"><strong>${c.price}</strong></td>
    <td class="num">${esc(c.free)}</td>
  </tr>`;
  }).join('');
  return rows.filter((r) => r.est.monthly_usd > 0);
}

function render(): void {
  el('lg-usage').textContent = describeLogs(state);
  const rows = [...draw('platform', 'lg-host'), ...draw('tool', 'lg-tool')];
  const say = (list: LogRow[]) => list.map((r) => `${r.rule.name} ${usd(r.est.monthly_usd)}`).join(', ');
  const now = say(rows.filter((r) => !r.rule.not_yet));
  const later = say(rows.filter((r) => r.rule.not_yet));
  announce('lg-status', `${now ? `These cost money: ${now}.` : 'Nobody charges for this volume today.'}${later ? ` Priced but not billed yet: ${later}.` : ''}`);
}

bindNumberInputs(state, [
  { key: 'requests', id: 'lg-requests', param: 'requests' },
  { key: 'kb_per_request', id: 'lg-kb', param: 'kb' },
  { key: 'events_per_request', id: 'lg-events', param: 'events' },
  { key: 'errors', id: 'lg-errors', param: 'errors' },
], '/log-pricing/', 'lg-copy', render);
