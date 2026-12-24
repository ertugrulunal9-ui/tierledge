import rawBundle from '../data/bundle.json';
import { evaluateCredits } from '../lib/credits';
import { loadCreditProfile, saveCreditProfile } from '../lib/profileStore';
import { reportIssueUrl } from '../lib/siteConfig';
import type { CreditProfile, Dataset } from '../lib/types';

const ds = rawBundle as Dataset;
const profile: CreditProfile = loadCreditProfile();

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

const fltCompany = document.getElementById('flt-company') as HTMLSelectElement;
const fltFunding = document.getElementById('flt-funding') as HTMLSelectElement;
const fltCategory = document.getElementById('flt-category') as HTMLSelectElement;
const fltStudent = document.getElementById('flt-student') as HTMLInputElement;

function syncInputs(): void {
  fltCompany.value = profile.company_status;
  fltFunding.value = profile.funding_stage;
  fltCategory.value = profile.category;
  fltStudent.checked = profile.is_student_or_oss;
}

function render(): void {
  saveCreditProfile(profile);
  const report = evaluateCredits(ds, profile);
  document.getElementById('sum-eligible')!.textContent = `${report.eligible_count} / ${report.items.length}`;
  document.getElementById('sum-headline')!.textContent = usd(report.headline_total_usd);
  document.getElementById('sum-realistic')!.textContent = usd(report.realistic_total_usd);

  const grid = document.getElementById('credits-grid')!;
  const sorted = [...report.items].sort((a, b) => {
    const rank = (e: string) => (e === 'eligible' ? 0 : e === 'conditional_or_paused' ? 1 : 2);
    return rank(a.eligibility) - rank(b.eligibility) || b.realistic_value_usd - a.realistic_value_usd;
  });

  grid.innerHTML = sorted.map((item) => {
    const full = ds.credits.find((c) => c.id === item.id)!;
    const badgeCls = item.eligibility === 'eligible'
      ? 'badge-ok'
      : item.eligibility === 'conditional_or_paused'
        ? 'badge-warn'
        : 'badge-neutral';
    const badgeTxt = item.status !== 'open'
      ? item.status
      : item.eligibility === 'eligible'
        ? 'Eligible'
        : 'Not eligible';
    const issueUrl = reportIssueUrl(`Outdated credit rule: ${full.id}`, `Source: ${full.official_url}\nLast verified: ${full.last_verified}`);
    return `<article class="credit-card ${item.eligibility === 'ineligible' ? 'ineligible' : ''}">
      <div class="credit-head">
        <div>
          <a href="/credits/${esc(full.id)}/"><strong>${esc(full.name)}</strong></a>
          <div class="field-note">${esc(full.provider)} · ${esc(full.category)}${full.expiry_months === null ? '' : ` · expires ${full.expiry_months} mo`}</div>
        </div>
        <span class="badge ${badgeCls}">${esc(badgeTxt)}</span>
      </div>
      <div class="credit-money">
        <div><span class="field-note">Headline</span><div>${item.headline_value_usd > 0 ? usd(item.headline_value_usd) : 'None published'}</div></div>
        <div><span class="field-note">Realistic for you</span><div><strong>${usd(item.realistic_value_usd)}</strong></div></div>
      </div>
      <p class="field-note" style="margin:6px 0;">${esc(full.field_note)}</p>
      <div style="font-size:11.5px;color:var(--ink-muted);">Check: ${esc(item.reason)} · Verified ${esc(full.last_verified)}</div>
      <details class="credit-details">
        <summary>Fine print, exclusions &amp; rejection reasons</summary>
        <div style="margin-top:8px;font-size:12px;">
          <strong>Exclusions:</strong>
          <ul style="margin:4px 0 8px;padding-left:18px;">${full.exclusions.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
          ${full.common_rejection_reasons.length === 0 ? '' : `<strong>Common rejection reasons:</strong>
          <ul style="margin:4px 0 8px;padding-left:18px;">${full.common_rejection_reasons.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`}
          <div style="display:flex;gap:12px;flex-wrap:wrap;">
            <a href="/credits/${esc(full.id)}/">Full eligibility sheet</a>
            <a href="${esc(full.official_url)}" target="_blank" rel="noopener noreferrer">Official application page</a>
            <a href="${esc(issueUrl)}" target="_blank" rel="noopener noreferrer">Report outdated rule</a>
          </div>
        </div>
      </details>
    </article>`;
  }).join('');
}

fltCompany.addEventListener('change', (e) => { profile.company_status = (e.target as HTMLSelectElement).value; render(); });
fltFunding.addEventListener('change', (e) => { profile.funding_stage = (e.target as HTMLSelectElement).value; render(); });
fltCategory.addEventListener('change', (e) => { profile.category = (e.target as HTMLSelectElement).value; render(); });
fltStudent.addEventListener('change', (e) => { profile.is_student_or_oss = (e.target as HTMLInputElement).checked; render(); });

syncInputs();
render();
