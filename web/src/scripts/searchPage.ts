import { esc } from '../lib/display';
import { find, prepare, type SearchEntry } from '../lib/search';
import { reportIssueUrl } from '../lib/siteConfig';

const FIRST = 20;
const input = document.getElementById('search-q') as HTMLInputElement;
const status = document.getElementById('search-status')!;
const list = document.getElementById('search-results')!;
const more = document.getElementById('search-more') as HTMLButtonElement;
let all: ReturnType<typeof prepare> | undefined;
let failed = false;
let showAll = false;
const start = { status: status.textContent, list: list.innerHTML };

function render(): void {
  const question = input.value.trim();
  history.replaceState(null, '', question ? `${location.pathname}?q=${encodeURIComponent(question)}` : location.pathname);
  if (!question || !all) {
    list.innerHTML = start.list;
    list.hidden = question !== '';
    more.hidden = true;
    status.textContent = !question ? start.status : failed ? 'The search did not load. Use the list of all pages below.' : 'Loading the prices.';
    return;
  }
  const { entries, match, corrected } = find(all, question);
  const shown = showAll ? entries : entries.slice(0, FIRST);
  list.innerHTML = shown.map((e) => `<li><div><a href="${esc(e.path)}">${esc(e.name)}</a> <span class="badge badge-neutral">${esc(e.kind)}</span></div><div class="field-note">${esc(e.text)}</div></li>`).join('');
  list.hidden = entries.length === 0;
  more.hidden = shown.length === entries.length;
  const count = `${entries.length.toLocaleString('en-US')} result${entries.length === 1 ? '' : 's'}`;
  if (match === 'none') {
    status.innerHTML = `We have no price for "${esc(question)}". <a href="${esc(reportIssueUrl(`Please add: ${question}`))}" target="_blank" rel="noopener noreferrer">Ask for it on GitHub</a>, or look through all pages below.`;
  } else {
    status.textContent = `${match === 'some' ? 'Nothing has all of these words. ' : ''}${count}${corrected ? ` for "${corrected}"` : ''}${shown.length < entries.length ? `, the first ${shown.length} shown` : ''}.`;
  }
}

input.value = new URLSearchParams(location.search).get('q') ?? '';
input.addEventListener('input', () => { showAll = false; render(); });
input.form!.addEventListener('submit', (e) => { e.preventDefault(); render(); });
more.addEventListener('click', () => {
  showAll = true;
  render();
  list.querySelectorAll('a')[FIRST]?.focus();
});
render();
if (!input.value) input.focus({ preventScroll: true });
fetch('/search.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((entries: SearchEntry[]) => {
  all = prepare(entries);
  render();
}).catch(() => { failed = true; render(); });
