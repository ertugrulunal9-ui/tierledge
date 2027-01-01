import { uncheckedSinceLaunch } from './records';
import { evaluateCredits } from './credits';
import { esc } from './display';
import { reportIssueUrl } from './siteConfig';
import type { CreditProfile, Dataset } from './types';

const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

export interface CreditsView {
  eligible: string;
  headline: string;
  realistic: string;
  grid: string;
}

/** Everything the credits page prints for one profile. The build and the browser draw the page from the same strings. */
export function creditsView(ds: Pick<Dataset, 'credits'>, profile: CreditProfile): CreditsView {
  const unchecked = uncheckedSinceLaunch(ds);
  const report = evaluateCredits(ds, profile);
  const sorted = [...report.items].sort((a, b) => {
    const rank = (e: string) => (e === 'eligible' ? 0 : e === 'conditional_or_paused' ? 1 : 2);
    return rank(a.eligibility) - rank(b.eligibility) || b.realistic_value_usd - a.realistic_value_usd;
  });
  const grid = sorted.map((item) => {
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
        <div><span class="field-note">Advertised</span><div>${item.headline_value_usd > 0 ? usd(item.headline_value_usd) : 'None published'}</div></div>
        <div><span class="field-note">For you, our estimate</span><div><strong>${usd(item.realistic_value_usd)}</strong></div></div>
      </div>
      <p class="field-note" style="margin:6px 0;">${esc(full.field_note)}</p>
      <div style="font-size:11.5px;color:var(--ink-muted);">Check: ${esc(item.reason)} · ${unchecked?.id === full.id ? 'Not rechecked since' : 'Verified'} ${esc(full.last_verified)}</div>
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
  return { eligible: `${report.eligible_count} / ${report.items.length}`, headline: usd(report.headline_total_usd), realistic: usd(report.realistic_total_usd), grid };
}
