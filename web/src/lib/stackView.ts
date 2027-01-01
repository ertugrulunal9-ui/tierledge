import { renderExpirySvg, renderScalingSvg } from './chart';
import { evaluateCredits } from './credits';
import { esc, listNames, modelSlug, peakRateNote, shortName } from './display';
import { estimateLlm, MIN_ENGINE_SWAP_SAVING_USD, MIN_SWAP_SAVING_USD, priceLabel, simulateStack, soldByMemory } from './pricing';
import { formatProfileSummary } from './profileStore';
import { rankCategory } from './ranking';
import { reportIssueUrl } from './siteConfig';
import type { CreditProfile, Dataset, StackData, StackInput, SwapPair } from './types';

const fmt = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const SWAP_FIELDS: Record<string, 'hosting_id' | 'database_id' | 'auth_id' | 'email_id' | 'llm_model_id'> = {
  hosting: 'hosting_id', database: 'database_id', auth: 'auth_id', email: 'email_id', llm: 'llm_model_id',
};
export const withSwaps = (stack: StackInput, swaps: SwapPair[]): StackInput => ({ ...stack, ...Object.fromEntries(swaps.map((sw) => [SWAP_FIELDS[sw.category], sw.to_id])) });

export const RANK_GROUPS = [
  { category: 'hosting', title: 'Hosting', key: 'hosting_id' },
  { category: 'database', title: 'Database', key: 'database_id' },
  { category: 'auth', title: 'Authentication', key: 'auth_id' },
  { category: 'email', title: 'Email', key: 'email_id' },
] as const;

/** Every tracked option at the current usage, so users can see the whole field and not just one swap. */
function ranking(ds: StackData, stack: StackInput): string {
  const row = (key: string, id: string, name: string, plan: string, price: string, picked: boolean, fits: boolean) => `<button type="button" class="rank-row${fits ? '' : ' unfit'}" data-rank-key="${key}" data-rank-id="${esc(id)}" aria-pressed="${picked}">
    <span><span class="rank-name">${esc(name)}</span> <span class="field-note">${esc(plan)}</span></span>
    <span class="rank-price">${esc(price)}</span>
    <span class="rank-pick">${picked ? 'In stack' : 'Use this'}</span>
  </button>`;
  const groups = RANK_GROUPS.map((g) => {
    const rows = rankCategory(ds, g.category, stack)
      .map(({ svc, est }) => row(g.key, svc.id, shortName(svc.name), est.fits ? `${est.selected_tier}${svc.static_only ? ', static sites only' : ''}${g.category === 'database' && stack.db_memory_gb > 0 && !soldByMemory(svc) ? ', bills rows, not server size' : ''}` : '', priceLabel(est), stack[g.key] === svc.id, est.fits))
      .join('');
    return `<div class="rank-group"><h3>${g.title}</h3>${rows}</div>`;
  });
  if (stack.llm_model_id !== 'none' && stack.ai_requests_per_day > 0) {
    const rows = ds.models
      .map((m) => ({ m, est: estimateLlm(m, stack) }))
      .sort((a, b) => a.est.monthly_usd - b.est.monthly_usd)
      .map(({ m, est }) => row('llm_model_id', m.id, m.name, m.provider, priceLabel(est), stack.llm_model_id === m.id, true))
      .join('');
    groups.push(`<div class="rank-group"><h3>LLM API (price only, not answer quality)</h3>${rows}<p class="field-note">${esc(peakRateNote(ds.models))}</p></div>`);
  }
  return groups.join('');
}

const warnings = (n: number) => `${n} warning${n === 1 ? '' : 's'}`;
const SEVERITY = ['critical', 'warning', 'info'];

export interface StackView {
  monthly: string;
  annual: string;
  warnings: number;
  critical: boolean;
  warningsLabel: string;
  savings: string;
  saves: boolean;
  savingsNote: string;
  swaps: SwapPair[];
  ledger: string;
  cliffs: string;
  alternatives: string;
  ranking: string;
  scaling: string;
  expiry: string;
  credits: string;
}

export interface StackViewOptions {
  creditUsd: number;
  creditMonths: number;
  profile: CreditProfile;
  /** Services whose formula is unfolded. */
  openMath?: ReadonlySet<string>;
}

/** Everything the simulator prints for one stack. The build and the browser draw the page from the same strings. */
export function stackView(ds: StackData & Pick<Dataset, 'credits'>, stack: StackInput, { creditUsd, creditMonths, profile, openMath }: StackViewOptions): StackView {
  const res = simulateStack(ds, stack, creditUsd, creditMonths);
  const ledger = res.layers.map((l) => {
    const crit = l.cliffs.some((c) => c.severity === 'critical');
    const badge = l.cliffs.length === 0
      ? '<span class="badge badge-ok">None</span>'
      : `<a href="#warnings" class="badge ${crit ? 'badge-cliff' : 'badge-warn'}">${warnings(l.cliffs.length)}</a>`;
    const expanded = openMath?.has(l.service_id);
    const sheet = l.category === 'llm' ? `/llm/${esc(modelSlug({ id: l.service_id }))}/` : `/services/${esc(l.service_id)}/`;
    const sheetLink = `<a href="${sheet}">${l.category === 'llm' ? 'Model price page' : 'All its plans'}</a>`;
    const issueLink = reportIssueUrl(`Outdated price: ${l.service_id}`, `Source: ${l.official_url}\nLast verified: ${l.last_verified}`);
    return `<tr>
      <td><a href="${sheet}"><strong>${esc(l.service_name)}</strong></a><div class="field-note">${l.category === 'llm' ? 'LLM' : esc(l.category)} · checked ${esc(l.last_verified)}</div></td>
      <td data-label="Plan">${l.fits ? esc(l.selected_tier) : `No plan fits<div class="field-note">Showing ${esc(l.selected_tier)} for reference</div>`}</td>
      <td class="num" data-label="A month">${fmt(l.monthly_usd)}</td>
      <td data-label="Warnings">${badge}</td>
      <td class="num" data-label="Math"><button class="math-btn" data-toggle-math="${esc(l.service_id)}">${expanded ? 'Hide math' : 'Show math'}</button></td>
    </tr>${expanded ? `<tr class="math-row"><td colspan="5">
      <div class="formula-line">${esc(l.formula)}</div>
      <div class="field-note"><strong>Note:</strong> ${esc(l.field_note)} · ${sheetLink} · <a href="${esc(l.official_url)}" target="_blank" rel="noopener noreferrer">Official pricing</a> · <a href="${esc(issueLink)}" target="_blank" rel="noopener noreferrer">Report an outdated price</a></div>
    </td></tr>` : ''}`;
  }).join('');

  const nameOf = (id: string) => shortName(ds.services.find((x) => x.id === id)?.name ?? ds.models.find((x) => x.id === id)?.name ?? id);
  const cliffs = res.cliffs.length === 0
    ? '<div class="field-note">No price warnings at this usage. Add users, or tick the SOC2 report, to see where prices jump.</div>'
    : `<div class="cliff-list">${[...res.cliffs].sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity)).map((c) => `<div class="cliff-card ${esc(c.severity)}">
        <strong>${esc(c.headline.includes(nameOf(c.service_id)) ? c.headline : `${nameOf(c.service_id)}: ${c.headline}`)}</strong>
        <div class="field-note">${esc(c.detail)} <a href="${esc(c.official_url)}" target="_blank" rel="noopener noreferrer">Source</a></div>
      </div>`).join('')}</div>`;

  const unfit = res.layers.filter((l) => !l.fits).map((l) => l.service_name);
  const unfitNote = unfit.length > 0
    ? `<div class="field-note" style="margin-top:10px;">${esc(unfit.join(', '))} cannot meet your requirements at any tracked plan, so this total is not a usable quote. Choose another service, or see the warnings below.</div>`
    : '';
  let alternatives: string;
  if (res.cheaper_alternative.swaps.length === 0) {
    alternatives = unfitNote || `<div class="field-note" style="margin-top:10px;">We found no cheaper service that meets these requirements and saves at least $${MIN_SWAP_SAVING_USD} a month, or $${MIN_ENGINE_SWAP_SAVING_USD} with a new database engine.</div>`;
  } else {
    const engineOf = (id: string) => ds.services.find((x) => x.id === id)?.database_engine;
    const move = (sw: SwapPair) => `${nameOf(sw.from_id)} to ${nameOf(sw.to_id)}`;
    const line = (sw: SwapPair) => `${move(sw)} saves ${fmt(sw.savings_usd)}`;
    const serviceSwaps = res.cheaper_alternative.swaps.filter((sw) => sw.category !== 'llm');
    const joint = serviceSwaps.filter((sw) => sw.joint);
    const rewrites = serviceSwaps.filter((sw) => sw.category === 'database' && engineOf(sw.from_id) !== engineOf(sw.to_id));
    // A database on another engine can save more than the one suggested first.
    const further = simulateStack(ds, withSwaps(stack, res.cheaper_alternative.swaps), 0, 0).cheaper_alternative.swaps
      .find((sw) => sw.category === 'database' && !sw.joint && engineOf(sw.from_id) !== engineOf(sw.to_id));
    const services = [
      ...(joint.length > 0 ? [`${listNames(joint.map(move))} together save ${fmt(joint[0].savings_usd)}. Changing only one saves less or can cost more`] : []),
      ...serviceSwaps.filter((sw) => !sw.joint).map(line),
      ...rewrites.map((sw) => `${nameOf(sw.to_id)} runs on ${engineOf(sw.to_id)}, not ${engineOf(sw.from_id)}, so you would have to rewrite your queries`),
      ...(further ? [`After that, ${nameOf(further.to_id)} would save ${fmt(further.savings_usd)} more, but it runs on ${engineOf(further.to_id)}, so you would have to rewrite your queries`] : []),
    ];
    const model = res.cheaper_alternative.swaps.filter((sw) => sw.category === 'llm').map(line);
    alternatives = `${unfitNote}<div class="alt-banner">
      <div><strong>Save ${fmt(res.cheaper_alternative.monthly_savings_usd)}/mo (${fmt(res.cheaper_alternative.annual_savings_usd)}/yr)</strong>
        ${services.length > 0 ? `<div class="field-note">${esc(services.join('. '))}. Check the migration effort before you switch.</div>` : ''}
        ${model.length > 0 ? `<div class="field-note">${esc(model.join('. '))}. It is a cheaper model, so test its answers on your own prompts first.</div>` : ''}
      </div>
      <button id="btn-apply-swaps" class="btn btn-primary" type="button">Use these in my stack</button>
    </div>`;
  }

  const profileNote = `<div class="field-note" style="margin-bottom:6px;">For: <strong>${esc(formatProfileSummary(profile))}</strong> (<a href="/credits/">change</a>)</div>`;
  const selectedIds = new Set([stack.hosting_id, stack.database_id, stack.auth_id, stack.email_id, stack.llm_model_id]);
  const credReport = evaluateCredits(ds, { ...profile, category: 'all' });
  const matches = ds.credits
    .filter((c) => c.covers_service_ids.some((id) => selectedIds.has(id)))
    .map((c) => credReport.items.find((i) => i.id === c.id)!)
    .filter(Boolean);
  const credits = profileNote + (matches.length === 0
    ? `<div class="field-note">No credit program covers these exact picks. See <a href="/credits/">all ${ds.credits.length} programs</a> for general cloud credits.</div>`
    : matches.map((m) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid var(--border);font-size:12.5px;flex-wrap:wrap;">
        <span><a href="/credits/${esc(m.id)}/"><strong>${esc(m.name)}</strong></a> <span class="badge ${m.eligibility === 'eligible' ? 'badge-ok' : 'badge-warn'}">${esc(m.status === 'open' ? m.eligibility : m.status)}</span></span>
        <span class="mono">${m.headline_value_usd > 0 ? `$${m.realistic_value_usd.toLocaleString('en-US')} for you, $${m.headline_value_usd.toLocaleString('en-US')} advertised` : 'No amount published'}</span>
      </div>`).join(''));

  return {
    monthly: fmt(res.total_monthly_usd),
    annual: `${fmt(res.total_annual_usd)} / year`,
    warnings: res.cliffs.length,
    critical: res.cliffs.some((c) => c.severity === 'critical'),
    warningsLabel: `${res.cliffs.length} price warning${res.cliffs.length === 1 ? '' : 's'}`,
    savings: fmt(res.cheaper_alternative.monthly_savings_usd),
    saves: res.cheaper_alternative.monthly_savings_usd > 0,
    savingsNote: res.cheaper_alternative.monthly_savings_usd > 0 ? `${fmt(res.cheaper_alternative.alt_monthly_usd)}/mo with cheaper services` : unfit.length > 0 ? 'First choose services with a plan that fits' : 'No change saves enough',
    swaps: res.cheaper_alternative.swaps,
    ledger,
    cliffs,
    alternatives,
    ranking: ranking(ds, stack),
    scaling: renderScalingSvg(res.scaling_curve),
    expiry: renderExpirySvg(res.expiry_cliff_24m, creditUsd, creditMonths),
    credits,
  };
}
