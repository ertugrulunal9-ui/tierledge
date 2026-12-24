#!/usr/bin/env node
// Tells IndexNow search engines (Bing, DuckDuckGo, Yandex and others) which pages a release may have changed.
// Free, needs no account: ownership is proven by the public key file in web/public.
const host = 'tierledge.com';
const key = 'e0c80d259235fc07b4905b5fda45c434';
const keyLocation = `https://${host}/${key}.txt`;

async function text(url) {
  const res = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
  return res.ok ? (await res.text()).trim() : '';
}

// The first release publishes the key itself, so give the deploy time to go live.
let live = false;
for (let attempt = 0; attempt < 10 && !live; attempt++) {
  if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 30_000));
  live = (await text(keyLocation)) === key;
}
if (!live) {
  console.error(`Key file is not live at ${keyLocation}; nothing was submitted.`);
  process.exit(1);
}

const sitemap = await text(`https://${host}/sitemap.xml`);
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (urlList.length === 0) {
  console.error('The live sitemap lists no pages; nothing was submitted.');
  process.exit(1);
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key, keyLocation, urlList }),
});
console.log(`IndexNow answered ${res.status} for ${urlList.length} URLs.`);
if (!res.ok) process.exit(1);
