import bundle from '../data/bundle.json';
import { canonicalUrl, SITE_NAME, SITE_URL } from '../lib/siteConfig';

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function GET(): Promise<Response> {
  const items = bundle.changelog.map((ch, idx) => {
    const pubDate = new Date(`${ch.date}T12:00:00Z`).toUTCString();
    const guid = `${SITE_URL}/methodology/#changelog-${ch.date}-${idx}`;
    return `    <item>
      <title>${escXml(`[${ch.date}] ${ch.scope}`)}</title>
      <link>${escXml(canonicalUrl('/methodology/'))}</link>
      <guid isPermaLink="false">${escXml(guid)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escXml(`${ch.note} (verified by ${ch.author})`)}</description>
    </item>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${SITE_NAME} — Pricing &amp; Credit Verification Changelog</title>
    <link>${SITE_URL}/</link>
    <description>Human-verified updates to cloud pricing tiers, LLM API rates, pricing cliffs, and startup credit rules.</description>
    <language>en-us</language>
    <atom:link href="${SITE_URL}/changelog.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
