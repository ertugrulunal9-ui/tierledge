import { modelSlug } from './display';
import type { Dataset, RecordUpdate } from './types';

export interface TrackedRecord {
  kind: 'service' | 'payments' | 'storage' | 'model' | 'credit';
  id: string;
  name: string;
  verified: string;
  /** The vendor's own page. */
  url: string;
  /** Our page about it. */
  path: string;
}

/** Every record a visitor can look up, in the order of the freshness table. */
export function trackedRecords(ds: Dataset): TrackedRecord[] {
  return [
    ...ds.services.map((s) => ({ kind: 'service' as const, id: s.id, name: s.name, verified: s.last_verified, url: s.official_url, path: `/services/${s.id}/` })),
    ...ds.payments.map((s) => ({ kind: 'payments' as const, id: s.id, name: s.name, verified: s.last_verified, url: s.official_url, path: '/payment-fees/' })),
    ...ds.storage.map((s) => ({ kind: 'storage' as const, id: s.id, name: s.name, verified: s.last_verified, url: s.official_url, path: '/storage-pricing/' })),
    ...[...ds.models, ...ds.older_models].map((m) => ({ kind: 'model' as const, id: m.id, name: m.name, verified: m.last_verified, url: m.official_url, path: `/llm/${modelSlug(m)}/` })),
    ...ds.credits.map((c) => ({ kind: 'credit' as const, id: c.id, name: c.name, verified: c.last_verified, url: c.official_url, path: `/credits/${c.id}/` })),
  ];
}

export const UPDATE_LABEL: Record<RecordUpdate['kind'], string> = {
  correction: 'Correction',
  vendor_change: 'Vendor change',
};

export interface PublicUpdate extends RecordUpdate {
  /** Stable: links and RSS entries use it. */
  anchor: string;
  record: TrackedRecord;
}

/** Corrections of published records and changes by vendors, newest first. */
export function publicUpdates(ds: Dataset): PublicUpdate[] {
  const records = new Map(trackedRecords(ds).map((r) => [r.id, r]));
  return ds.updates.map((u) => ({
    ...u,
    anchor: `${u.date}-${u.record_id.replace(/[^a-z0-9]+/g, '-')}`,
    record: records.get(u.record_id)!,
  }));
}

/** The first data set, December 20, 2026. Counts of corrections are read against it, not against records added later. */
export const LAUNCH = { services: 17, models: 12, credits: 20 };

/** Its page refuses our agents, so nobody has compared the record with it since launch. Undefined once that changes. */
export const uncheckedSinceLaunch = (ds: Dataset) => ds.credits.find((c) => c.id === 'scaleway-startup' && c.last_verified === '2026-12-20');

/** How many records of each kind we had to correct. A record that was wrong twice counts once. */
export function correctedRecords(ds: Dataset): (kind: TrackedRecord['kind']) => number {
  const wrong = new Map(publicUpdates(ds).filter((u) => u.kind === 'correction').map((u) => [u.record_id, u.record.kind]));
  return (kind) => [...wrong.values()].filter((k) => k === kind).length;
}
