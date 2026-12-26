import credits from 'virtual:data/credits';
import models from 'virtual:data/models';
import presets from 'virtual:data/presets';
import services from 'virtual:data/services';
import { applyScheduledPrices } from '../lib/pricing';
import { loadCreditProfile } from '../lib/profileStore';
import { RANK_GROUPS, stackView, withSwaps } from '../lib/stackView';
import type { StackInput } from '../lib/types';
import { buildStackUrl, LIMITS, parseField, readStackFromUrl, writeStackToUrl, type NumericField } from '../lib/urlState';
import { afterPress } from './numberInputs';

const ds = applyScheduledPrices({ credits, models, presets, services }, new Date().toISOString().slice(0, 10));
const defaultPreset = ds.presets[0];
const state: StackInput = readStackFromUrl({ ...defaultPreset }, ds);
const openMath = new Set<string>();
let creditOffsetUsd = 1000;
let creditExpiryMonths = 12;
let announceTimer: number | undefined;
let drawn = false;

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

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

/** Draws the options again with working buttons. */
function drawRanking(html: string): void {
  const box = el('ranking');
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.rankId : undefined;
  box.innerHTML = html;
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
  const view = stackView(ds, state, { creditUsd: creditOffsetUsd, creditMonths: creditExpiryMonths, profile: loadCreditProfile(), openMath });
  el('kpi-monthly').textContent = view.monthly;
  el('kpi-annual').textContent = view.annual;
  el('kpi-cliffs').textContent = String(view.warnings);
  el('kpi-cliffs').classList.toggle('cliff', view.critical);
  el('kpi-savings').textContent = view.savings;
  el('kpi-savings').classList.toggle('ok', view.saves);
  el('kpi-alt-sub').textContent = view.savingsNote;
  el('bill-bar-total').textContent = `${view.monthly}/mo`;
  el('bill-bar-cliffs').textContent = view.warningsLabel;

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
  tbody.innerHTML = view.ledger;
  tbody.querySelectorAll<HTMLButtonElement>('[data-toggle-math]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleMath ?? '';
      if (openMath.has(id)) openMath.delete(id); else openMath.add(id);
      render();
      // The table was drawn again, so the button that had the focus is gone.
      tbody.querySelector<HTMLButtonElement>(`[data-toggle-math="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    });
  });

  el('cliff-container').innerHTML = view.cliffs;
  el('alt-container').innerHTML = view.alternatives;
  document.getElementById('btn-apply-swaps')?.addEventListener('click', () => {
    Object.assign(state, withSwaps(state, view.swaps));
    syncControls();
    render();
  });
  drawRanking(view.ranking);
  el('chart-scaling').innerHTML = view.scaling;
  el('chart-expiry').innerHTML = view.expiry;
  el('matching-credits').innerHTML = view.credits;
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
