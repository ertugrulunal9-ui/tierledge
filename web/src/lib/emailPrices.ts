import type { NumberField } from '../scripts/numberInputs';
import { buildScenarioInputs } from './comparisons';
import { listNames, shortName, usd } from './display';
import { rankCategory, type RankedService } from './ranking';
import type { Dataset, Service, StackInput } from './types';

type Data = Pick<Dataset, 'services'>;

/** The calculator's state. `workers` says that the app already runs on Cloudflare Workers Paid. */
export type EmailState = Record<'emails' | 'seats' | 'news' | 'soc2' | 'workers', number>;
export const EMAIL_FIELDS: NumberField<keyof EmailState>[] = (['emails', 'seats', 'news', 'soc2', 'workers'] as const).map((key) => ({ key, id: `em-${key}`, param: key }));
/** Above this Postmark and others ask you to talk to sales. */
export const MAX_EMAILS = 3_000_000;
export const MAX_EMAIL_SEATS = 100;

const START: EmailState = { emails: 100_000, seats: 2, news: 0, soc2: 0, workers: 0 };
export const EMAIL_EXAMPLES: { id: string; label: string; state: EmailState }[] = [
  { id: 'grown', label: '100,000 emails', state: START },
  { id: 'small', label: '1,000 emails, one person', state: { ...START, emails: 1_000, seats: 1 } },
  { id: 'launch', label: '10,000 emails', state: { ...START, emails: 10_000 } },
  { id: 'team', label: '100,000 for a team of 5', state: { ...START, seats: 5 } },
  { id: 'big', label: '1 million emails', state: { ...START, emails: 1_000_000 } },
];

/** Cloudflare allows only emails that answer something a user did. */
export const isTransactionalOnly = (svc: Pick<Service, 'id'>): boolean => svc.id === 'cloudflare-email';

const count = (n: number) => n.toLocaleString('en-US');

const toInput = (s: EmailState): StackInput => ({
  ...buildScenarioInputs()[2].input,
  emails_per_month: s.emails, seats: s.seats, commercial: true, need_soc2: s.soc2 === 1,
  // Only decide whether Cloudflare's email comes with a Workers Paid plan that the app pays for anyway.
  hosting_id: s.workers === 1 ? 'cloudflare' : '',
  mau: s.workers === 1 ? 1_000_000 : 1_000,
});

/** Every email service for these emails, cheapest first. Services that cannot be used come last. */
export function rankEmail(ds: Data, s: EmailState): RankedService[] {
  return rankCategory(ds, 'email', toInput(s))
    .map((r) => (s.news === 1 && isTransactionalOnly(r.svc) ? { ...r, est: { ...r.est, fits: false } } : r))
    .sort((a, b) => Number(b.est.fits) - Number(a.est.fits));
}

/** What the same emails cost on the plan that a new Amazon SES account starts on. */
export function sesDefaultUsd(svc: Service, emails: number): number {
  return (emails / 1000) * svc.tiers.find((t) => t.id === 'essentials')!.overage_email_per_1k_usd;
}

export interface EmailCells {
  month: string;
  plan: string;
  detail: string;
}

export function emailCells(r: RankedService, s: EmailState): EmailCells {
  if (!r.est.fits) {
    const why = s.news === 1 && isTransactionalOnly(r.svc) ? 'It sends transactional email only, no newsletters.' : 'The SOC2 report of the vendor does not cover it.';
    return { month: s.news === 1 && isTransactionalOnly(r.svc) ? 'No newsletters' : 'Not covered by SOC2', plan: '', detail: why };
  }
  const first = r.svc.id === 'aws-ses' ? ` On Essentials these emails cost ${usd(sesDefaultUsd(r.svc, s.emails))}.` : '';
  return { month: usd(r.est.monthly_usd), plan: r.est.selected_tier, detail: `${r.est.caveat}${first}` };
}

/** One sentence about the two cheapest services. */
export function emailHeadline(rows: RankedService[], s: EmailState): string {
  const fits = rows.filter((r) => r.est.fits);
  const prices = [...new Set(fits.map((r) => r.est.monthly_usd))];
  const at = (price: number) => listNames(fits.filter((r) => r.est.monthly_usd === price).map((r) => shortName(r.svc.name)));
  const say = (price: number) => `${price === 0 ? 'nothing' : `${usd(price)} a month`} on ${at(price)}`;
  return `${count(s.emails)} email${s.emails === 1 ? '' : 's'} cost${s.emails === 1 ? 's' : ''} ${prices.slice(0, 2).map(say).join(', and ')}.`;
}
