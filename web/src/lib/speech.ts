import type { NumberField } from '../scripts/numberInputs';
import { BUILD_DATE, listNames, longDate, usd } from './display';
import { estimateSpeech } from './toolPricing';
import type { Dataset, SpeechModel, SpeechUse } from './types';

type Data = Pick<Dataset, 'text_to_speech'>;

/** The calculator's state. `openai` and `language` are 1 or 0. */
export type SpeechState = Record<'characters' | 'speed' | 'openai' | 'language', number>;
export const SPEECH_FIELDS: NumberField<keyof SpeechState>[] = (['characters', 'speed', 'openai', 'language'] as const).map((key) => ({ key, id: `ts-${key}`, param: key }));
export const MAX_CHARACTERS = 10_000_000_000;
export const [MIN_SPEED, MAX_SPEED] = [300, 2000];
/** Between what Amazon (720), Speechmatics (about 830) and ElevenLabs (about 1,000) count for a minute. */
export const SPEED = 800;

const ARTICLE = 6_500;
const AGENT_MINUTES = 10_000;
/** Characters in a minute of a call, as AssemblyAI estimates it: the caller speaks too. */
const AGENT_SPEED = 600;
export const SPEECH_EXAMPLES: { id: string; label: string; state: SpeechState }[] = [
  { id: 'million', label: 'A million characters', state: { characters: 1_000_000, speed: SPEED, openai: 0, language: 0 } },
  { id: 'articles', label: 'An article a day', state: { characters: ARTICLE * 30, speed: SPEED, openai: 0, language: 0 } },
  { id: 'agent', label: 'Voice agent', state: { characters: AGENT_MINUTES * AGENT_SPEED, speed: SPEED, openai: 0, language: 0 } },
  { id: 'code', label: 'Keep my tts-1 code', state: { characters: 1_000_000, speed: SPEED, openai: 1, language: 0 } },
];
export const EXAMPLE_NOTE = `"An article a day" is 30 texts of ${ARTICLE.toLocaleString('en-US')} characters. "Voice agent" is ${AGENT_MINUTES.toLocaleString('en-US')} minutes of calls with ${AGENT_SPEED} characters in each, which is AssemblyAI's own estimate.`;

export const speechUse = (s: SpeechState): SpeechUse => ({ characters: s.characters, characters_per_minute: s.speed, openai_request: s.openai === 1, other_language: s.language === 1 });

export const speechName = (m: SpeechModel): string => `${m.name} (${m.provider}${m.preview ? ', preview' : ''})`;
/** Dollars for a million characters, before free ones and plans. */
export const perMillion = (m: SpeechModel, speed = SPEED): number => m.million_character_steps[m.million_character_steps.length - 1].usd + (1e6 / speed) * m.usd_per_audio_minute;
export const millionPrice = (m: SpeechModel, speed = SPEED): string => `${m.usd_per_audio_minute > 0 ? 'about ' : ''}${usd(perMillion(m, speed))}`;

/** Models that still answer today. */
export const openVoices = (ds: Data): SpeechModel[] => ds.text_to_speech.filter((m) => !m.closes || m.closes > BUILD_DATE);

/** The month fits in the free characters that are taken off. */
const isFree = (m: SpeechModel, characters: number): boolean => characters <= (m.million_character_steps[0].usd === 0 ? m.million_character_steps[0].up_to : 0);

export interface SpeechRow {
  m: SpeechModel;
  /** Undefined when the model does not do what is asked for. */
  cost?: number;
  missing: string[];
}

function missing(m: SpeechModel, u: SpeechUse): string[] {
  const out: string[] = [];
  if (u.openai_request && !m.openai_request) out.push('needs other code');
  if (u.other_language && m.english_only !== false) out.push(m.english_only ? 'English only' : 'languages not confirmed');
  return out;
}

/** Models that do what is asked, cheapest first, then the others by their list price. */
export function rankSpeech(ds: Data, u: SpeechUse): SpeechRow[] {
  const list = (r: SpeechRow) => perMillion(r.m, u.characters_per_minute);
  return openVoices(ds)
    .map((m) => ({ m, cost: estimateSpeech(m, u), missing: missing(m, u) }))
    .sort((a, b) => Number(a.cost === undefined) - Number(b.cost === undefined) || (a.cost ?? 0) - (b.cost ?? 0) || Number(isFree(b.m, u.characters)) - Number(isFree(a.m, u.characters)) || list(a) - list(b) || a.m.name.localeCompare(b.m.name));
}

export const speechDetail = (m: SpeechModel): string => `${m.english_only ? 'English only. ' : ''}${m.note}${m.free ? ` Free: ${m.free}` : ''}`;

const capital = (s: string): string => `${s[0].toUpperCase()}${s.slice(1)}`;
export const speechCells = (r: SpeechRow, characters: number): { price: string; detail: string } => ({
  price: r.cost === undefined ? capital(listNames(r.missing)) : r.cost === 0 && !isFree(r.m, characters) ? 'under $0.01' : usd(r.cost),
  detail: speechDetail(r.m),
});

/** "about 21 hours", "about 49 minutes" */
export function spokenTime(characters: number, speed: number): string {
  const minutes = characters / speed;
  const count = (n: number, unit: string) => `about ${n.toLocaleString('en-US')} ${unit}${n === 1 ? '' : 's'}`;
  return minutes < 90 ? count(Math.round(minutes), 'minute') : count(Math.round(minutes / 60), 'hour');
}

/** One sentence about the cheapest models that do what is asked and stay open. */
export function speechHeadline(rows: SpeechRow[], s: SpeechState): string {
  const fits = rows.filter((r) => r.cost !== undefined && !r.m.closes);
  if (fits.length === 0) return 'No model in this list does all of that.';
  const say = (r: SpeechRow) => `${r.cost! > 0 ? usd(r.cost!) : isFree(r.m, s.characters) ? 'nothing' : 'less than a cent'} on ${speechName(r.m)}`;
  const next = fits.find((r) => r.m.provider !== fits[0].m.provider);
  const time = s.characters >= s.speed ? `, ${spokenTime(s.characters, s.speed)} of speech,` : '';
  return `${s.characters.toLocaleString('en-US')} character${s.characters === 1 ? '' : 's'} a month${time} cost ${say(fits[0])}${next && next.cost! > 0 ? ` or ${say(next)}` : ''}.`;
}

export const closingBadge = (m: SpeechModel): string => (m.closes ? `Until ${longDate(m.closes)}` : '');
