import type { Dataset, SpendControl, SpendLimit } from './types';

export const LIMIT_GROUPS = [
  { id: 'hosting', title: 'Hosting' },
  { id: 'database', title: 'Databases' },
  { id: 'llm', title: 'LLM APIs' },
  { id: 'cloud', title: 'Cloud accounts and file storage' },
  { id: 'auth', title: 'Sign-in' },
  { id: 'email', title: 'Email' },
] as const;

export const CONTROL: Record<SpendControl, { label: string; badge: string; meaning: string }> = {
  stops: { label: 'Yes', badge: 'badge-ok', meaning: 'Your live service stops at an amount you set, or at the quota of your plan.' },
  prepaid: { label: 'Yes, prepaid', badge: 'badge-ok', meaning: 'You pay first, and requests fail when the balance is used up.' },
  free: { label: 'No usage charges', badge: 'badge-ok', meaning: 'The vendor names no charge for more use.' },
  partly: { label: 'Partly', badge: 'badge-warn', meaning: 'Only some products or plans have a limit.' },
  traffic: { label: 'Only traffic can grow', badge: 'badge-warn', meaning: 'The price is fixed, but nothing stops extra traffic.' },
  alerts: { label: 'No, emails only', badge: 'badge-cliff', meaning: 'The vendor writes to you, and usage goes on.' },
  none: { label: 'No', badge: 'badge-cliff', meaning: 'We found neither a limit nor an alert in the docs.' },
};
export const ORDER = Object.keys(CONTROL) as SpendControl[];

/** Most protective first, then by name. */
export const byControl = (list: SpendLimit[]): SpendLimit[] =>
  [...list].sort((a, b) => ORDER.indexOf(a.control) - ORDER.indexOf(b.control) || a.name.localeCompare(b.name));

export const limitOf = (ds: Dataset, id: string): SpendLimit | undefined => ds.spend_limits.find((l) => l.covers.includes(id));

/** What a reader has to do to be protected, or null when nothing can be switched on. */
export function switchedOn(l: SpendLimit): string | null {
  if (l.on_by_default === null) return null;
  return l.on_by_default ? 'On by default' : 'Off until you set it';
}
