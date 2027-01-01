import { listNames, longDate, modelSlug, rate } from './display';
import { closingLlms } from './shutdowns';
import type { ComingChange, Dataset } from './types';

/** A line of the list: an announced change, or models that close on the same day. */
export interface PlannedChange extends Omit<ComingChange, 'kind' | 'last_verified'> {
  kind: ComingChange['kind'] | 'model';
  /** The vendor only says that it does not happen before `date`. */
  earliest: boolean;
  /** The names a program calls a closing model by, where the title does not have them all. */
  names: string[];
  verified: string;
}

/** A change with a day of its own. */
export type DatedChange = PlannedChange & { date: string };

export const KIND: Record<PlannedChange['kind'], { label: string; badge: string }> = {
  price: { label: 'New price', badge: 'badge-warn' },
  billing: { label: 'No longer free', badge: 'badge-warn' },
  surcharge: { label: 'Extra charge', badge: 'badge-warn' },
  offer: { label: 'Offer ends', badge: 'badge-neutral' },
  terms: { label: 'New default', badge: 'badge-neutral' },
  closes: { label: 'Closes', badge: 'badge-cliff' },
  model: { label: 'Model closes', badge: 'badge-cliff' },
};

/** An offer in the list of what took effect is over. */
export const kindLabel = (kind: PlannedChange['kind'], stage: string): string => (kind === 'offer' && stage === 'recent' ? 'Offer ended' : KIND[kind].label);

export const closes = (c: Pick<PlannedChange, 'kind'>): boolean => c.kind === 'closes' || c.kind === 'model';

/** Where we price what replaces a model that is not a chat model. */
const KIND_PATH: Record<string, string> = {
  'Text to speech': '/text-to-speech-pricing/',
  'Speech to text': '/speech-to-text-pricing/',
  Speech: '/speech-to-text-pricing/',
  Images: '/image-generation-pricing/',
  Embeddings: '/embedding-pricing/',
};

/** "gpt-4o" stands for "gpt-4o-2024-08-06" too. */
const plainNames = (names: string[]) => names.filter((n) => !names.some((other) => n !== other && n.startsWith(`${other}-20`)));

/** All that is announced, first day first. What has no day yet comes last. */
export function plannedChanges(ds: Pick<Dataset, 'coming_changes' | 'closing_models' | 'older_models' | 'models'>): PlannedChange[] {
  const rows: PlannedChange[] = ds.coming_changes.map(({ last_verified, ...c }) => ({ ...c, earliest: false, names: [], verified: last_verified }));

  const groups = new Map<string, ReturnType<typeof closingLlms>>();
  for (const m of closingLlms(ds)) {
    const key = `${m.provider} ${m.shutdown.date} ${m.successor_id}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  for (const group of groups.values()) {
    const [m] = group;
    const next = ds.models.find((x) => x.id === m.successor_id)!;
    rows.push({
      id: `closes-${modelSlug(m)}`,
      vendor: m.provider,
      title: listNames(group.map((x) => x.name)),
      date: m.shutdown.date,
      when: '',
      until: null,
      kind: 'model',
      prices: [],
      change: `${m.provider} recommends ${next.name} instead, at ${rate(next.input_per_1m_usd)} in and ${rate(next.output_per_1m_usd)} out per 1M tokens.`,
      who: '',
      action: '',
      path: group.length === 1 ? `/llm/${modelSlug(m)}/` : '/llm/shutdown-dates/',
      service_ids: [],
      in_totals: false,
      sources: [m.shutdown.source_url],
      earliest: m.shutdown.earliest,
      names: group.flatMap((x) => x.shutdown.api_names),
      verified: group.map((x) => x.last_verified).sort()[0],
    });
  }
  for (const c of ds.closing_models) {
    rows.push({
      id: `closes-${c.id}`,
      vendor: c.provider,
      title: listNames(plainNames(c.api_names)),
      date: c.date,
      when: '',
      until: null,
      kind: 'model',
      prices: [],
      change: [`${c.kind}.`, c.replacement && `${c.provider} recommends ${c.replacement} instead.`, c.note].filter(Boolean).join(' '),
      who: '',
      action: '',
      path: KIND_PATH[c.kind] ?? '/llm/shutdown-dates/',
      service_ids: [],
      in_totals: false,
      sources: [c.source_url],
      earliest: c.earliest,
      names: plainNames(c.api_names).length < c.api_names.length ? c.api_names : [],
      verified: c.last_verified,
    });
  }
  // Prices before closing models on the same day. The sort keeps the order of the data otherwise.
  return rows.sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || Number(a.kind === 'model') - Number(b.kind === 'model'));
}

export const isDated = (c: PlannedChange): c is DatedChange => c.date !== null;

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/** The first day on which it costs more: an offer still holds on its last day. */
export const dearFrom = (c: Pick<DatedChange, 'kind' | 'date'>): string => (c.kind === 'offer' ? new Date(Date.parse(`${c.date}T00:00:00Z`) + DAY).toISOString().slice(0, 10) : c.date);

/** How long the page keeps what has taken effect. */
export const RECENT_DAYS = 60;

type Timed = Pick<PlannedChange, 'date' | 'earliest' | 'until'>;

/** In the order in which they were complete. */
export const byEnd = <T extends Pick<Timed, 'date' | 'until'>>(rows: T[]): T[] =>
  [...rows].sort((a, b) => (a.until ?? a.date ?? '').localeCompare(b.until ?? b.date ?? ''));

/**
 * Where a change stands on a day: still ahead, in effect for a short or a long time, or open because nobody knows its day.
 * An offer counts as ahead on its last day, and so does a change that arrives over some weeks.
 */
export function stageOn({ date, earliest, until }: Timed, today: string): 'ahead' | 'recent' | 'past' | 'open' {
  if (date === null) return 'open';
  const last = until ?? date;
  if (last >= today) return 'ahead';
  if (earliest) return 'open';
  return days(last, today) <= RECENT_DAYS ? 'recent' : 'past';
}

/** "tomorrow", "in 12 days", "in 3 months", "2 days ago". */
export function dueText({ date, earliest, until }: Timed & { date: string }, today: string): string {
  if (until && date < today && until >= today) return 'under way';
  const n = days(today, until && until < today ? until : date);
  if (n < 0 && earliest) return 'any day now';
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n < 0) return n === -1 ? 'yesterday' : `${-n} days ago`;
  return n < 60 ? `in ${n} days` : `in ${Math.round(n / 30.44)} months`;
}

/** A service page leaves out what is long in effect, and offers that are over. */
export const isCurrent = (c: Timed & Pick<PlannedChange, 'kind'>, today: string): boolean => {
  const stage = stageOn(c, today);
  return stage !== 'past' && !(c.kind === 'offer' && stage === 'recent');
};

/** What the vendors of some services have announced. */
export const changesOf = (ds: Parameters<typeof plannedChanges>[0], ids: string[], today: string): PlannedChange[] =>
  plannedChanges(ds).filter((c) => c.service_ids.some((id) => ids.includes(id)) && isCurrent(c, today));

const lower = (s: string) => (/^(The|Some|Writing|Lower|Fast|Logs|Promotional) /.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/** A change inside a sentence. */
export const inText = (c: Pick<PlannedChange, 'title' | 'vendor'>): string => `${lower(c.title)} (${c.vendor})`;

/** What lies ahead on a day, in two sentences. The rows have to be in the order of their dates. */
export function aheadText(rows: { date: string; until: string | null; closing: boolean; name: string }[], today: string): string {
  const ahead = rows.filter((r) => (r.until ?? r.date) >= today);
  if (ahead.length === 0) return 'No change with a date lies ahead.';
  const closing = ahead.filter((r) => r.closing).length;
  const first = ahead.find((r) => r.date >= today) ?? ahead[0];
  const next = ahead.filter((r) => r.date === first.date);
  const names = (part: typeof next) => listNames([...new Set(part.map((r) => r.name))]);
  return `${ahead.length} ${ahead.length === 1 ? 'change lies' : 'changes lie'} ahead: ${ahead.length - closing} to what you pay and ${closing} ${closing === 1 ? 'shutdown' : 'shutdowns'} of products or models. ${
    next.length > 2 ? `On ${longDate(next[0].date)} alone there are ${next.length}, among them ${names(next.slice(0, 2))}.` : `The next day to know is ${longDate(next[0].date)}: ${names(next)}.`}`;
}

/** "Jan 6", "Jan 1 to Feb 1", or "Until Jan 3" for the last day of an offer. */
export function dayLabel(c: Pick<PlannedChange, 'kind' | 'earliest'> & { date: string; until?: string | null }): string {
  const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const day = c.until ? `${short(c.date)} to ${short(c.until)}` : short(c.date);
  return c.kind === 'offer' ? `Until ${day}` : c.earliest ? `Not before ${day}` : day;
}

/** "from $0.015 to $0.0185 per GB a month (+23%)", "from free to $1.20 per 1M events", "$0.07 more per vCPU and hour". */
export function priceStep(p: ComingChange['prices'][number], kind: PlannedChange['kind']): string {
  if (kind === 'surcharge') return `${rate(p.after_usd)} more ${p.unit}`;
  if (p.before_usd === 0) return `from free to ${rate(p.after_usd)} ${p.unit}`;
  const pct = Math.round((p.after_usd / p.before_usd - 1) * 100);
  return `from ${rate(p.before_usd)} to ${rate(p.after_usd)} ${p.unit} (${pct > 0 ? '+' : ''}${pct}%)`;
}

export const vendorSlug = (vendor: string): string => vendor.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** The calendar file of a vendor, of the closing models ("models"), or of everything. */
export const calendarPath = (slug: string): string => `/calendar/${slug || 'all'}.ics`;

/** The headline of a change on its own, as in a calendar. */
export function eventTitle(c: DatedChange): string {
  const of = c.title.startsWith('The ') ? `the ${c.title.slice(4)}` : c.title;
  switch (c.kind) {
    case 'model':
      return `${c.vendor} ${c.earliest ? 'may close' : 'closes'} ${of}`;
    case 'closes':
      return c.id === 'lemon-squeezy-closes' ? 'Lemon Squeezy closes' : `${c.vendor} ends: ${of}`;
    case 'offer':
      return `Last day at ${c.vendor}: ${of}`;
    case 'billing':
      return `${c.vendor} starts to bill: ${of}`;
    case 'surcharge':
      return `Extra charge at ${c.vendor}: ${of}`;
    case 'price':
      return `New price at ${c.vendor}: ${of}`;
    case 'terms':
      return `Changes at ${c.vendor}: ${of}`;
  }
}

/** The days ahead on which something changes, with the first two headlines of each. */
export function nextDays(rows: DatedChange[], today: string): { date: string; titles: string[]; more: number }[] {
  const days = [...new Set(rows.map((r) => r.date))].filter((d) => d >= today);
  return days.map((date) => {
    const titles = rows.filter((r) => r.date === date).map(eventTitle);
    return { date, titles: titles.length === 3 ? titles : titles.slice(0, 2), more: titles.length > 3 ? titles.length - 2 : 0 };
  });
}

/** What stands under the headline, one point a line. */
export function eventLines(c: PlannedChange): string[] {
  return [...c.prices.map((p) => `${priceStep(p, c.kind)}.`.replace(/^f/, 'F')), c.change, c.who && `Who: ${c.who}`, c.action && `What to do: ${c.action}`].filter(Boolean);
}

const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

/** RFC 5545: a line has at most 75 bytes, and what is left goes on after a space. */
function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const ch of line) {
    const bytes = new TextEncoder().encode(ch).length;
    if (size + bytes > 74) {
      out.push(part);
      part = '';
      size = 0;
    }
    part += ch;
    size += bytes;
  }
  return [...out, part].join('\r\n ');
}

/** A calendar with one all-day entry for each change. */
export function calendarFile(name: string, changes: DatedChange[], pageUrl: string): string {
  const compact = (d: string) => d.replace(/-/g, '');
  const after = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + DAY).toISOString().slice(0, 10);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TierLedge//Price changes//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(name)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:P1D',
    'X-PUBLISHED-TTL:P1D',
    ...changes.flatMap((c) => [
      'BEGIN:VEVENT',
      `UID:${c.id}@tierledge.com`,
      `DTSTAMP:${compact(c.verified)}T000000Z`,
      `DTSTART;VALUE=DATE:${compact(c.date)}`,
      `DTEND;VALUE=DATE:${compact(after(c.date))}`,
      `SUMMARY:${icsText(eventTitle(c))}`,
      `DESCRIPTION:${icsText([...eventLines(c), `Source: ${c.sources[0]}`, `More: ${pageUrl}#${c.id}`].join('\n'))}`,
      `URL:${pageUrl}#${c.id}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
