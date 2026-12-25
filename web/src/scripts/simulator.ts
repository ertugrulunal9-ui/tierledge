import rawBundle from '../data/bundle.json';
import { evaluateCredits } from '../lib/credits';
import { listNames, modelSlug, peakRateNote, shortName } from '../lib/display';
import { applyScheduledPrices, estimateLlm, MIN_ENGINE_SWAP_SAVING_USD, MIN_SWAP_SAVING_USD, priceLabel, simulateStack, soldByMemory } from '../lib/pricing';
import { rankCategory } from '../lib/ranking';
import { formatProfileSummary, loadCreditProfile } from '../lib/profileStore';
import { reportIssueUrl } from '../lib/siteConfig';
import type { Dataset, StackInput, SwapPair } from '../lib/types';
import { buildStackUrl, LIMITS, parseField, readStackFromUrl, writeStackToUrl, type NumericField } from '../lib/urlState';
import { renderExpirySvg, renderScalingSvg } from './chart';
import { afterPress } from './numberInputs';

const ds = applyScheduledPrices(rawBundle as Dataset, new Date().toISOString().slice(0, 10));
const defaultPreset = ds.presets[0];
const state: StackInput = readStackFromUrl({ ...defaultPreset }, ds);
const openMath = new Set<string>();
let creditOffsetUsd = 1000;
let creditExpiryMonths = 12;
let announceTimer: number | undefined;
let drawn = false;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const SWAP_FIELDS: Record<string, 'hosting_id' | 'database_id' | 'auth_id' | 'email_id' | 'llm_model_id'> = {
  hosting: 'hosting_id', database: 'database_id', auth: 'auth_id', email: 'email_id', llm: 'llm_model_id',
};
const withSwaps = (swaps: SwapPair[]): StackInput => ({ ...state, ...Object.fromEntries(swaps.map((sw) => [SWAP_FIELDS[sw.category], sw.to_id])) });

function parseCreditOption(raw: string): void {
  const [usdRaw, moRaw] = raw.split(':');
  creditOffsetUsd = Math.max(0, Number(usdRaw) || 0);
  creditExpiryMonths = Math.max(1, Number(moRaw) || 12);
}

function syncControls(): void {
  el<HTMLSelectElement>('sel-hosting').value = state.hosting_id;
  el<HTMLSelectElement>('sel-db').value = state.database_id;
  el<HTMLSelectElement>('sel-auth').value = state.auth_id;
  el<HTMLSelectElement>('sel-email').value = state.email_id;
  el<HTMLSelectElement>('sel-llm').value = state.llm_model_id;
  el<HTMLInputElement>('rng-mau').value = String(state.mau);
  el<HTMLInputElement>('num-rpu').value = String(state.requests_per_user);
  el<HTMLInputElement>('num-seats').value = String(state.seats);
  el<HTMLInputElement>('num-db-gb').value = String(state.db_gb);
  el<HTMLSelectElement>('sel-db-mem').value = String(state.db_memory_gb);
  el<HTMLInputElement>('num-egress').value = String(state.egress_gb);
  el<HTMLInputElement>('num-emails').value = String(state.emails_per_month);
  el<HTMLInputElement>('num-ai-req').value = String(state.ai_requests_per_day);
  el<HTMLInputElement>('num-in-tok').value = String(state.avg_input_tokens);
  el<HTMLInputElement>('num-out-tok').value = String(state.avg_output_tokens);
  el<HTMLInputElement>('rng-cache').value = String(state.cache_hit_pct);
  el<HTMLInputElement>('chk-commercial').checked = state.commercial;
  el<HTMLInputElement>('chk-soc2').checked = state.need_soc2;
  el('val-mau').textContent = state.mau.toLocaleString('en-US');
  el('val-cache').textContent = `${state.cache_hit_pct}%`;
}

const RANK_GROUPS = [
  { category: 'hosting', title: 'Hosting', key: 'hosting_id' },
  { category: 'database', title: 'Database', key: 'database_id' },
  { category: 'auth', title: 'Authentication', key: 'auth_id' },
  { category: 'email', title: 'Email', key: 'email_id' },
] as const;

/** Every tracked option at the current usage, so users can see the whole field and not just one swap. */
function renderRanking(): void {
  const row = (key: string, id: string, name: string, plan: string, price: string, picked: boolean, fits: boolean) => `<button type="button" class="rank-row${fits ? '' : ' unfit'}" data-rank-key="${key}" data-rank-id="${esc(id)}" aria-pressed="${picked}">
    <span><span class="rank-name">${esc(name)}</span> <span class="field-note">${esc(plan)}</span></span>
    <span class="rank-price">${esc(price)}</span>
    <span class="rank-pick">${picked ? 'In stack' : 'Use this'}</span>
  </button>`;
  const groups = RANK_GROUPS.map((g) => {
    const rows = rankCategory(ds, g.category, state)
      .map(({ svc, est }) => row(g.key, svc.id, shortName(svc.name), est.fits ? `${est.selected_tier}${svc.static_only ? ', static sites only' : ''}${g.category === 'database' && state.db_memory_gb > 0 && !soldByMemory(svc) ? ', bills rows, not server size' : ''}` : '', priceLabel(est), state[g.key] === svc.id, est.fits))
      .join('');
    return `<div class="rank-group"><h3>${g.title}</h3>${rows}</div>`;
  });
  if (state.llm_model_id !== 'none' && state.ai_requests_per_day > 0) {
    const rows = ds.models
      .map((m) => ({ m, est: estimateLlm(m, state) }))
      .sort((a, b) => a.est.monthly_usd - b.est.monthly_usd)
      .map(({ m, est }) => row('llm_model_id', m.id, m.name, m.provider, priceLabel(est), state.llm_model_id === m.id, true))
      .join('');
    groups.push(`<div class="rank-group"><h3>LLM API (price only, not answer quality)</h3>${rows}<p class="field-note">${esc(peakRateNote(ds.models))}</p></div>`);
  }
  const box = el('ranking');
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.rankId : undefined;
  box.innerHTML = groups.join('');
  box.querySelectorAll<HTMLButtonElement>('[data-rank-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state[btn.dataset.rankKey as (typeof RANK_GROUPS)[number]['key'] | 'llm_model_id'] = btn.dataset.rankId ?? '';
      syncControls();
      render();
    });
  });
  // Redrawing replaced the button that was just pressed; keep keyboard users where they were.
  if (focused) box.querySelector<HTMLButtonElement>(`[data-rank-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

function render(): void {
  writeStackToUrl(state);
  const res = simulateStack(ds, state, creditOffsetUsd, creditExpiryMonths);
  el('kpi-monthly').textContent = fmt(res.total_monthly_usd);
  el('kpi-annual').textContent = `${fmt(res.total_annual_usd)} / year`;
  el('kpi-cliffs').textContent = String(res.cliffs.length);
  el('kpi-cliffs').className = res.cliffs.some((c) => c.severity === 'critical') ? 'kpi-value cliff' : 'kpi-value';
  el('kpi-savings').textContent = fmt(res.cheaper_alternative.monthly_savings_usd);
  el('kpi-savings').className = res.cheaper_alternative.monthly_savings_usd > 0 ? 'kpi-value ok' : 'kpi-value';
  el('kpi-alt-sub').textContent = `${fmt(res.cheaper_alternative.alt_monthly_usd)}/mo with cheaper swaps`;

  el('bill-bar-total').textContent = `${fmt(res.total_monthly_usd)}/mo`;
  el('bill-bar-cliffs').textContent = `${res.cliffs.length} price warning${res.cliffs.length === 1 ? '' : 's'}`;

  // Screen readers get one short line once the user pauses, not every step of a slider.
  window.clearTimeout(announceTimer);
  if (drawn) announceTimer = window.setTimeout(() => {
    el('sim-status').textContent = `Estimated bill ${el('bill-bar-total').textContent}, ${el('bill-bar-cliffs').textContent}.`;
  }, 700);
  drawn = true;
  document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    const p = ds.presets.find((x) => x.id === btn.dataset.preset);
    const active = !!p && buildStackUrl(p, p) === buildStackUrl(state, state);
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  const tbody = el('ledger-body');
  tbody.innerHTML = res.layers.map((l) => {
    const crit = l.cliffs.some((c) => c.severity === 'critical');
    const badge = crit
      ? '<span class="badge badge-cliff">Cliff</span>'
      : l.cliffs.length > 0
        ? '<span class="badge badge-warn">Notice</span>'
        : '<span class="badge badge-ok">Clear</span>';
    const expanded = openMath.has(l.service_id);
    const sheetLink = l.category === 'llm'
      ? `<a href="/llm/${esc(modelSlug({ id: l.service_id }))}/">Model price page</a>`
      : `<a href="/services/${esc(l.service_id)}/">Full datasheet</a>`;
    const issueLink = reportIssueUrl(`Outdated price: ${l.service_id}`, `Source: ${l.official_url}\nLast verified: ${l.last_verified}`);
    return `<tr>
      <td><strong>${esc(l.service_name)}</strong><div class="field-note">${esc(l.category)} · verified ${esc(l.last_verified)}</div></td>
      <td data-label="Active Tier">${l.fits ? esc(l.selected_tier) : `No plan fits<div class="field-note">Showing ${esc(l.selected_tier)} for reference</div>`}</td>
      <td class="num" data-label="Monthly">${fmt(l.monthly_usd)}</td>
      <td data-label="Status">${badge}</td>
      <td class="num" data-label="Formula"><button class="math-btn" data-toggle-math="${esc(l.service_id)}">${expanded ? 'Hide math' : 'Show math'}</button></td>
    </tr>${expanded ? `<tr class="math-row"><td colspan="5">
      <div class="formula-line">${esc(l.formula)}</div>
      <div class="field-note"><strong>Field note:</strong> ${esc(l.field_note)} · ${sheetLink} · <a href="${esc(l.official_url)}" target="_blank" rel="noopener noreferrer">Official pricing</a> · <a href="${esc(issueLink)}" target="_blank" rel="noopener noreferrer">Report stale price</a></div>
    </td></tr>` : ''}`;
  }).join('');

  tbody.querySelectorAll<HTMLButtonElement>('[data-toggle-math]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleMath ?? '';
      if (openMath.has(id)) openMath.delete(id); else openMath.add(id);
      render();
    });
  });

  el('cliff-container').innerHTML = res.cliffs.length === 0
    ? '<div class="field-note">No price warnings at this usage. Add users or tick Need SOC2 to see where prices jump.</div>'
    : `<div class="cliff-list">${res.cliffs.map((c) => `<div class="cliff-card ${esc(c.severity)}">
        <strong>${esc(c.headline)}</strong> <span class="mono">(${esc(c.service_id)})</span>
        <div class="field-note">${esc(c.detail)} <a href="${esc(c.official_url)}" target="_blank" rel="noopener noreferrer">Source</a></div>
      </div>`).join('')}</div>`;

  const altBox = el('alt-container');
  const unfit = res.layers.filter((l) => !l.fits).map((l) => l.service_name);
  const unfitNote = unfit.length > 0
    ? `<div class="field-note" style="margin-top:10px;">${esc(unfit.join(', '))} cannot meet your requirements at any tracked plan, so this total is not a usable quote. Choose another service, or see the warnings below.</div>`
    : '';
  if (res.cheaper_alternative.swaps.length === 0) {
    altBox.innerHTML = unfitNote || `<div class="field-note" style="margin-top:10px;">We found no swap that meets these requirements and saves at least $${MIN_SWAP_SAVING_USD} a month, or $${MIN_ENGINE_SWAP_SAVING_USD} with a new database engine.</div>`;
  } else {
    const nameOf = (id: string) => shortName(ds.services.find((x) => x.id === id)?.name ?? ds.models.find((x) => x.id === id)?.name ?? id);
    const engineOf = (id: string) => ds.services.find((x) => x.id === id)?.database_engine;
    const move = (sw: SwapPair) => `${nameOf(sw.from_id)} to ${nameOf(sw.to_id)}`;
    const line = (sw: SwapPair) => `${move(sw)} saves ${fmt(sw.savings_usd)}`;
    const serviceSwaps = res.cheaper_alternative.swaps.filter((sw) => sw.category !== 'llm');
    const joint = serviceSwaps.filter((sw) => sw.joint);
    const rewrites = serviceSwaps.filter((sw) => sw.category === 'database' && engineOf(sw.from_id) !== engineOf(sw.to_id));
    // A database on another engine can save more than the one suggested first.
    const further = simulateStack(ds, withSwaps(res.cheaper_alternative.swaps), 0, 0).cheaper_alternative.swaps
      .find((sw) => sw.category === 'database' && !sw.joint && engineOf(sw.from_id) !== engineOf(sw.to_id));
    const services = [
      ...(joint.length > 0 ? [`${listNames(joint.map(move))} together save ${fmt(joint[0].savings_usd)}. Changing only one saves less or can cost more`] : []),
      ...serviceSwaps.filter((sw) => !sw.joint).map(line),
      ...rewrites.map((sw) => `${nameOf(sw.to_id)} runs on ${engineOf(sw.to_id)}, not ${engineOf(sw.from_id)}, so you would have to rewrite your queries`),
      ...(further ? [`After that, ${nameOf(further.to_id)} would save ${fmt(further.savings_usd)} more, but it runs on ${engineOf(further.to_id)}, so you would have to rewrite your queries`] : []),
    ];
    const model = res.cheaper_alternative.swaps.filter((sw) => sw.category === 'llm').map(line);
    altBox.innerHTML = `${unfitNote}<div class="alt-banner">
      <div><strong>Save ${fmt(res.cheaper_alternative.monthly_savings_usd)}/mo (${fmt(res.cheaper_alternative.annual_savings_usd)}/yr)</strong>
        ${services.length > 0 ? `<div class="field-note">${esc(services.join('. '))}. Check the migration effort before you switch.</div>` : ''}
        ${model.length > 0 ? `<div class="field-note">${esc(model.join('. '))}. It is a cheaper model, so test its answers on your own prompts first.</div>` : ''}
      </div>
      <button id="btn-apply-swaps" class="btn btn-primary" type="button">Apply cheaper swaps</button>
    </div>`;
    el('btn-apply-swaps').addEventListener('click', () => {
      Object.assign(state, withSwaps(res.cheaper_alternative.swaps));
      syncControls();
      render();
    });
  }

  renderRanking();

  el('chart-scaling').innerHTML = renderScalingSvg(res.scaling_curve);
  el('chart-expiry').innerHTML = renderExpirySvg(res.expiry_cliff_24m, creditExpiryMonths);

  const activeProfile = loadCreditProfile();
  const profileNote = `<div class="field-note" style="margin-bottom:6px;">Active profile: <strong>${esc(formatProfileSummary(activeProfile))}</strong> (<a href="/credits/">change</a>)</div>`;
  const selectedIds = new Set([state.hosting_id, state.database_id, state.auth_id, state.email_id, state.llm_model_id]);
  const credReport = evaluateCredits(ds, { ...activeProfile, category: 'all' });
  const matches = ds.credits
    .filter((c) => c.covers_service_ids.some((id) => selectedIds.has(id)))
    .map((c) => credReport.items.find((i) => i.id === c.id)!)
    .filter(Boolean);
  el('matching-credits').innerHTML = profileNote + (matches.length === 0
    ? `<div class="field-note">No credit program covers these exact picks. See <a href="/credits/">all ${ds.credits.length} programs</a> for general cloud credits.</div>`
    : matches.map((m) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid var(--border);font-size:12.5px;flex-wrap:wrap;">
        <span><a href="/credits/${esc(m.id)}/"><strong>${esc(m.name)}</strong></a> <span class="badge ${m.eligibility === 'eligible' ? 'badge-ok' : 'badge-warn'}">${esc(m.status === 'open' ? m.eligibility : m.status)}</span></span>
        <span class="mono">${m.headline_value_usd > 0 ? `Realistic: $${m.realistic_value_usd.toLocaleString('en-US')} / Headline: $${m.headline_value_usd.toLocaleString('en-US')}` : 'No amount published'}</span>
      </div>`).join(''));
}

function bind(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = ds.presets.find((x) => x.id === btn.dataset.preset);
      if (!p) return;
      Object.assign(state, {
        hosting_id: p.hosting_id, database_id: p.database_id, auth_id: p.auth_id, email_id: p.email_id, llm_model_id: p.llm_model_id,
        mau: p.mau, seats: p.seats, db_gb: p.db_gb, db_memory_gb: p.db_memory_gb, requests_per_user: p.requests_per_user, egress_gb: p.egress_gb, emails_per_month: p.emails_per_month,
        ai_requests_per_day: p.ai_requests_per_day, avg_input_tokens: p.avg_input_tokens, avg_output_tokens: p.avg_output_tokens,
        cache_hit_pct: p.cache_hit_pct, commercial: p.commercial, need_soc2: p.need_soc2,
      });
      syncControls();
      render();
    });
  });

  const bindVal = (id: string, fn: (v: string) => void) => {
    el(id).addEventListener('input', (ev) => { fn((ev.target as HTMLInputElement).value); syncControls(); render(); });
  };
  // Never rewrite a number box while it is being typed in: "5" on the way to "5000" would be
  // bumped to the minimum and the remaining digits appended to it. Tidy up on blur or Enter.
  const bindNumber = (id: string, field: NumericField) => {
    const input = el<HTMLInputElement>(id);
    input.addEventListener('input', () => {
      const n = parseField(field, input.value);
      // Half-typed numbers can be too small, so they wait. One above the maximum is priced at the maximum.
      if (n === undefined || (n !== Number(input.value) && n !== LIMITS[field].max)) return;
      state[field] = n;
      render();
    });
    input.addEventListener('change', () => {
      const n = parseField(field, input.value) ?? state[field];
      const changed = n !== state[field];
      state[field] = n;
      syncControls();
      if (changed) afterPress(render);
    });
  };
  bindVal('sel-hosting', (v) => (state.hosting_id = v));
  bindVal('sel-db', (v) => (state.database_id = v));
  bindVal('sel-auth', (v) => (state.auth_id = v));
  bindVal('sel-email', (v) => (state.email_id = v));
  bindVal('sel-llm', (v) => (state.llm_model_id = v));
  bindVal('rng-mau', (v) => (state.mau = Number(v)));
  bindNumber('num-rpu', 'requests_per_user');
  bindNumber('num-seats', 'seats');
  bindNumber('num-db-gb', 'db_gb');
  bindVal('sel-db-mem', (v) => (state.db_memory_gb = Number(v)));
  bindNumber('num-egress', 'egress_gb');
  bindNumber('num-emails', 'emails_per_month');
  bindNumber('num-ai-req', 'ai_requests_per_day');
  bindNumber('num-in-tok', 'avg_input_tokens');
  bindNumber('num-out-tok', 'avg_output_tokens');
  bindVal('rng-cache', (v) => (state.cache_hit_pct = Number(v)));
  bindVal('sel-credit-offset', parseCreditOption);
  el<HTMLInputElement>('chk-commercial').addEventListener('change', (e) => { state.commercial = (e.target as HTMLInputElement).checked; render(); });
  el<HTMLInputElement>('chk-soc2').addEventListener('change', (e) => { state.need_soc2 = (e.target as HTMLInputElement).checked; render(); });

  // Back from another part of this page shows an older address: the stack on screen wins.
  window.addEventListener('popstate', () => writeStackToUrl(state));

  el('btn-copy-url').addEventListener('click', async () => {
    const btn = el('btn-copy-url');
    const url = writeStackToUrl(state);
    try {
      await navigator.clipboard.writeText(url);
      btn.textContent = 'Link copied';
    } catch {
      btn.textContent = 'Copy the link from the address bar';
    }
    setTimeout(() => { btn.textContent = 'Copy shareable link'; }, 2000);
  });

  el<HTMLFormElement>('waitlist-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const status = el('waitlist-status');
    const email = el<HTMLInputElement>('waitlist-email').value.trim();
    if (!email) return;
    const body = new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString();
    try {
      const res = await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
      if (res.ok) {
        status.textContent = `Subscribed ${email}. You will only receive alerts when tracked pricing or credit rules change.`;
        form.reset();
      } else {
        status.innerHTML = 'Form submission requires Netlify hosting. You can track every update right now via <a href="/changelog.xml">RSS (/changelog.xml)</a>.';
      }
    } catch {
      status.innerHTML = 'Network unavailable for form submit. Use the static <a href="/changelog.xml">RSS feed (/changelog.xml)</a> instead.';
    }
  });
}

parseCreditOption(el<HTMLSelectElement>('sel-credit-offset').value);
syncControls();
bind();
render();
