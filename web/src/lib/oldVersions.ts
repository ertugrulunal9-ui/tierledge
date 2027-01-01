import type { NumberField } from '../scripts/numberInputs';
import { listNames, longDate, planPrice } from './display';
import { estimateOldVersion } from './toolPricing';
import type { Dataset, OldVersion, OldVersionEstimate, OldVersionOffer, OldVersionRegion } from './types';

type Data = Pick<Dataset, 'old_versions'>;

/** The calculator's state. `version` and `region` are places in their lists, so the address uses names for them. */
export type OldVersionState = Record<'version' | 'vcpus' | 'servers' | 'months' | 'region', number>;
export const OLD_VERSION_FIELDS: NumberField<keyof OldVersionState>[] = (['version', 'vcpus', 'servers', 'months', 'region'] as const).map((key) => ({ key, id: `ov-${key}`, param: key }));
export const MAX_VCPUS = 192;
export const MAX_SERVERS = 100;
export const MAX_MONTHS = 36;
export const REGIONS = [
  { id: 'us', label: 'US' },
  { id: 'eu', label: 'Frankfurt' },
] as const;

export interface VersionChoice {
  engine: string;
  version: string;
  /** "postgresql-14", for the address. */
  name: string;
}

/** Every version that a host charges for or will, newest first, PostgreSQL before MySQL. */
export function versionChoices(ds: Data): VersionChoice[] {
  const engines = [...new Set(ds.old_versions.map((o) => o.engine))];
  return engines.flatMap((engine) => {
    const versions = new Set(ds.old_versions.filter((o) => o.engine === engine).flatMap((o) => o.versions.map((v) => v.version)));
    return [...versions].sort((a, b) => Number(b) - Number(a)).map((version) => ({ engine, version, name: `${engine.toLowerCase()}-${version}` }));
  });
}

const EXAMPLES: { id: string; label: string; version: string; state: Omit<OldVersionState, 'version'> }[] = [
  { id: 'pg14', label: 'PostgreSQL 14', version: 'postgresql-14', state: { vcpus: 2, servers: 1, months: 6, region: 0 } },
  { id: 'pg13', label: 'PostgreSQL 13', version: 'postgresql-13', state: { vcpus: 2, servers: 1, months: 6, region: 0 } },
  { id: 'mysql8', label: 'MySQL 8.0', version: 'mysql-8.0', state: { vcpus: 2, servers: 1, months: 6, region: 0 } },
  { id: 'mysql57', label: 'MySQL 5.7, 4 vCPU and a standby', version: 'mysql-5.7', state: { vcpus: 4, servers: 2, months: 6, region: 0 } },
];
export function oldVersionExamples(ds: Data): { id: string; label: string; state: OldVersionState }[] {
  const choices = versionChoices(ds);
  return EXAMPLES.map(({ id, label, version, state }) => ({ id, label, state: { ...state, version: choices.findIndex((c) => c.name === version) } }));
}

/** The same day some months later, or the last day of a shorter month. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last))).toISOString().slice(0, 10);
}

export interface OldVersionRow {
  offer: OldVersionOffer;
  region: OldVersionRegion;
  version: OldVersion;
  est: OldVersionEstimate;
  /** The price of a month today, or the first one when the charge has not begun. */
  month: number;
  /** The day on which that price starts, and whether it has. "about" is before a day that we counted. */
  since: string;
  about: '' | 'about ';
  charged: boolean;
  /** Extended support is over before the upgrade. */
  early: boolean;
}

/** What one version costs extra at each host that still runs it on `today`. */
export function oldVersionRows(ds: Data, s: OldVersionState, today: string): OldVersionRow[] {
  const choice = versionChoices(ds)[s.version];
  return ds.old_versions
    .filter((o) => o.engine === choice.engine)
    .flatMap((offer) => offer.versions.filter((v) => v.version === choice.version && v.end >= today).map((version) => ({ offer, version })))
    .map(({ offer, version }) => {
      const region = offer.regions.find((r) => r.id === REGIONS[s.region].id)!;
      const until = addMonths(today, s.months);
      const est = estimateOldVersion(region, version, { vcpus: s.vcpus, servers: s.servers, from: today, until });
      const dear = version.third !== null && version.third <= today && est.third_usd !== null;
      return { offer, region, version, est, month: dear ? est.third_usd! : est.first_usd, since: dear ? version.third! : version.from, about: dear && offer.third_counted ? 'about ' : '', charged: version.from <= today, early: version.end < until };
    });
}

/** When the price rises and when extended support ends. */
export function oldVersionDates({ version, offer, est, charged, since, about, early }: OldVersionRow): string {
  const next = version.third !== null && since !== version.third ? `, and ${planPrice(est.third_usd!)} from ${offer.third_counted ? 'about ' : ''}${longDate(version.third)}` : '';
  return `${charged ? 'Since' : 'From'} ${about}${longDate(since)}${next}. Ends ${longDate(version.end)}${early ? ', before your upgrade' : ''}.`;
}

const serversText = (s: OldVersionState): string => (s.servers === 1 ? '' : `${s.servers} servers with `);

/** One sentence with each host's price and the day it starts. */
export function oldVersionHeadline(rows: OldVersionRow[], ds: Data, s: OldVersionState): string {
  const choice = versionChoices(ds)[s.version];
  const what = `${choice.engine} ${choice.version} on ${serversText(s)}${s.vcpus} vCPU${s.servers === 1 ? '' : ' each'}`;
  if (rows.length === 0) return `${what}: no host here runs this version any more.`;
  const groups: { price: string; when: string; names: string[] }[] = [];
  for (const r of rows) {
    const [price, when] = [planPrice(r.month), `${r.charged ? 'since' : 'from'} ${r.about}${longDate(r.since)}`];
    const same = groups.find((g) => g.price === price && g.when === when);
    if (same) same.names.push(r.offer.service);
    else groups.push({ price, when, names: [r.offer.service] });
  }
  const parts = groups.map((g, i) => `${g.price}${i === 0 ? ' a month extra' : ''} at ${listNames(g.names)} ${g.when}`);
  return `${what} costs ${parts.length > 1 ? `${parts.slice(0, -1).join('; ')}; and ${parts[parts.length - 1]}` : parts[0]}.`;
}

export const serviceAnchor = (service: string): string => service.toLowerCase().replace(/ /g, '-');
