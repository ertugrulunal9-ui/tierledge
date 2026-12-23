import type { ExpiryPoint, ScalingPoint } from '../lib/types';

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
    <text x="${padL + innerW / 2}" y="${h - 6}" text-anchor="middle" font-family="IBM Plex Sans, sans-serif" font-size="10.5" fill="#78716c">Monthly Active Users (MAU)</text>
  </svg>`;
}

export function renderExpirySvg(points: ExpiryPoint[], expiryMonths = 12): string {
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
  const exhausted = hasCredit ? points.find((p) => p.offset_usd === 0 && p.billed_usd > 0) : undefined;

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
    const isCliffCash = hasCredit && (p.month > expiryMonths || (p.offset_usd === 0 && p.billed_usd > 0));
    const label = p.month === 1 || p.month === 6 || p.month === 12 || p.month === 18 || p.month === 24
      ? `<text x="${(x + barW / 2).toFixed(1)}" y="${h - 24}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9.5" fill="#57534e">M${p.month}</text>`
      : '';
    return `<rect x="${x.toFixed(1)}" y="${offsetY.toFixed(1)}" width="${barW.toFixed(1)}" height="${offsetH.toFixed(1)}" fill="#bbf7d0" rx="1"/>
      <rect x="${x.toFixed(1)}" y="${billedY.toFixed(1)}" width="${barW.toFixed(1)}" height="${billedH.toFixed(1)}" fill="${isCliffCash ? '#b91c1c' : '#1e3a5f'}" rx="1"/>
      ${label}`;
  }).join('');

  let markerSvg = '';
  if (hasCredit && expiryMonths < 24) {
    const expiryX = (padL + expiryMonths * slotW).toFixed(1);
    markerSvg = `<line x1="${expiryX}" y1="${padT - 4}" x2="${expiryX}" y2="${padT + innerH}" stroke="#b91c1c" stroke-width="1" stroke-dasharray="3,2"/>
      <text x="${expiryX}" y="${padT - 8}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9" fill="#b91c1c">${expiryMonths}m cliff</text>`;
  } else if (hasCredit && exhausted) {
    const outX = (padL + (exhausted.month - 1) * slotW).toFixed(1);
    markerSvg = `<line x1="${outX}" y1="${padT - 4}" x2="${outX}" y2="${padT + innerH}" stroke="#b91c1c" stroke-width="1" stroke-dasharray="3,2"/>
      <text x="${outX}" y="${padT - 8}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="9" fill="#b91c1c">M${exhausted.month} out</text>`;
  } else if (hasCredit) {
    markerSvg = `<text x="${w - padR}" y="${padT - 8}" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="9" fill="#15803d">24m credit window</text>`;
  }

  return `<svg class="svg-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="24-month cash bill and credit expiry cliff">
    ${yTicks}
    ${bars}
    ${markerSvg}
    <text x="${padL + innerW / 2}" y="${h - 6}" text-anchor="middle" font-family="IBM Plex Sans, sans-serif" font-size="10.5" fill="#78716c">Green = credit covered | Blue/Red = billed cash</text>
  </svg>`;
}
