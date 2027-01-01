import { estimateSso } from './toolPricing';
import type { Dataset, Service, SsoEstimate } from './types';

/** Largest values the page prices: every published plan covers up to 100,000 users in total. */
export const SSO_LIMITS = { customers: 100, users: 1000 };
export const SSO_START = { customers: 10, users: 20 };

export interface SsoRow {
  svc: Service;
  est: SsoEstimate | undefined;
}

/** Cheapest first. Services without a published price for this size come last. */
export function rankSso(ds: Pick<Dataset, 'services'>, customers: number, users: number): SsoRow[] {
  return ds.services
    .filter((s) => s.sso)
    .map((svc) => ({ svc, est: estimateSso(svc, customers, users) }))
    .sort((a, b) => (a.est?.monthly_usd ?? Infinity) - (b.est?.monthly_usd ?? Infinity) || a.svc.name.localeCompare(b.svc.name));
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** "10 customers with 20 SSO users each (200 users)". */
export function describeSso(customers: number, users: number): string {
  return `${count(customers, 'customer', 'customers')} with ${count(users, 'SSO user', 'SSO users')}${customers === 1 ? '' : ` each (${count(customers * users, 'user', 'users')})`}`;
}
