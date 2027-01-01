export const SITE_URL = 'https://tierledge.com';
export const SITE_NAME = 'TierLedge';
export const GITHUB_REPO = 'https://github.com/ertugrulunal9-ui/tierledge';
/** Who the About page names as the person behind the site. */
export const OWNER = { name: 'ertugrulunal9-ui', url: 'https://github.com/ertugrulunal9-ui' };
/** Covers the price data, not vendor names or logos. The owner chose it on 2026-12-25. */
export const DATA_LICENSE = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };

export function canonicalUrl(pathname: string): string {
  const clean = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (clean === '/') return `${SITE_URL}/`;
  const hasExt = /\.[a-z0-9]+$/i.test(clean);
  if (hasExt) return `${SITE_URL}${clean}`;
  return `${SITE_URL}${clean.endsWith('/') ? clean : `${clean}/`}`;
}

export function reportIssueUrl(title: string, details?: string): string {
  const params = new URLSearchParams({ title });
  if (details) params.set('body', details);
  return `${GITHUB_REPO}/issues/new?${params.toString()}`;
}
