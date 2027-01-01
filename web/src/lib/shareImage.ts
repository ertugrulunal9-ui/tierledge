import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import opentype, { type Font } from 'opentype.js';
import sharp from 'sharp';
import type { ShareCard } from './shareCards';
import { SITE_NAME, SITE_URL } from './siteConfig';

// Letters are drawn as outlines from the site's own fonts, so the picture does not depend on what the build machine has installed.
const require = createRequire(join(process.cwd(), 'package.json'));
function load(file: string): Font {
  const data = readFileSync(require.resolve(`@fontsource/${file}`));
  return opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
}
const FONTS = {
  text: load('ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff'),
  bold: load('ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff'),
  mono: load('ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff'),
};
type Face = keyof typeof FONTS;

export const WIDTH = 1200;
export const HEIGHT = 630;
const EDGE = 56;
const RIGHT = WIDTH - EDGE;
const COLUMN = 290;
const TABLE_END = 552;
const COLOR = { paper: '#faf9f5', ink: '#18181b', second: '#57534e', muted: '#78716c', border: '#cfcac0', accent: '#1e3a5f', soft: '#e6edf5' };

const width = (s: string, face: Face, size: number) => FONTS[face].getAdvanceWidth(s, size);

function draw(s: string, x: number, y: number, face: Face, size: number, color: string, align: 'left' | 'right' = 'left'): string {
  const missing = [...s].find((c) => FONTS[face].charToGlyphIndex(c) === 0);
  if (missing) throw new Error(`Share image: the font has no "${missing}", needed for "${s}"`);
  const left = align === 'right' ? x - width(s, face, size) : x;
  return `<path fill="${color}" d="${FONTS[face].getPath(s, left, y, size).toPathData(1)}"/>`;
}

/** The largest size at which the text fits on one line. */
function fit(s: string, face: Face, room: number, from: number, to: number): number {
  for (let size = from; size >= to; size -= 1) if (width(s, face, size) <= room) return size;
  throw new Error(`Share image: "${s}" does not fit in ${room} pixels`);
}

function wrap(s: string, face: Face, size: number, most: number): string[] {
  const lines: string[] = [];
  for (const word of s.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && width(`${last} ${word}`, face, size) <= RIGHT - EDGE) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  if (lines.length > most) throw new Error(`Share image: "${s}" needs ${lines.length} lines`);
  return lines;
}

export function cardSvg(card: ShareCard): string {
  const out: string[] = [
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="${COLOR.paper}"/><rect width="${WIDTH}" height="14" fill="${COLOR.accent}"/>`,
    draw(SITE_NAME, EDGE, 78, 'bold', 32, COLOR.accent),
    draw(card.section, RIGHT, 78, 'text', 28, COLOR.muted, 'right'),
  ];

  const titleSize = fit(card.title, 'bold', RIGHT - EDGE, 68, 44);
  let y = 104 + titleSize;
  out.push(draw(card.title, EDGE, y, 'bold', titleSize, COLOR.ink));
  y += 14;
  for (const line of wrap(card.note, 'text', 28, 2)) {
    y += 36;
    out.push(draw(line, EDGE, y, 'text', 28, COLOR.second));
  }

  const head = card.columns ? 42 : 0;
  const rowHeight = Math.min(70, Math.floor((TABLE_END - (y + 26) - head) / card.rows.length));
  if (rowHeight < 46) throw new Error(`Share image: no room for ${card.rows.length} rows under "${card.title}"`);
  const top = TABLE_END - rowHeight * card.rows.length;
  if (card.columns) out.push(draw('Per month', EDGE + 16, top - 14, 'text', 25, COLOR.muted));
  card.columns?.forEach((name, i) => {
    out.push(draw(name, RIGHT - 16 - (card.columns!.length - 1 - i) * COLUMN, top - 14, 'bold', fit(name, 'bold', COLUMN - 20, 25, 18), COLOR.accent, 'right'));
  });
  card.rows.forEach((row, i) => {
    const rowTop = top + i * rowHeight;
    const base = rowTop + rowHeight / 2 + 11;
    // Without columns there is room for one value only, and a second one is drawn over it.
    if (row.values.length !== (card.columns?.length ?? 1)) throw new Error(`Share image: "${row.label}" under "${card.title}" has ${row.values.length} values`);
    if (row.lead) out.push(`<rect x="${EDGE}" y="${rowTop}" width="${RIGHT - EDGE}" height="${rowHeight}" fill="${COLOR.soft}"/>`);
    out.push(`<rect x="${EDGE}" y="${rowTop}" width="${RIGHT - EDGE}" height="${i === 0 ? 3 : 1}" fill="${i === 0 ? COLOR.ink : COLOR.border}"/>`);
    const taken = card.columns ? card.columns.length * COLUMN : width(row.values[0], 'mono', 34) + 40;
    out.push(draw(row.label, EDGE + 16, base, row.lead ? 'bold' : 'text', fit(row.label, row.lead ? 'bold' : 'text', RIGHT - EDGE - 32 - taken, 31, 22), COLOR.ink));
    row.values.forEach((v, j) => {
      const size = fit(v, 'mono', card.columns ? COLUMN - 20 : 600, 34, 24);
      out.push(draw(v, RIGHT - 16 - (row.values.length - 1 - j) * COLUMN, base, 'mono', size, COLOR.ink, 'right'));
    });
  });
  out.push(`<rect x="${EDGE}" y="${TABLE_END}" width="${RIGHT - EDGE}" height="1" fill="${COLOR.border}"/>`);
  out.push(draw(SITE_URL.replace('https://', ''), EDGE, 598, 'bold', 25, COLOR.accent));
  out.push(draw(`Prices checked ${card.checked}`, RIGHT, 598, 'text', 25, COLOR.muted, 'right'));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">${out.join('')}</svg>`;
}

// 16 colours keep a card near 22 kB. With 17 to 256, sharp 0.35 writes about 250 and the file is 60% larger.
export const cardPng = (card: ShareCard): Promise<Buffer> => sharp(Buffer.from(cardSvg(card))).png({ palette: true, colours: 16, effort: 7 }).toBuffer();
