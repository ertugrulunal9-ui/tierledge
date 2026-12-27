#!/usr/bin/env node
// Finds announcements we do not have yet: fetches every vendor page named in web/src/data/bundle.json and prints the
// sentences that name a coming day next to a word about prices or an ending. Takes about a minute.
//   node scripts/scan-dates.mjs                      one line for each day on a page
//   node scripts/scan-dates.mjs <part of an address>  every sentence on the pages that match
// NEW: no record has this day. CHECK: a record has it, but does not name this page, so it may be another change.
// A page can announce several changes for the same day ("+3 more"): read all of them.
// What it prints is a lead. Read the page before anything enters data/coming_changes.json.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);
const bundle = JSON.parse(readFileSync(new URL('../web/src/data/bundle.json', import.meta.url), 'utf8'));
const today = new Date().toISOString().slice(0, 10);

const urls = new Set();
(function walk(value, key) {
  if (key === 'updates' || key === 'changelog' || key === 'credits') return;
  if (Array.isArray(value)) value.forEach((v) => walk(v));
  else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => walk(v, k));
  else if (typeof value === 'string' && /^https:\/\/\S+$/.test(value)) urls.add(value.split('#')[0]);
})(bundle);
const page = (url) => url.split('#')[0].replace(/(\.md)?\/?$/, '');
const known = new Set();
const listed = new Set();
const note = (date, sources) => {
  known.add(date);
  for (const s of sources) listed.add(`${date} ${page(s)}`);
};
for (const c of bundle.coming_changes) note(c.date, c.sources);
for (const c of bundle.closing_models) note(c.date, [c.source_url]);
for (const m of [...bundle.models, ...bundle.older_models]) if (m.shutdown) note(m.shutdown.date, [m.shutdown.source_url]);

const DATE = /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*)\.? (\d{1,2})(?:st|nd|rd|th)?,? (20\d\d)\b|\b(20\d\d)-(\d\d)-(\d\d)\b/g;
const WORDS = /pric|bill|charg|free|deprecat|retir|shut|sunset|end[- ]of|remov|discontinu|promo|introductory|until|through|starting|effective|no longer|cost|\$/i;
const strip = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&(?:nbsp|#160|#xa0);/gi, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
// A feed carries its pages as escaped HTML, so what comes out is stripped again.
const plain = (html) => strip(strip(html));
const iso = (m) => (m[4] ? `${m[4]}-${m[5]}-${m[6]}` : new Date(`${m[1].slice(0, 3)} ${m[2]}, ${m[3]} UTC`).toISOString().slice(0, 10));

async function scan(url) {
  try {
    // curl follows the proxy settings of the machine, which fetch() does not.
    const { stdout } = await run('curl', ['-sfL', '-m', '20', '-A', 'Mozilla/5.0 (compatible; pricecheck)', url], { maxBuffer: 64 * 1024 * 1024 });
    const text = plain(stdout);
    const found = new Map();
    for (const m of text.matchAll(DATE)) {
      let day;
      try { day = iso(m); } catch { continue; }
      const around = text.slice(Math.max(0, m.index - 150), m.index + 120).trim();
      // "Retires not sooner than" is a promise to keep a model until then, not an end.
      if (day <= today || !WORDS.test(around) || /not sooner than $/i.test(text.slice(0, m.index))) continue;
      found.set(day, [...(found.get(day) ?? []), around]);
    }
    return { url, found };
  } catch (e) {
    return { url, error: `not read (${e.code ?? e.message})` };
  }
}

const filter = process.argv[2];
const queue = [...urls].filter((u) => !filter || u.includes(filter)).sort();
const results = [];
await Promise.all(Array.from({ length: 24 }, async () => { while (queue.length > 0) results.push(await scan(queue.shift())); }));
results.sort((a, b) => a.url.localeCompare(b.url));
let fresh = 0;
for (const r of results.filter((x) => x.found?.size)) {
  console.log(`\n${r.url}`);
  for (const [day, lines] of [...r.found].sort(([a], [b]) => a.localeCompare(b))) {
    const label = !known.has(day) ? 'NEW' : listed.has(`${day} ${page(r.url)}`) ? '' : 'CHECK';
    if (label === 'NEW') fresh += 1;
    const all = [...new Set(lines)];
    const more = all.length > 1 && !filter ? `  (+${all.length - 1} more)` : '';
    for (const line of filter ? all : all.slice(0, 1)) console.log(`  ${label.padEnd(6)}${day}  ${line}${more}`);
  }
}
const unread = results.filter((r) => r.error);
console.log(`\n${results.length} pages, ${fresh} dates that no record has. ${unread.length} not read: ${unread.map((r) => r.url).join(', ') || 'none'}`);
