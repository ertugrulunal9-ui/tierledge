import type { NumberField } from '../scripts/numberInputs';
import { BUILD_DATE, longDate, rate, usd } from './display';
import { estimateImages, freePictures, pictureUsd } from './toolPricing';
import type { Dataset, ImageModel, ImageUse } from './types';

type Data = Pick<Dataset, 'image_generation'>;

/** The calculator's state. `size` is 1, 2 or 4 for 1K, 2K and 4K, `vendor` is 0 for all or a place in `imageVendors`, `batch` is 1 or 0. */
export type ImageState = Record<'images' | 'size' | 'vendor' | 'batch', number>;
export const IMAGE_FIELDS: NumberField<keyof ImageState>[] = (['images', 'size', 'vendor', 'batch'] as const).map((key) => ({ key, id: `im-${key}`, param: key }));
export const MAX_IMAGES = 100_000_000;
export const IMAGE_SIZES: { value: number; label: string; short: string }[] = [
  { value: 1, label: '1K, 1024 × 1024', short: '1K' },
  { value: 2, label: '2K, 2048 × 2048', short: '2K' },
  { value: 4, label: '4K, 3840 × 2160', short: '4K' },
];

export const IMAGE_EXAMPLES: { id: string; label: string; state: ImageState }[] = [
  { id: 'thousand', label: '1,000 images', state: { images: 1000, size: 1, vendor: 0, batch: 0 } },
  { id: 'app', label: 'Avatar app', state: { images: 50_000, size: 1, vendor: 0, batch: 0 } },
  { id: 'catalog', label: 'Overnight catalog', state: { images: 10_000, size: 2, vendor: 0, batch: 1 } },
  { id: 'posters', label: '4K posters', state: { images: 100, size: 4, vendor: 0, batch: 0 } },
];
export const IMAGE_EXAMPLE_NOTE = '"Avatar app" makes 50,000 small images a month, "Overnight catalog" 10,000 product pictures in 2K that may take a day.';

const imageUse = (s: ImageState): ImageUse => ({ images: s.images, size_k: s.size, batch: s.batch === 1 });

/** "GPT-Image-2.6, medium" */
export const imageLabel = (m: ImageModel): string => `${m.name}${m.quality ? `, ${m.quality}` : ''}`;

export const imageVendors = (ds: Data): string[] => [...new Set(ds.image_generation.map((m) => m.provider))];

/** Models that still answer today. */
export const openImageModels = (ds: Data): ImageModel[] => ds.image_generation.filter((m) => !m.closes || m.closes > BUILD_DATE);

export interface ImageRow {
  m: ImageModel;
  /** Dollars for one picture, with the batch discount when it is asked for. */
  each?: number;
  /** Undefined when the model does not make that size. */
  cost?: number;
}

/** Cheapest first. Models that do not make the size come last. */
export function rankImages(ds: Data, s: ImageState): ImageRow[] {
  const [u, vendor] = [imageUse(s), imageVendors(ds)[s.vendor - 1]];
  const row = (m: ImageModel): ImageRow => {
    const list = pictureUsd(m, u.size_k);
    return { m, cost: estimateImages(m, u), each: list === undefined ? undefined : list * (1 - (u.batch ? (m.batch_discount_pct ?? 0) : 0) / 100) };
  };
  return openImageModels(ds).filter((m) => !vendor || m.provider === vendor).map(row).sort((a, b) => Number(a.cost === undefined) - Number(b.cost === undefined) || (a.cost ?? 0) - (b.cost ?? 0) || (a.each ?? 0) - (b.each ?? 0) || Number(Boolean(a.m.closes)) - Number(Boolean(b.m.closes)));
}

const sizeName = (size: number): string => IMAGE_SIZES.find((s) => s.value === size)!.short;
export function imageCells(r: ImageRow, s: ImageState): { each: string; month: string; detail: string; noBatch: boolean } {
  return {
    each: r.each === undefined ? '–' : rate(r.each),
    month: r.cost === undefined ? `No ${sizeName(s.size)}` : r.cost === 0 && s.images > freePictures(r.m, s.size) ? 'under $0.01' : usd(r.cost),
    detail: `${r.m.api_names.join(' or ')}. ${r.m.note}${r.m.free ? ` Free: ${r.m.free}` : ''}`,
    noBatch: s.batch === 1 && r.cost !== undefined && r.m.batch_discount_pct === null,
  };
}

/** One sentence about the cheapest models that make the size and stay open. */
export function imageHeadline(rows: ImageRow[], s: ImageState): string {
  const fits = rows.filter((r) => r.cost !== undefined && !r.m.closes);
  const say = (r: ImageRow) => `${r.cost! > 0 ? usd(r.cost!) : s.images <= freePictures(r.m, s.size) ? 'nothing' : 'less than a cent'} on ${imageLabel(r.m)} (${r.m.provider})`;
  if (fits.length === 0) return `${s.vendor ? `${rows[0]?.m.provider ?? 'This vendor'} has` : 'There are'} no ${sizeName(s.size)} images in this list. Choose another size${s.vendor ? ' or all vendors' : ''}.`;
  const next = fits.find((r) => r.m.provider !== fits[0].m.provider);
  const one = s.images === 1;
  return `${s.images.toLocaleString('en-US')} image${one ? '' : 's'} a month in ${sizeName(s.size)} cost${one ? 's' : ''} ${say(fits[0])}${next && next.cost! > 0 ? ` or ${say(next)}` : ''}.`;
}

export const imageBadge = (m: ImageModel): string => (m.closes ? `Until ${longDate(m.closes)}` : '');
