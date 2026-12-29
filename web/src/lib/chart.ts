import type { ExpiryPoint, ScalingPoint } from './types';

function fmtUsd(v: number): string {
  if (v >= 1000) return `$${(v / 1000).toFixed(1)}k`;
  return `$${Math.round(v)}`;
}

export function renderScalingSvg(points: ScalingPoint[]): string {
  const w = 440;
  const h = 212;
  const padL = 48;
  const padR = 20;
  const padT = 20;
  const padB = 46;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const maxY = Math.max(20, ...points.map((p) => p.monthly_usd)) * 1.15;

  const coords = points.map((p, i) => {
    const x = padL + (i / Math.max(1, points.length - 1)) * innerW;
    const y = padT + innerH - (p.monthly_usd / maxY) * innerH;
    return { x, y, p };
  });

  const path = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const yTicks = [0, 0.5, 1].map((t) => {
    const val = maxY * t;
    const y = padT + innerH - t * innerH;
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="#e5e2da" stroke-width="1"/>
      <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="10" fill="#78716c">${fmtUsd(val)}</text>`;
  }).join('');

  const dots = coords.map((c) => {
    const label = c.p.mau >= 1000 ? `${c.p.mau / 1000}K` : String(c.p.mau);
    return `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5" fill="#1e3a5f"/>
      <text x="${c.x.toFixed(1)}" y="${(c.y - 8).toFixed(1)}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9.5" fill="#18181b">${fmtUsd(c.p.monthly_usd)}</text>
      <text x="${c.x.toFixed(1)}" y="${h - 24}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10" fill="#57534e">${label}</text>`;
  }).join('');

  return `<svg class="svg-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Monthly infrastructure cost by active users">
    ${yTicks}
    <path d="${path}" fill="none" stroke="#1e3a5f" stroke-width="2"/>
    ${dots}
    <text x="${padL + innerW / 2}" y="${h - 6}" text-anchor="middle" font-family="IBM Plex Sans, sans-serif" font-size="10.5" fill="#78716c">Users a month</text>
  </svg>`;
}

export function renderExpirySvg(points: ExpiryPoint[], creditUsd: number, expiryMonths: number): string {
  const w = 440;
  const h = 212;
  const padL = 48;
  const padR = 14;
  const padT = 20;
  const padB = 46;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const maxY = Math.max(20, ...points.map((p) => p.billed_usd + p.offset_usd)) * 1.15;
  const slotW = innerW / points.length;
  const barW = slotW - 3;
  const hasCredit = points.some((p) => p.offset_usd > 0);

  const yTicks = [0, 0.5, 1].map((t) => {
    const val = maxY * t;
    const y = padT + innerH - t * innerH;
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="#e5e2da" stroke-width="1"/>
      <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="10" fill="#78716c">${fmtUsd(val)}</text>`;
  }).join('');

  const bars = points.map((p, i) => {
    const x = padL + i * slotW + 1.5;
    const billedH = (p.billed_usd / maxY) * innerH;
    const offsetH = (p.offset_usd / maxY) * innerH;
    const billedY = padT + innerH - billedH;
    const offsetY = billedY - offsetH;
    const label = p.month === 1 || p.month === 6 || p.month === 12 || p.month === 18 || p.month === 24
      ? `<text x="${(x + barW / 2).toFixed(1)}" y="${h - 24}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9.5" fill="#57534e">M${p.month}</text>`
      : '';
    return `<rect x="${x.toFixed(1)}" y="${offsetY.toFixed(1)}" width="${barW.toFixed(1)}" height="${offsetH.toFixed(1)}" fill="#bbf7d0" rx="1"/>
      <rect x="${x.toFixed(1)}" y="${billedY.toFixed(1)}" width="${barW.toFixed(1)}" height="${billedH.toFixed(1)}" fill="#1e3a5f" rx="1"/>
      ${label}`;
  }).join('');

  let marker: [month: number, text: string] | undefined;
  const spent = points.reduce((sum, p) => sum + p.offset_usd, 0);
  const last = points.findLast((p) => p.offset_usd > 0);
  if (last && spent > creditUsd - 0.005) marker = [last.month, `Credit used up in month ${last.month}`];
  else if (last && expiryMonths <= points.length) marker = [expiryMonths, `Credit expires after month ${expiryMonths}`];
  const mark = ([month, text]: [number, string]) => {
    const x = padL + month * slotW;
    const right = x > padL + innerW / 2;
    return `<line x1="${x.toFixed(1)}" y1="${padT - 12}" x2="${x.toFixed(1)}" y2="${padT + innerH}" stroke="#b91c1c" stroke-width="1" stroke-dasharray="3,2"/>
      <text x="${(x + (right ? -5 : 5)).toFixed(1)}" y="${padT - 5}" text-anchor="${right ? 'end' : 'start'}" font-family="IBM Plex Sans, sans-serif" font-size="10.5" fill="#b91c1c">${text}</text>`;
  };

  return `<svg class="svg-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="The bill of the next 24 months, and how much of it the credit pays${marker ? `. ${marker[1]}` : ''}">
    ${yTicks}
    ${bars}
    ${marker ? mark(marker) : ''}
    <text x="${padL + innerW / 2}" y="${h - 6}" text-anchor="middle" font-family="IBM Plex Sans, sans-serif" font-size="10.5" fill="#78716c">${hasCredit ? 'Green: the credit pays. Blue: you pay.' : points.some((p) => p.billed_usd > 0) ? 'You pay all of it.' : 'There is nothing to pay.'}</text>
  </svg>`;
}
