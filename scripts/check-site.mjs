#!/usr/bin/env node
// Release gate for the built site (web/dist). Run after `npm run build`.
// Fails on anything a visitor or a search engine would trip over: dead internal links,
// missing or duplicate titles, wrong canonicals, broken JSON-LD, pages missing from the sitemap, unlabelled table cells,
// parts that stay empty without scripts, pages that send too much script, share images that are missing or show other amounts than their page,
// prices quoted in text that no longer match the dataset, and a search that leads nowhere or misses what people type.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { find, prepare } from '../web/src/lib/search.ts';

const dist = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'web', 'dist');
const origin = 'https://tierledge.com';
const errors = [];
const fail = (page, message) => errors.push(`${page}: ${message}`);

if (!existsSync(dist)) {
  console.error('web/dist is missing. Run `npm run build` in web/ first.');
  process.exit(1);
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const decode = (s) => s.replace(/&#38;|&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;|&#34;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const attr = (html, re) => { const m = html.match(re); return m ? decode(m[1]) : undefined; };

const pages = walk(dist).filter((f) => f.endsWith('.html')).map((file) => {
  const rel = relative(dist, file).split('\\').join('/');
  const url = rel === 'index.html' ? '/' : `/${rel.replace(/index\.html$/, '')}`;
  const html = readFileSync(file, 'utf8');
  return {
    url,
    html,
    title: attr(html, /<title>([\s\S]*?)<\/title>/),
    description: attr(html, /<meta name="description" content="([^"]*)"/),
    canonical: attr(html, /<link rel="canonical" href="([^"]*)"/),
    noindex: /<meta name="robots" content="noindex/.test(html),
    ids: new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])),
  };
});
const byUrl = new Map(pages.map((p) => [p.url, p]));
const indexable = pages.filter((p) => !p.noindex);

for (const p of indexable) {
  if (!p.title) fail(p.url, 'no title');
  else if (p.title.length > 65) fail(p.url, `title is ${p.title.length} characters (max 65): ${p.title}`);
  if (!p.description) fail(p.url, 'no meta description');
  else if (p.description.length < 70 || p.description.length > 170) fail(p.url, `description is ${p.description.length} characters (70 to 170)`);
  if (p.canonical !== `${origin}${p.url}`) fail(p.url, `canonical is ${p.canonical}`);
  const h1 = [...p.html.matchAll(/<h1[\s>]/g)].length;
  if (h1 !== 1) fail(p.url, `${h1} h1 elements`);
  // The compiler can drop the space between a label and the value after it.
  const glued = p.html.match(/[^>]{0,20}(?:<\/strong>[A-Za-z0-9$]|[A-Za-z0-9]<span class="badge)[^<]{0,15}/);
  if (glued) fail(p.url, `no space in "${glued[0].replace(/<[^>]*>?/g, '|')}"`);
}

// On a phone a `stack` table hides its header row, so every cell has to carry its own column name.
const text = (html) => decode(html.replace(/<[^>]+>/g, '')).trim();
for (const p of pages) {
  for (const [, table] of p.html.matchAll(/<table class="[^"]*\bstack\b[^"]*"[^>]*>([\s\S]*?)<\/table>/g)) {
    const columns = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
    for (const [, row] of table.slice(table.indexOf('</thead>')).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const labels = [...row.matchAll(/<td([^>]*)>/g)].map((m) => attr(m[1], /data-label="([^"]*)"/));
      if (labels.length !== columns.length || labels.some((l, i) => i > 0 && l !== columns[i])) fail(p.url, `table cells labelled ${labels.join(' | ')}, columns are ${columns.join(' | ')}`);
    }
  }
}
for (const field of ['title', 'description']) {
  const seen = new Map();
  for (const p of indexable) {
    if (seen.has(p[field])) fail(p.url, `same ${field} as ${seen.get(p[field])}`);
    else seen.set(p[field], p.url);
  }
}

// A link to an id that stands twice on a page opens the first one only.
for (const p of pages) {
  const ids = [...p.html.replace(/<script[\s\S]*?<\/script>/g, '').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) fail(p.url, `#${id} is there more than once`);
}

// Search engines and AI crawlers read the page without running its scripts, so nothing but a status line may wait for them.
// The notes and warnings of a calculator are empty when there is nothing to say.
for (const p of pages) {
  for (const [, , id] of p.html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\sid="([^"]+)"[^>]*>\s*<\/\1>/g)) {
    if (!/-(status|notes|warnings)$/.test(id)) fail(p.url, `#${id} is empty until a script runs`);
  }
}
// The headline figures of the two pages that a script redraws must not be placeholders either.
for (const [url, ids] of [['/', ['kpi-monthly', 'kpi-annual', 'kpi-savings', 'bill-bar-total']], ['/credits/', ['sum-eligible', 'sum-headline', 'sum-realistic']]]) {
  for (const id of ids) {
    const value = byUrl.get(url)?.html.match(new RegExp(`id="${id}"[^>]*>([^<]*)`))?.[1];
    if (!value || !/[1-9]/.test(value.split(' / ')[0])) fail(url, `#${id} shows "${value}" until a script runs`);
  }
}

// The picture shown when a link is shared: it has to exist, and its amounts have to stand in the page too.
let images = 0;
for (const p of pages) {
  const [url, alt] = ['og:image', 'og:image:alt'].map((key) => attr(p.html, new RegExp(`<meta property="${key}" content="([^"]*)"`)));
  const file = url?.startsWith(`${origin}/`) && join(dist, url.slice(origin.length));
  if (!file || !existsSync(file)) { fail(p.url, `share image ${url} is not built`); continue; }
  const png = readFileSync(file);
  if (png.toString('latin1', 1, 4) !== 'PNG' || png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) fail(p.url, `share image ${url} is not a 1200 by 630 PNG`);
  if (!alt || alt.length > 420) fail(p.url, `share image text is ${alt?.length ?? 0} characters (1 to 420)`);
  if (p.noindex) continue;
  images += 1;
  const visible = decode(p.html.replace(/<(script|style|head)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' '));
  const shown = new Set(visible.match(/\$\d[\d,]*(?:\.\d+)?/g));
  for (const amount of new Set(alt?.match(/\$\d[\d,]*(?:\.\d+)?/g))) if (!shown.has(amount)) fail(p.url, `the share image says ${amount}, the page does not`);
}
if (new Set(indexable.map((p) => attr(p.html, /<meta property="og:image" content="([^"]*)"/))).size < indexable.length - 1) fail('/', 'pages share one image: give each page a card in lib/shareCards.ts');

// A calculator needs a part of the dataset (`virtual:data/...`). One import of the whole bundle reaches every page through shared files.
const SCRIPT_LIMIT_KB = 55;
const scripts = new Map();
function script(name) {
  if (!scripts.has(name)) {
    const code = readFileSync(join(dist, '_astro', name), 'utf8');
    scripts.set(name, { kb: gzipSync(code).length / 1000, uses: [...code.matchAll(/["']\.\/([\w.-]+\.js)["']/g)].map((m) => m[1]) });
  }
  return scripts.get(name);
}
let heaviest = 0;
for (const p of pages) {
  const loaded = new Set([...p.html.matchAll(/_astro\/([\w.-]+\.js)/g)].map((m) => m[1]));
  for (const name of loaded) for (const next of script(name).uses) loaded.add(next);
  const kb = [...loaded].reduce((sum, name) => sum + script(name).kb, 0);
  heaviest = Math.max(heaviest, kb);
  if (kb > SCRIPT_LIMIT_KB) fail(p.url, `sends ${kb.toFixed(0)} kB of script (limit ${SCRIPT_LIMIT_KB}): does a script import data/bundle.json?`);
}

// Pages load nothing from other sites, as the methodology page says: no fonts, scripts or images.
for (const p of pages) {
  for (const [tag] of p.html.matchAll(/<(?:script|img|iframe|source|video|audio|link)\b[^>]*>/g)) {
    if (/^<link/.test(tag) && !/\brel="(?:stylesheet|preload|modulepreload|preconnect|dns-prefetch|prefetch|icon|apple-touch-icon|manifest)"/.test(tag)) continue;
    for (const [, value] of tag.matchAll(/\s(?:src|href|srcset|poster)="([^"]*)"/g)) {
      for (const url of value.split(/[\s,]+/)) {
        if (/^(?:https?:)?\/\//.test(url) && !url.startsWith(`${origin}/`)) fail(p.url, `loads ${url} from another site`);
      }
    }
  }
  if (/(?:url\(|@import)\s*(?:["']|&quot;|&#39;)?(?:https?:)?\/\//.test(p.html)) fail(p.url, 'has a style that loads a file from another site');
}
for (const name of readdirSync(join(dist, '_astro'))) {
  if (name.endsWith('.css') && /(?:url\(|@import)\s*["']?(?:https?:)?\/\//.test(readFileSync(join(dist, '_astro', name), 'utf8'))) fail(`/_astro/${name}`, 'loads something from another site');
}

let links = 0;
for (const p of pages) {
  for (const [, block] of p.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      // Search Console warns about a dataset without a license.
      for (const item of [JSON.parse(block)].flat()) if (item['@type'] === 'Dataset' && !item.license) fail(p.url, 'Dataset markup without a license');
    } catch (e) { fail(p.url, `invalid JSON-LD: ${e.message}`); }
  }
  // Text produced from missing data, outside scripts.
  const text = p.html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
  for (const bad of ['undefined', 'NaN', '[object Object]', '$Infinity']) {
    if (text.includes(bad)) fail(p.url, `page text contains "${bad}"`);
  }
  for (const [, raw] of p.html.matchAll(/<a\s[^>]*href="([^"]*)"/g)) {
    const href = decode(raw);
    if (!href.startsWith('/') && !href.startsWith('#')) continue;
    links += 1;
    const target = new URL(href, `${origin}${p.url}`);
    const dest = byUrl.get(target.pathname);
    if (!dest && !existsSync(join(dist, target.pathname))) fail(p.url, `dead link ${href}`);
    else if (dest && target.hash && !dest.ids.has(decodeURIComponent(target.hash.slice(1)))) fail(p.url, `link to a missing section ${href}`);
  }
}

const listed = new Set([...readFileSync(join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1])));
for (const p of indexable) if (!listed.has(`${origin}${p.url}`)) fail(p.url, 'not in sitemap.xml');
for (const loc of listed) if (!byUrl.has(loc.slice(origin.length))) fail(loc, 'in sitemap.xml but not built');

// Every indexable page must be reachable by following links from the home page.
const reached = new Set(['/']);
const queue = ['/'];
while (queue.length > 0) {
  for (const [, raw] of byUrl.get(queue.pop()).html.matchAll(/<a\s[^>]*href="(\/[^"]*)"/g)) {
    const { pathname } = new URL(decode(raw), origin);
    if (byUrl.has(pathname) && !reached.has(pathname)) { reached.add(pathname); queue.push(pathname); }
  }
}
for (const p of indexable) if (!reached.has(p.url)) fail(p.url, 'no internal link leads here');

// Prices typed into prose go stale when a record changes. Every dollar amount in the hand-written
// lines of llms.txt (which repeats the comparison intros) must appear in the records it is about.
const bundle = JSON.parse(readFileSync(join(dist, '..', 'src', 'data', 'bundle.json'), 'utf8'));
const amounts = (s) => (s.match(/\$\d[\d,]*(?:\.\d+)?/g) ?? []).map((a) => Number(a.slice(1).replace(/,/g, '')));
let quoted = 0;
for (const line of readFileSync(join(dist, 'llms.txt'), 'utf8').split('\n')) {
  const pair = line.match(/^- \[([a-z0-9-]+)-vs-([a-z0-9-]+)\]/);
  const topic = line.match(/^- \*\*([^*]+)\*\*/);
  if (!pair && !topic) continue;
  const records = pair
    ? bundle.services.filter((s) => s.id === pair[1] || s.id === pair[2])
    : [...bundle.services, ...bundle.models, ...bundle.credits].filter((r) => r.name.startsWith(topic[1]));
  if (records.length < (pair ? 2 : 1)) { fail('/llms.txt', `cannot match a record to: ${line.slice(0, 60)}`); continue; }
  const known = new Set([0, ...(JSON.stringify(records).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, '')))]);
  for (const a of amounts(line)) {
    quoted += 1;
    if (!known.has(a)) fail('/llms.txt', `$${a} is not in the ${records.map((r) => r.id).join(' or ')} record: ${line.slice(0, 80)}`);
  }
}

// The search: each result leads to a page and a place that exist, and common questions find their page first.
const entries = JSON.parse(readFileSync(join(dist, 'search.json'), 'utf8'));
for (const e of entries) {
  const [path, id] = e.path.split('#');
  if (!byUrl.has(path)) fail('/search/', `"${e.name}" leads to ${path}, which is not built`);
  else if (id && !byUrl.get(path).ids.has(id)) fail('/search/', `"${e.name}" leads to #${id}, which is not on ${path}`);
  if (!e.name || !e.text || /undefined|NaN|Infinity/.test(e.name + e.text + e.words) || /\b([a-z]{2,}) \1\b/i.test(e.text)) fail('/search/', `"${e.name}" has a hole or a doubled word: ${e.text}`);
}
// A price in a result is on the page it opens. These kinds are left out, because a script writes part of their prices.
const BY_SCRIPT = ['Image model', 'Speech to text', 'Web search API'];
const onPage = new Map();
for (const e of entries.filter((x) => !BY_SCRIPT.includes(x.kind))) {
  const path = e.path.split('#')[0];
  if (!byUrl.has(path)) continue;
  if (!onPage.has(path)) onPage.set(path, new Set(amounts(readFileSync(join(dist, path, 'index.html'), 'utf8').replace(/<[^>]+>/g, ''))));
  for (const a of amounts(e.text)) if (!onPage.get(path).has(a)) fail('/search/', `$${a} of "${e.name}" is not on ${path}`);
}
const index = prepare(entries);
const QUESTIONS = {
  hetzner: '/services/hetzner/', versel: '/services/vercel/', 'vercel pricing': '/services/vercel/', 'cloudflare vs vercel': '/compare/vercel-vs-cloudflare/',
  'how much does claude cost': '/llm/claude/', gpt4o: '/llm/gpt-4o/', 'gpt 4o mini': '/llm/gpt-4o-mini/', openai: '/llm/openai/', 'whisper-1': '/speech-to-text-pricing/',
  's3 vs r2': '/storage-pricing/amazon-s3-vs-cloudflare-r2/', saml: '/sso-pricing/', 'vps 4 gb': '/vps-pricing/', 'free postgres': '/postgres-pricing/',
  egress: '/bandwidth/', 'heroku alternatives': '/alternatives/heroku/', copilot: '/github-copilot-credits/', grok: '/llm/grok/', 'grok 4.7': '/llm/grok-4-7/', 'grok 4.20': '/llm/grok/', 'grok-code-fast-1': '/llm/grok/',
  'vercel pro': '/services/vercel/', 'supabase pro': '/services/supabase/', 'clerk pro': '/services/clerk/', 'resend pro': '/services/resend/', postgresql: '/postgres-pricing/', 'amazon rds': '/services/amazon-rds/', 'aws postgres': '/services/amazon-rds/', 'cloud sql': '/services/google-cloud-sql/', 'rds vs supabase': '/compare/supabase-vs-amazon-rds/',
  'text to speech': '/text-to-speech-pricing/', 'speech to text': '/speech-to-text-pricing/', 'hetzner 4gb': '/services/hetzner/', 'hetzner terraform': '/services/hetzner/', 'hetzner kubernetes': '/kubernetes-pricing/', dalle: '/image-generation-pricing/', cx23: '/services/hetzner/#servers',
  kimi: '/open-model-pricing/kimi/', 'kimi k3.1 pro': '/open-model-pricing/kimi/', llama: '/open-model-pricing/llama/', 'llama 3.3 70b': '/open-model-pricing/llama/', qwen: '/open-model-pricing/qwen/', glm: '/open-model-pricing/glm/',
  'kubernetes': '/kubernetes-pricing/', 'k8s': '/kubernetes-pricing/', 'eks': '/kubernetes-pricing/#amazon-eks', 'gke pricing': '/kubernetes-pricing/#google-gke', 'aks': '/kubernetes-pricing/#azure-aks', 'doks': '/kubernetes-pricing/#digitalocean-kubernetes', 'eks extended support': '/kubernetes-pricing/#old-versions', 'kubernetes version': '/kubernetes-pricing/#old-versions',
  'extended support': '/database-extended-support/', 'postgres 14': '/database-extended-support/', 'mysql 8.0': '/database-extended-support/', 'rds extended support': '/database-extended-support/#amazon-rds', 'azure extended support': '/database-extended-support/#azure-database', 'cloud sql extended support': '/database-extended-support/#google-cloud-sql', 'postgres end of life': '/database-extended-support/', 'redis': '/redis-pricing/', 'valkey': '/redis-pricing/', 'redis pricing': '/redis-pricing/', 'upstash': '/redis-pricing/#upstash-fixed', 'elasticache': '/redis-pricing/#elasticache-nodes', 'redis cloud': '/redis-pricing/#redis-cloud', 'memorystore': '/redis-pricing/#memorystore-valkey', 'elasticache redis 6': '/redis-pricing/#old-elasticache',
  'aws support': '/cloud-support-pricing/#aws', 'aws business support': '/cloud-support-pricing/#aws', 'business support+': '/cloud-support-pricing/', 'google cloud support': '/cloud-support-pricing/#google-cloud', 'azure support': '/cloud-support-pricing/#azure',
  'gpt-oss': '/open-model-pricing/gpt-oss/', 'gpt-oss-120b': '/open-model-pricing/gpt-oss/', minimax: '/open-model-pricing/minimax/', groq: '/open-model-pricing/#host-groq', 'together ai': '/open-model-pricing/#host-together', cerebras: '/open-model-pricing/#host-cerebras', cursor: '/ai-coding-pricing/#cursor', windsurf: '/ai-coding-pricing/#windsurf', 'claude code': '/ai-coding-pricing/#claude-code', codex: '/ai-coding-pricing/#codex', kiro: '/ai-coding-pricing/#kiro', supergrok: '/ai-coding-pricing/#grok-build', junie: '/ai-coding-pricing/#jetbrains-ai', inngest: '/background-job-pricing/#inngest', 'trigger.dev': '/background-job-pricing/#trigger-dev', qstash: '/background-job-pricing/#qstash', temporal: '/background-job-pricing/#temporal-cloud', sqs: '/background-job-pricing/#amazon-sqs', 'background jobs': '/background-job-pricing/', 'cron job': '/background-job-pricing/', 'job queue': '/background-job-pricing/', 'vercel cron': '/background-job-pricing/#vercel-cron-jobs', deepseek: '/llm/deepseek/',
};
for (const [question, path] of Object.entries(QUESTIONS)) {
  const [first] = find(index, question).entries;
  if (first?.path !== path) fail('/search/', `"${question}" finds ${first?.path ?? 'nothing'} first, not ${path}`);
}
if (find(index, 'zzzzqqqq').match !== 'none') fail('/search/', 'nonsense finds something');

if (errors.length > 0) {
  console.error(errors.join('\n'));
  console.error(`\nSITE CHECK FAILED: ${errors.length} problem(s) on ${pages.length} pages.`);
  process.exit(1);
}
console.log(`SITE CHECK PASSED: ${pages.length} pages, ${links} internal links, ${listed.size} sitemap URLs, ${quoted} quoted prices, ${images} share images, at most ${heaviest.toFixed(0)} kB of script on a page.`);
