import rawBundle from '../data/bundle.json';
import { ALTERNATIVE_PAGE_IDS } from '../lib/alternatives';
import { CALCULATORS } from '../lib/calculators';
import { COMPARISONS } from '../lib/comparisons';
import { LLM_BRANDS } from '../lib/llmBrands';
import { llmPairs } from '../lib/llmCompare';
import { FAMILIES, familyModels, familyPath } from '../lib/openModels';
import { ownLists } from '../lib/serverLists';
import { listPath } from '../lib/serverPrices';
import { storagePairs } from '../lib/storageCompare';
import { latestOf, modelSlug, verifiedRange } from '../lib/display';
import { canonicalUrl } from '../lib/siteConfig';
import type { Dataset } from '../lib/types';

const ds = rawBundle as Dataset;
const { newest } = verifiedRange(ds);

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function GET(): Promise<Response> {
  const checked = new Map([...ds.services, ...ds.credits].map((r) => [r.id, r.last_verified]));
  const date = (id: string) => checked.get(id) ?? newest;
  const inCategory = (id: string) => {
    const category = ds.services.find((s) => s.id === id)?.category;
    return ds.services.filter((s) => s.category === category).map((s) => s.last_verified);
  };
  const urls = [
    ...['/', '/calculators/', ...CALCULATORS.map((c) => c.path), '/services/', '/methodology/', '/about/'].map((path) => ({ path, lastmod: newest })),
    { path: '/corrections/', lastmod: latestOf(newest, ...ds.updates.map((u) => u.date)) },
    ...LLM_BRANDS.map((b) => ({ path: b.path, lastmod: latestOf(...ds.models.filter((m) => m.provider === b.provider).map((m) => m.last_verified)) })),
    ...FAMILIES.map((f) => ({ path: familyPath(f.slug), lastmod: latestOf(...ds.model_hosts.filter((h) => h.prices.some((p) => familyModels(ds, f.slug).some((m) => m.id === p.model))).map((h) => h.last_verified)) })),
    ...[...ds.models, ...ds.older_models].map((m) => ({ path: `/llm/${modelSlug(m)}/`, lastmod: m.last_verified })),
    ...llmPairs(ds.models).map((p) => ({ path: p.path, lastmod: latestOf(p.left.last_verified, p.right.last_verified) })),
    ...storagePairs(ds).map((p) => ({ path: p.path, lastmod: p.last_verified })),
    ...ownLists(ds).map((l) => ({ path: listPath(l), lastmod: l.last_verified })),
    ...ds.services.map((s) => ({ path: `/services/${s.id}/`, lastmod: s.last_verified })),
    ...ALTERNATIVE_PAGE_IDS.map((id) => ({ path: `/alternatives/${id}/`, lastmod: latestOf(...inCategory(id)) })),
    ...COMPARISONS.map((c) => ({ path: `/compare/${c.slug}/`, lastmod: latestOf(date(c.leftId), date(c.rightId)) })),
    ...ds.credits.map((c) => ({ path: `/credits/${c.id}/`, lastmod: c.last_verified })),
  ].map((u) => ({ loc: canonicalUrl(u.path), lastmod: u.lastmod }));

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${escXml(u.loc)}</loc>\n    <lastmod>${escXml(u.lastmod)}</lastmod>\n  </url>`).join('\n')}
</urlset>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
