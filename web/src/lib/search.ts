/** One thing a visitor can look for. The pages in web/src/pages/search.json.ts list them all. */
export interface SearchEntry {
  name: string;
  /** What it is: "Hosting", "LLM API", "Startup credits". */
  kind: string;
  /** Its price, or what the page answers. */
  text: string;
  path: string;
  /** Other words people use for it, which the result does not show. */
  words: string;
  /** Moves a page that answers more questions up when several fit equally well. */
  weight: number;
}

/** Words that say nothing about what is looked for. They only count when nothing else is asked. */
const FILLER = new Set('a an and api best cheap cheapest cost costs do does for free how in is it much of on or per plan plans price prices pricing the to versus vs what which with'.split(' '));

const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const wordsOf = (s: string): string[] => plain(s).replace(/(\d)(gb|tb|mb|vcpus?|cores?)\b/g, '$1 $2').split(/[^a-z0-9.]+/).map((w) => w.replace(/^\.+|\.+$/g, '')).filter(Boolean);
/** "GPT-4o mini", "gpt 4o mini" and "gpt4omini" are the same. */
const joined = (s: string): string => plain(s).replace(/[^a-z0-9]/g, '');

interface Prepared { entry: SearchEntry; name: string[]; joined: string; other: string[] }
export const prepare = (entries: SearchEntry[]): Prepared[] =>
  entries.map((entry) => ({ entry, name: wordsOf(entry.name), joined: joined(entry.name), other: wordsOf(`${entry.kind} ${entry.words}`) }));

const singular = (w: string): string => (w.length > 3 ? w.replace(/s$/, '') : w);
const same = (a: string, b: string): boolean => a === b || singular(a) === singular(b);
/** "4" begins "4o" and "4gb", but not "48gb". */
const begins = (w: string, start: string): boolean => w.startsWith(start) && !(/\d$/.test(start) && /\d/.test(w[start.length] ?? ''));

/** How well one word of the question fits. 0 when it does not. A `whole` word does not stand for a longer one: "pro" is not "program". */
function fit(p: Prepared, word: string, whole = false): number {
  if (p.name.some((w) => same(w, word))) return 10;
  if (!whole && p.name.some((w) => begins(w, word))) return 7;
  if (p.other.some((w) => same(w, word))) return 5;
  const tight = joined(word);
  if (!whole && tight.length > 1 && /[a-z]/.test(tight) && p.joined.includes(tight)) return 4;
  return !whole && p.other.some((w) => begins(w, word)) ? 3 : 0;
}

/** Two words differ by one letter: added, missing, wrong or swapped with the next. */
function oneLetterOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

export interface SearchResult {
  entries: SearchEntry[];
  /** "all": every word fits. "some": no entry has all of them. */
  match: 'all' | 'some' | 'none';
  /** The words that were looked for in place of a misspelled one. */
  corrected?: string;
}

/** The entries for a question, best first. */
export function find(all: Prepared[], question: string): SearchResult {
  const every = wordsOf(question);
  // A single letter says nothing next to a longer word.
  const longer = every.filter((w) => w.length > 1 || /\d/.test(w));
  const typed = longer.length > 0 ? longer : every;
  if (typed.length === 0) return { entries: [], match: 'none' };
  const known = (word: string) => all.some((p) => fit(p, word) > 0);
  const vocabulary = [...new Set(all.flatMap((p) => p.name))];
  // A number is not a typo: there is no CX22, and CX23 is another server.
  const words = typed.map((w) => (w.length < 4 || /\d/.test(w) || known(w) ? w : (vocabulary.find((v) => v.length > 3 && oneLetterOff(w, v)) ?? w)));
  const asked = words.filter((w) => !FILLER.has(w));
  const needed = asked.length > 0 ? asked : words;
  const whole = joined(needed.join(''));
  // With its small words: "text to speech" is not "speech to text".
  const sentence = joined(words.join(''));
  const isWhole = needed.map((w) => /^[a-z]{1,3}$/.test(w) && all.some((p) => p.name.includes(w) || p.other.includes(w)));

  const scored = all.map((p) => {
    const fits = needed.map((w, i) => fit(p, w, isWhole[i]));
    const hits = fits.filter((f) => f > 0).length;
    const bonus = p.joined === whole || p.joined === sentence ? 40 : begins(p.joined, sentence) ? 4 : begins(p.joined, whole) ? 2 : whole.length > 2 && /[a-z]/.test(whole) && p.joined.includes(whole) ? 2 : 0;
    const filler = words.filter((w) => FILLER.has(w) && p.name.includes(w)).length;
    return { p, fits, full: hits === needed.length || bonus > 0, hits, score: (fits.reduce((a, b) => a + b, 0) / needed.length) + bonus + p.entry.weight + filler * 0.5 - p.name.length * 0.3 };
  });
  // Equal ones keep the order of the index.
  const byScore = (a: (typeof scored)[number], b: (typeof scored)[number]) => b.score - a.score;
  const corrected = words.join(' ') === typed.join(' ') ? undefined : words.join(' ');
  const full = scored.filter((s) => s.full).sort(byScore);
  if (full.length > 0) return { entries: full.map((s) => s.p.entry), match: 'all', corrected };
  const most = Math.max(...scored.map((s) => s.hits));
  // A rare word says more: in "clerk kubernetes pro" that is "clerk".
  const rare = needed.map((_, i) => (isWhole[i] ? 0.3 : 1) * Math.log(all.length / (1 + scored.filter((s) => s.fits[i] > 0).length)));
  const telling = (s: (typeof scored)[number]) => s.fits.reduce((sum, f, i) => sum + (f > 0 ? rare[i] : 0), 0);
  const some = scored.filter((s) => s.hits > 0 && s.hits === most).map((s) => ({ ...s, telling: telling(s) })).sort((a, b) => b.telling - a.telling || byScore(a, b));
  return { entries: some.map((s) => s.p.entry), match: some.length > 0 ? 'some' : 'none', corrected };
}
