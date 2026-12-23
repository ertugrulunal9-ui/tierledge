import type { CreditProfile } from './types';

const STORAGE_KEY = 'tierledge_credit_profile';
const VALID_COMPANY = new Set(['none', 'any_registered', 'us_or_eu']);
const VALID_FUNDING = new Set(['bootstrapped', 'accelerator_or_vc', 'vc_funded']);
const VALID_CATEGORY = new Set(['all', 'cloud', 'infra', 'ai', 'tools']);

export const DEFAULT_PROFILE: CreditProfile = {
  company_status: 'any_registered',
  funding_stage: 'bootstrapped',
  is_student_or_oss: false,
  category: 'all',
};

export function loadCreditProfile(): CreditProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<CreditProfile>;
    return {
      company_status: parsed.company_status && VALID_COMPANY.has(parsed.company_status) ? parsed.company_status : DEFAULT_PROFILE.company_status,
      funding_stage: parsed.funding_stage && VALID_FUNDING.has(parsed.funding_stage) ? parsed.funding_stage : DEFAULT_PROFILE.funding_stage,
      is_student_or_oss: Boolean(parsed.is_student_or_oss),
      category: parsed.category && VALID_CATEGORY.has(parsed.category) ? parsed.category : DEFAULT_PROFILE.category,
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveCreditProfile(p: CreditProfile): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function formatProfileSummary(p: CreditProfile): string {
  const company = p.company_status === 'none'
    ? 'No company yet'
    : p.company_status === 'us_or_eu'
      ? 'US / EU entity'
      : 'Registered company';
  const funding = p.funding_stage === 'vc_funded'
    ? 'VC funded'
    : p.funding_stage === 'accelerator_or_vc'
      ? 'Accelerator / partner'
      : 'Bootstrapped';
  return p.is_student_or_oss ? `${company} · ${funding} · Student/OSS` : `${company} · ${funding}`;
}
