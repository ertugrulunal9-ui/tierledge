import bundle from '../data/bundle.json';
import { COMPARISONS } from '../lib/comparisons';
import { canonicalUrl } from '../lib/siteConfig';

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function GET(): Promise<Response> {
  const latestDate = bundle.changelog[0]?.date ?? '2026-12-20';
  const urls: { loc: string; lastmod: string }[] = [
    { loc: canonicalUrl('/'), lastmod: latestDate },
    { loc: canonicalUrl('/services/'), lastmod: latestDate },
    { loc: canonicalUrl('/credits/'), lastmod: latestDate },
    { loc: canonicalUrl('/compare/'), lastmod: latestDate },
    { loc: canonicalUrl('/methodology/'), lastmod: latestDate },
  ];

  for (const s of bundle.services) {
    urls.push({ loc: canonicalUrl(`/services/${s.id}/`), lastmod: s.last_verified });
  }
  for (const c of bundle.credits) {
    urls.push({ loc: canonicalUrl(`/credits/${c.id}/`), lastmod: c.last_verified });
  }
  for (const cmp of COMPARISONS) {
    const leftDate = bundle.services.find((s) => s.id === cmp.leftId)?.last_verified ?? latestDate;
    const rightDate = bundle.services.find((s) => s.id === cmp.rightId)?.last_verified ?? latestDate;
    const lastmod = leftDate >= rightDate ? leftDate : rightDate;
    urls.push({ loc: canonicalUrl(`/compare/${cmp.slug}/`), lastmod });
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${escXml(u.loc)}</loc>\n    <lastmod>${escXml(u.lastmod)}</lastmod>\n  </url>`).join('\n')}
</urlset>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
