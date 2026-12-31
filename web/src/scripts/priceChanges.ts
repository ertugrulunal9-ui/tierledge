import { aheadText, byEnd, calendarPath, dueText, kindLabel, stageOn, type PlannedChange } from '../lib/comingChanges';
import { SITE_URL } from '../lib/siteConfig';

const vendor = document.getElementById('pc-vendor') as HTMLSelectElement;
const show = document.getElementById('pc-show') as HTMLSelectElement;
const status = document.getElementById('pc-status')!;
const groups = [...document.querySelectorAll<HTMLElement>('[data-changes]')];

// The page may have been built weeks ago, so what has taken effect since then moves to its list.
const now = new Date();
const local = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
// West of UTC it can still be the day before the build, whose lists have moved on already.
const built = document.querySelector<HTMLElement>('[data-built]')!.dataset.built!;
const today = local > built ? local : built;
const list = (key: string) => document.querySelector(`[data-changes="${key}"] ol`)!;
const timed = [...document.querySelectorAll<HTMLElement>('[data-date]')].map((row) => ({ row, date: row.dataset.date!, until: row.dataset.last ?? null, kind: row.dataset.kind as PlannedChange['kind'], earliest: 'earliest' in row.dataset, closing: row.dataset.group !== 'prices', name: row.dataset.name! }));
timed.sort((a, b) => a.date.localeCompare(b.date));
for (const c of byEnd(timed)) {
  c.row.querySelector('[data-day]')!.textContent = dueText(c, today);
  const stage = stageOn(c, today);
  c.row.querySelector('.badge')!.textContent = kindLabel(c.kind, stage);
  if (stage === 'past') c.row.remove();
  if (stage === 'recent' && !c.row.closest('[data-changes="recent"]')) list('recent').prepend(c.row);
  if (stage === 'open' && !c.row.closest('[data-changes="open"]')) list('open').append(c.row);
}
document.querySelector('[data-ahead]')!.textContent = aheadText(timed, today);
for (const el of document.querySelectorAll<HTMLElement>('[data-until]')) el.hidden = el.dataset.until! < today;
const rows = [...document.querySelectorAll<HTMLElement>('[data-vendor]')];

function render(): void {
  let shown = 0;
  for (const row of rows) {
    row.hidden = (vendor.value !== '' && row.dataset.vendor !== vendor.value) || (show.value !== '' && !row.dataset.group!.split(' ').includes(show.value));
    if (!row.hidden) shown += 1;
  }
  for (const g of groups) g.hidden = !g.querySelector('[data-vendor]:not([hidden])');
  status.textContent = !vendor.value && !show.value ? '' : shown === 0 ? 'Nothing is announced for this choice right now.' : `${shown} of ${rows.length} changes shown.`;

  // A vendor without a day has no calendar of its own: the buttons give the one of all vendors, and the page says so.
  const slug = vendor.value ? (vendor.selectedOptions[0].dataset.calendar ?? '') : show.value === 'models' ? 'models' : '';
  const without = document.getElementById('pc-no-calendar')!;
  without.hidden = !vendor.value || slug !== '';
  if (!without.hidden) without.querySelector('strong')!.textContent = vendor.selectedOptions[0].textContent;
  const file = `${SITE_URL.replace(/^https:\/\//, '')}${calendarPath(slug)}`;
  const name = slug === 'models' ? 'AI model that closes' : slug ? `change at ${vendor.selectedOptions[0].textContent}` : 'announced change';
  for (const el of document.querySelectorAll('[data-calendar-name]')) el.textContent = name;
  (document.getElementById('pc-google') as HTMLAnchorElement).href = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(`webcal://${file}`)}`;
  (document.getElementById('pc-webcal') as HTMLAnchorElement).href = `webcal://${file}`;
  (document.getElementById('pc-file') as HTMLAnchorElement).href = calendarPath(slug);

  document.getElementById('pc-address')!.textContent = `https://${file}`;

  const query = new URLSearchParams();
  if (vendor.value) query.set('vendor', vendor.value);
  if (show.value) query.set('show', show.value);
  history.replaceState(null, '', `${location.pathname}${query.size ? `?${query}` : ''}${location.hash}`);
}

const query = new URLSearchParams(location.search);
for (const [select, key] of [[vendor, 'vendor'], [show, 'show']] as const) {
  const value = query.get(key);
  if (value && [...select.options].some((o) => o.value === value)) select.value = value;
  select.addEventListener('change', render);
}
render();
