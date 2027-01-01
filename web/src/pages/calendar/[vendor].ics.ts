import rawBundle from '../../data/bundle.json';
import { calendarFile, isDated, plannedChanges, vendorSlug, type DatedChange } from '../../lib/comingChanges';
import { canonicalUrl, SITE_NAME } from '../../lib/siteConfig';
import type { Dataset } from '../../lib/types';

export function getStaticPaths() {
  const all = plannedChanges(rawBundle as unknown as Dataset).filter(isDated);
  const vendors = [...new Set(all.map((c) => c.vendor))];
  return [
    { params: { vendor: 'all' }, props: { name: `Price changes and shutdowns (${SITE_NAME})`, changes: all } },
    { params: { vendor: 'models' }, props: { name: `AI model shutdowns (${SITE_NAME})`, changes: all.filter((c) => c.kind === 'model') } },
    ...vendors.map((v) => ({ params: { vendor: vendorSlug(v) }, props: { name: `${v}: price changes and shutdowns (${SITE_NAME})`, changes: all.filter((c) => c.vendor === v) } })),
  ];
}

export function GET({ props }: { props: { name: string; changes: DatedChange[] } }): Response {
  return new Response(calendarFile(props.name, props.changes, canonicalUrl('/price-changes/')), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
}
