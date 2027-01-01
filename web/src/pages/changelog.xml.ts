import rawBundle from '../data/bundle.json';
import { publicUpdates, UPDATE_LABEL } from '../lib/records';
import { canonicalUrl, SITE_NAME, SITE_URL } from '../lib/siteConfig';
import type { Dataset } from '../lib/types';

const bundle = rawBundle as Dataset;

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function GET(): Promise<Response> {
  const entries = [
    ...publicUpdates(bundle).map((u) => {
      const link = `${canonicalUrl('/corrections/')}#${u.anchor}`;
      return { date: u.date, title: `${UPDATE_LABEL[u.kind]}: ${u.record.name}`, link, guid: link, text: `Before: ${u.before} Now: ${u.after}` };
    }),
    ...bundle.changelog.map((ch, idx) => ({
      date: ch.date,
      title: `Launch note: ${ch.scope}`,
      link: canonicalUrl('/methodology/'),
      guid: `${SITE_URL}/methodology/#changelog-${ch.date}-${idx}`,
      text: ch.note,
    })),
  ];
  const items = entries.map((e) => `    <item>
      <title>${escXml(e.title)}</title>
      <link>${escXml(e.link)}</link>
      <guid isPermaLink="false">${escXml(e.guid)}</guid>
      <pubDate>${new Date(Math.min(Date.parse(`${e.date}T12:00:00Z`), Date.now())).toUTCString()}</pubDate>
      <description>${escXml(e.text)}</description>
    </item>`).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${SITE_NAME}: corrections and price changes</title>
    <link>${canonicalUrl('/corrections/')}</link>
    <description>Mistakes corrected in the ${SITE_NAME} records and prices that vendors changed, with the old and the new value.</description>
    <language>en-us</language>
    <atom:link href="${SITE_URL}/changelog.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
