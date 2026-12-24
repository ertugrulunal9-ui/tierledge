import type { CreditProfile, CreditProgram, CreditsReport, Dataset, EvaluatedCredit } from './types';

function companyRank(req: string): number {
  if (req === 'none' || req === 'not_stated') return 0;
  if (req === 'any_registered') return 1;
  if (req === 'us_or_eu') return 2;
  return 3;
}

function fundingRank(req: string): number {
  if (req === 'bootstrapped' || req === 'not_stated') return 0;
  if (req === 'accelerator_or_vc') return 1;
  if (req === 'vc_funded') return 2;
  return 3;
}

export function evaluateOneCredit(prog: CreditProgram, profile: CreditProfile): EvaluatedCredit {
  const userCompany = companyRank(profile.company_status);
  const needCompany = companyRank(prog.company_requirement);
  const userFunding = fundingRank(profile.funding_stage);
  const needFunding = fundingRank(prog.funding_requirement);
  const realistic = userFunding >= 1 ? prog.realistic_funded_value_usd : prog.realistic_solo_value_usd;

  let eligibility = 'eligible';
  let reason = 'Matches your company and funding profile.';

  if (prog.status === 'paused') {
    eligibility = 'conditional_or_paused';
    reason = 'Program applications are currently paused by the provider.';
  } else if (prog.status === 'waitlist') {
    eligibility = 'conditional_or_paused';
    reason = 'Program cohort is currently waitlisted or capacity-limited.';
  } else if (prog.status === 'unconfirmed') {
    eligibility = 'conditional_or_paused';
    reason = 'The provider has no public page for this program, so we cannot confirm it.';
  } else if (prog.student_or_oss_only && !profile.is_student_or_oss) {
    eligibility = 'ineligible';
    reason = 'Requires student enrollment or qualifying open-source maintainer status.';
  } else if (userCompany < needCompany) {
    eligibility = 'ineligible';
    reason = 'Requires an incorporated/registered company entity to apply.';
  } else if (userFunding < needFunding) {
    eligibility = 'ineligible';
    reason = 'Requires accelerator, VC partner, or institutional funding referral.';
  } else if (userCompany === 0 && prog.company_requirement === 'not_stated') {
    reason = 'Matches your funding profile. The provider does not say whether you need a registered company.';
  }

  return {
    id: prog.id,
    name: prog.name,
    provider: prog.provider,
    status: prog.status,
    eligibility,
    reason,
    headline_value_usd: prog.headline_value_usd,
    realistic_value_usd: eligibility === 'eligible' ? realistic : 0,
    expiry_months: prog.expiry_months,
    official_url: prog.official_url,
    last_verified: prog.last_verified,
  };
}

export function evaluateCredits(ds: Dataset, profile: CreditProfile): CreditsReport {
  const items = ds.credits
    .filter((c) => profile.category === 'all' || c.category === profile.category)
    .map((c) => evaluateOneCredit(c, profile));
  return {
    items,
    eligible_count: items.filter((i) => i.eligibility === 'eligible').length,
    headline_total_usd: items.reduce((s, i) => s + i.headline_value_usd, 0),
    realistic_total_usd: items.reduce((s, i) => s + i.realistic_value_usd, 0),
  };
}
