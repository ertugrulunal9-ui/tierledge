import bundle from '../data/bundle.json';
import { verifiedRange } from '../lib/display';
import { lastDayBefore } from '../lib/pricing';
import { publicUpdates, UPDATE_LABEL, uncheckedSinceLaunch } from '../lib/records';
import { SITE_NAME, SITE_URL } from '../lib/siteConfig';
import { growth, growthFaq } from '../lib/serviceCalculator';
import { CONTROL, switchedOn } from '../lib/spendLimits';
import { rateLabel } from '../lib/payments';
import { planLine } from '../lib/storage';
import type { Dataset, Service } from '../lib/types';

export async function GET(): Promise<Response> {
  const latest = verifiedRange(bundle as Dataset).newest;
  const lines: string[] = [
    `# ${SITE_NAME} — Full Pricing & Credit Datasheet`,
    '',
    `Source: ${SITE_URL}/ | Last updated: ${latest} | License: Informational snapshot; always confirm official vendor pages.`,
    '',
    `## Services (${bundle.services.length})`,
    '',
  ];

  for (const s of bundle.services) {
    lines.push(`### ${s.name} (\`${s.id}\`, ${s.category})`);
    lines.push(`- URL: ${SITE_URL}/services/${s.id}/ | Official: ${s.official_url} | Verified: ${s.last_verified}`);
    if (s.cheaper_alternative_id) lines.push(`- Cheaper alternative: \`${s.cheaper_alternative_id}\``);
    lines.push(`- Field note: ${s.field_note}`);
    lines.push('- Tiers:');
    for (const t of s.tiers) {
      lines.push(`  - **${t.name}**: base $${t.base_usd}/mo, per-seat $${t.per_seat_usd} (${t.included_seats} incl.), commercial=${t.commercial_allowed}, soc2=${t.soc2_included}${t.testing_only ? ', testing only' : ''}. ${t.caveat}`);
    }
    const { q, a } = growthFaq(s as Service, growth(bundle as Dataset, s as Service));
    lines.push(`- ${q} ${a}`);
    if (s.cliffs.length > 0) {
      lines.push('- Cliffs:');
      for (const cl of s.cliffs) {
        lines.push(`  - [${cl.severity.toUpperCase()}] ${cl.headline}: ${cl.detail}`);
      }
    }
    lines.push('');
  }

  lines.push(`## Object Storage (${bundle.storage.length})`, '', 'Price steps count the GB after the included ones.', '');
  for (const s of bundle.storage) {
    lines.push(`- **${s.name}** (\`${s.id}\`): ${s.plans.map(planLine).join(' | ')}. Verified ${s.last_verified} at ${s.official_url}. ${s.note}`);
  }
  lines.push('');

  lines.push(`## Payment Fees (${bundle.payments.length})`, '', 'Percent of what the customer pays, sales tax included, plus a fixed fee per sale.', '');
  for (const s of bundle.payments) {
    const extra = [s.international_pct > 0 && `+${s.international_pct}% cards from outside the US`, s.subscription_pct > 0 && `+${s.subscription_pct}% subscriptions`].filter(Boolean).join(', ');
    lines.push(`- **${s.name}** (\`${s.id}\`): ${rateLabel(s)}${extra ? `, ${extra}` : ''}. Payout: ${s.payout.note} Verified ${s.last_verified} at ${s.official_url}. ${s.note}${s.moving_offer ? ` ${s.moving_offer.detail}` : ''}`);
  }
  lines.push('');

  lines.push(`## LLM API Models (${bundle.models.length} current, ${bundle.older_models.length} older)`, '');
  for (const m of [...bundle.models, ...bundle.older_models]) {
    const lc = m.long_context_threshold_tokens
      ? ` | long-context >${m.long_context_threshold_tokens} tok: $${m.long_context_input_per_1m_usd}/$${m.long_context_output_per_1m_usd}`
      : '';
    const next = m.scheduled_price
      ? ` through ${lastDayBefore(m.scheduled_price.effective_date)} | from ${m.scheduled_price.effective_date}: $${m.scheduled_price.input_per_1m_usd} in / $${m.scheduled_price.output_per_1m_usd} out / $${m.scheduled_price.cached_input_per_1m_usd} cached`
      : '';
    const older = m.successor_id ? ` | older model, newer: \`${m.successor_id}\`${m.successor_extra_tokens_pct ? `, which counts about ${m.successor_extra_tokens_pct}% more tokens for the same text` : ''}` : '';
    const alt = m.cheaper_alternative_id ? ` | cheaper alt: \`${m.cheaper_alternative_id}\`` : '';
    lines.push(`- **${m.provider} ${m.name}** (\`${m.id}\`): $${m.input_per_1m_usd} in / $${m.output_per_1m_usd} out / $${m.cached_input_per_1m_usd} cached per 1M${next}${lc}${older}${alt}. Verified ${m.last_verified}. ${m.field_note}`);
  }
  lines.push('');

  lines.push(`## Spending Limits (${bundle.spend_limits.length} services)`, '', 'Can it stop at your budget?', '');
  for (const l of (bundle as Dataset).spend_limits) {
    const facts = [switchedOn(l), l.still_billed && `Still billed: ${l.still_billed}`, l.delay && `Delay: ${l.delay}`, l.free_plan && `Free plan: ${l.free_plan}`, l.setup && `Where to set it: ${l.setup}`, l.promise && `Attacks and refunds: ${l.promise}`];
    lines.push(`- **${l.name}** (${CONTROL[l.control].label}): ${[l.summary, ...facts].filter(Boolean).map((s) => `${String(s).replace(/\.$/, '')}.`).join(' ')} Checked ${l.last_verified} at ${l.sources[0]}`);
  }
  lines.push('');

  lines.push(`## Startup Credit Programs (${bundle.credits.length})`, '');
  const unchecked = uncheckedSinceLaunch(bundle as Dataset);
  for (const c of bundle.credits) {
    lines.push(`### ${c.name} (\`${c.id}\`, status: ${c.status})`);
    lines.push(`- URL: ${SITE_URL}/credits/${c.id}/ | Official: ${c.official_url} | Verified: ${c.last_verified}`);
    if (c.id === unchecked?.id) lines.push(`- Not rechecked since launch: ${c.provider}'s page blocks our agents. Confirm the amounts and rules there.`);
    lines.push(`- Amounts: Headline $${c.headline_value_usd.toLocaleString('en-US')} | Realistic solo $${c.realistic_solo_value_usd.toLocaleString('en-US')} | Realistic funded $${c.realistic_funded_value_usd.toLocaleString('en-US')} | Expiry: ${c.expiry_months === null ? 'not stated' : `${c.expiry_months} months`}`);
    lines.push(`- Requirements: company=${c.company_requirement}, funding=${c.funding_requirement}, student_or_oss_only=${c.student_or_oss_only}, custom_domain_email=${c.requires_custom_domain_email ?? 'not stated'}, live_website=${c.requires_live_website ?? 'not stated'}`);
    lines.push(`- Field note: ${c.field_note}`);
    if (c.exclusions.length > 0) lines.push(`- Exclusions: ${c.exclusions.join(' ')}`);
    if (c.common_rejection_reasons.length > 0) lines.push(`- Common rejections: ${c.common_rejection_reasons.join(' ')}`);
    lines.push('');
  }

  lines.push(`## Corrections and Price Changes (${bundle.updates.length})`, '');
  for (const u of publicUpdates(bundle as Dataset)) {
    lines.push(`- ${u.date} ${UPDATE_LABEL[u.kind]}, ${u.record.name} (\`${u.record_id}\`). Before: ${u.before} Now: ${u.after}`);
  }
  lines.push('');

  lines.push('## Launch Notes', '');
  for (const ch of bundle.changelog) {
    lines.push(`- ${ch.date} (\`${ch.scope}\`): ${ch.note}`);
  }
  lines.push('');

  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
