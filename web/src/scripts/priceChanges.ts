import { calendarPath, dueText } from '../lib/comingChanges';
import { SITE_URL } from '../lib/siteConfig';

const vendor = document.getElementById('pc-vendor') as HTMLSelectElement;
const show = document.getElementById('pc-show') as HTMLSelectElement;
const status = document.getElementById('pc-status')!;
const rows = [...document.querySelectorAll<HTMLElement>('[data-vendor]')];
const groups = [...document.querySelectorAll<HTMLElement>('[data-changes]')];

// The page may have been built days ago, so the distance to each day is counted again.
const now = new Date();
const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
for (const el of document.querySelectorAll<HTMLElement>('[data-day]')) el.textContent = dueText(el.dataset.day!, today);

function render(): void {
  let shown = 0;
  for (const row of rows) {
    row.hidden = (vendor.value !== '' && row.dataset.vendor !== vendor.value) || (show.value !== '' && row.dataset.group !== show.value);
    if (!row.hidden) shown += 1;
  }
  for (const g of groups) g.hidden = !g.querySelector('[data-vendor]:not([hidden])');
  status.textContent = vendor.value || show.value ? `${shown} of ${rows.length} changes shown.` : '';

  // A vendor without a day has no calendar of its own.
  const slug = vendor.selectedOptions[0].dataset.calendar ?? '';
  const file = `${SITE_URL.replace(/^https:\/\//, '')}${calendarPath(slug)}`;
  const name = slug ? vendor.selectedOptions[0].textContent! : 'all vendors';
  for (const el of document.querySelectorAll('[data-calendar-name]')) el.textContent = name;
  (document.getElementById('pc-google') as HTMLAnchorElement).href = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(`webcal://${file}`)}`;
  (document.getElementById('pc-webcal') as HTMLAnchorElement).href = `webcal://${file}`;
  (document.getElementById('pc-file') as HTMLAnchorElement).href = calendarPath(slug);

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
