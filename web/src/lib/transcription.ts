import type { NumberField } from '../scripts/numberInputs';
import { BUILD_DATE, listNames, longDate, usd } from './display';
import { estimateTranscription, timesOf, TIMESTAMPS } from './toolPricing';
import type { AudioMode, Dataset, TranscriptionModel, TranscriptionUse } from './types';

type Data = Pick<Dataset, 'transcription'>;

/** The calculator's state. `live`, `speakers` and `translate` are 1 or 0, `times` is a place in TIMESTAMPS. */
export type AudioState = Record<'hours' | 'live' | 'times' | 'speakers' | 'translate', number>;
export const AUDIO_FIELDS: NumberField<keyof AudioState>[] = (['hours', 'live', 'times', 'speakers', 'translate'] as const).map((key) => ({ key, id: `st-${key}`, param: key }));
export const MAX_HOURS = 1_000_000;
/** The choices of the two lists, with their names in the page address. */
export const MODE_OPTIONS = [{ name: 'files', label: 'Recorded files' }, { name: 'live', label: 'Live, while people speak' }];
export const TIME_OPTIONS = [{ name: 'none', label: 'Not needed' }, { name: 'segment', label: 'For each sentence' }, { name: 'word', label: 'For each word' }];

export const AUDIO_EXAMPLES: { id: string; label: string; state: AudioState }[] = [
  { id: 'plain', label: 'Plain text', state: { hours: 100, live: 0, times: 0, speakers: 0, translate: 0 } },
  { id: 'subtitles', label: 'Subtitles', state: { hours: 20, live: 0, times: 2, speakers: 0, translate: 0 } },
  { id: 'meetings', label: 'Meetings', state: { hours: 300, live: 0, times: 1, speakers: 1, translate: 0 } },
  { id: 'live', label: 'Live captions', state: { hours: 100, live: 1, times: 0, speakers: 0, translate: 0 } },
];

export const audioUse = (s: AudioState): TranscriptionUse => ({
  mode: s.live ? 'live' : 'recorded',
  hours: s.hours,
  speaker_labels: s.speakers === 1,
  timestamps: TIMESTAMPS[s.times],
  translate: s.translate === 1,
});

export const fullName = (m: TranscriptionModel): string => `${m.name} (${m.provider})`;
/** Dollars for an hour of audio, before free minutes and volume prices. */
export const hourly = (m: TranscriptionModel): number => m.minute_steps.find((s) => s.usd > 0)!.usd * 60;
/** "$0.27", but "$0.031" where cents alone would hide the difference. `extra` is a paid add-on, in dollars per minute. */
export const hourPrice = (m: TranscriptionModel, extra = 0): string => {
  const price = hourly(m) + extra * 60;
  return `${m.estimated ? 'about ' : ''}${price < 0.0995 ? `$${price.toFixed(3)}` : usd(price)}`;
};

/** Models that still answer today, for one kind of audio. */
export const openModels = (ds: Data, mode: AudioMode): TranscriptionModel[] => ds.transcription.filter((m) => m.mode === mode && (!m.closes || m.closes > BUILD_DATE));

export interface AudioRow {
  m: TranscriptionModel;
  /** Undefined when the model lacks something that is asked for. */
  cost?: number;
  missing: string[];
}

const UNCONFIRMED = 'times not confirmed';
function missing(m: TranscriptionModel, u: TranscriptionUse): string[] {
  const out: string[] = [];
  if (u.speaker_labels && m.speaker_labels_usd_per_minute === null) out.push('no speaker labels');
  const times = timesOf(m, u.translate);
  if (TIMESTAMPS.indexOf(times ?? 'none') < TIMESTAMPS.indexOf(u.timestamps)) {
    out.push(times === null ? UNCONFIRMED : times === 'segment' ? 'times for sentences only' : 'no times');
  }
  if (u.translate && m.translation_usd_per_minute === null) out.push('translation not included');
  return out;
}

/** Models that do what is asked, cheapest first, then the others by their price for an hour. */
export function rankAudio(ds: Data, u: TranscriptionUse): AudioRow[] {
  return openModels(ds, u.mode)
    .map((m) => ({ m, cost: estimateTranscription(m, u), missing: missing(m, u) }))
    .sort((a, b) => Number(a.cost === undefined) - Number(b.cost === undefined) || (a.cost ?? 0) - (b.cost ?? 0) || a.m.minute_steps[0].usd - b.m.minute_steps[0].usd || hourly(a.m) - hourly(b.m) || a.m.name.localeCompare(b.m.name));
}

const capital = (s: string): string => `${s[0].toUpperCase()}${s.slice(1)}`;

/** What comes back besides the text. */
export function features(m: TranscriptionModel): string {
  const extra = (what: string, perMinute: number) => `${what}${perMinute > 0 ? ` (+${usd(perMinute * 60)} an hour)` : ''}`;
  const { speaker_labels_usd_per_minute: labels, translation_usd_per_minute: translation } = m;
  const parts: string[] = [];
  if (labels !== null) parts.push(extra('speaker labels', labels));
  if (m.timestamps === 'word') parts.push('word times');
  if (m.timestamps === 'segment') parts.push('sentence times');
  if (translation !== null) parts.push(extra('translation into English', translation));
  return `${parts.length > 0 ? capital(listNames(parts)) : 'Text only'}.`;
}

export const audioDetail = (m: TranscriptionModel): string => `${features(m)} ${m.note}${m.free ? ` Free: ${m.free}` : ''}`;

export const audioCells = (r: AudioRow, hours: number): { price: string; detail: string } => ({
  price: r.cost === undefined ? capital(listNames(r.missing)) : r.cost === 0 && hours > 0 && r.m.minute_steps[0].usd > 0 ? 'under $0.01' : usd(r.cost),
  detail: audioDetail(r.m),
});

export const hoursText = (n: number): string => `${n.toLocaleString('en-US')} hour${n === 1 ? '' : 's'}`;

/** One sentence about the cheapest models that do what is asked and stay open. */
export function audioHeadline(rows: AudioRow[], s: AudioState): string {
  const kind = s.live ? 'live audio' : 'recordings';
  const fits = rows.filter((r) => r.cost !== undefined && !r.m.closes);
  if (fits.length === 0) return `${rows.some((r) => r.missing.join() === UNCONFIRMED) ? 'We could not confirm a model in this list that' : 'No model in this list'} does all of that for ${kind}.`;
  const say = (r: AudioRow) => `${r.cost! > 0 ? usd(r.cost!) : s.hours === 0 || r.m.minute_steps[0].usd === 0 ? 'nothing' : 'less than a cent'} on ${fullName(r.m)}`;
  const next = fits.find((r) => r.m.provider !== fits[0].m.provider);
  return `${hoursText(s.hours)} of ${kind} a month cost ${say(fits[0])}${next && next.cost! > 0 ? ` or ${say(next)}` : ''}.`;
}

export const closeBadge = (m: TranscriptionModel): string => (m.closes ? `Closes ${longDate(m.closes)}` : '');
