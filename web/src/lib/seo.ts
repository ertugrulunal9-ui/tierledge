import { shareImage } from './shareCards';
import { canonicalUrl, DATA_LICENSE, SITE_NAME, SITE_URL } from './siteConfig';

export interface FaqItem {
  q: string;
  a: string;
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export function buildWebAppSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Web',
    browserRequirements: 'Requires JavaScript for live calculations; datasheets are static HTML.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    description: 'Calculates the monthly bill of hosting, database, auth, email and LLM APIs, with the formula behind every number. Free, without an account.',
    image: shareImage('/').url,
  };
}

export function buildDatasetSchema(totalRecords: number, lastVerified: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: `${SITE_NAME} Cloud, LLM & Startup Credit Pricing Dataset`,
    description: `Plans, limits, price warnings, LLM token rates and the rules of startup credits in ${totalRecords} tracked vendor records.`,
    url: canonicalUrl('/methodology/'),
    license: DATA_LICENSE.url,
    dateModified: lastVerified,
    creator: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: `${SITE_URL}/`,
    },
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: `${SITE_URL}/data/tierledge-dataset.json`,
      },
      ...['llm-prices', 'service-plans'].map((file) => ({
        '@type': 'DataDownload',
        encodingFormat: 'text/csv',
        contentUrl: `${SITE_URL}/data/${file}.csv`,
      })),
      {
        '@type': 'DataDownload',
        encodingFormat: 'text/plain',
        contentUrl: `${SITE_URL}/llms-full.txt`,
      },
    ],
  };
}

export function buildBreadcrumbSchema(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: canonicalUrl(item.path),
    })),
  };
}

export function buildFaqSchema(faqs: FaqItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.a,
      },
    })),
  };
}

export function buildTechArticleSchema(args: {
  title: string;
  description: string;
  path: string;
  dateModified: string;
  citationUrl?: string;
}): Record<string, unknown> {
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: args.title,
    description: args.description,
    url: canonicalUrl(args.path),
    dateModified: args.dateModified,
    author: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: canonicalUrl('/about/'),
    },
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: `${SITE_URL}/`,
    },
    image: shareImage(args.path).url,
  };
  if (args.citationUrl) schema.citation = args.citationUrl;
  return schema;
}
