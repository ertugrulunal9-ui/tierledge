import { buildScenarioInputs } from './comparisons';
import { estimateLayer } from './pricing';
import type { Dataset, LayerEstimate, Service, StackInput } from './types';

export interface RankedService {
  svc: Service;
  est: LayerEstimate;
}

/** Every tracked option in a category at this usage: plans that fit first, cheapest first. */
export function rankCategory(ds: Pick<Dataset, 'services'>, category: string, inp: StackInput): RankedService[] {
  return ds.services
    .filter((s) => s.category === category)
    .map((svc) => ({ svc, est: estimateLayer(ds, svc, inp) }))
    .sort((a, b) => Number(b.est.fits) - Number(a.est.fits) || a.est.monthly_usd - b.est.monthly_usd || a.svc.name.localeCompare(b.svc.name));
}

/** The commercial team scenario with its usage scaled in proportion to monthly active users. */
export function scaledTeamInput(mau: number): StackInput {
  const team = buildScenarioInputs()[2].input;
  const r = mau / team.mau;
  return {
    ...team,
    mau,
    db_gb: Math.max(0.2, team.db_gb * r),
    egress_gb: Math.max(1, team.egress_gb * r),
    emails_per_month: Math.max(100, Math.round(team.emails_per_month * r)),
  };
}

/** The commercial team scenario on a database server with this much memory. */
export function serverSizeInput(memoryGb: number): StackInput {
  return { ...buildScenarioInputs()[2].input, db_memory_gb: memoryGb };
}

/** 500 to 200,000 users: every 500 up to 10,000, then every 1,000. */
const SWEEP_MAU = [
  ...Array.from({ length: 20 }, (_, i) => (i + 1) * 500),
  ...Array.from({ length: 190 }, (_, i) => 10_000 + (i + 1) * 1000),
];

export interface WinnerRange {
  fromMau: number;
  toMau: number;
  winner: Service | 'same price' | 'neither fits';
  from: { left: LayerEstimate; right: LayerEstimate };
  to: { left: LayerEstimate; right: LayerEstimate };
}

/** Which of two services is cheaper as a commercial 3-seat product grows, as consecutive ranges. */
export function winnerRanges(ds: Pick<Dataset, 'services'>, left: Service, right: Service): WinnerRange[] {
  const ranges: WinnerRange[] = [];
  for (const mau of SWEEP_MAU) {
    const inp = scaledTeamInput(mau);
    const point = { left: estimateLayer(ds, left, inp), right: estimateLayer(ds, right, inp) };
    const l = point.left.fits ? point.left.monthly_usd : Infinity;
    const r = point.right.fits ? point.right.monthly_usd : Infinity;
    const winner = l < r ? left : r < l ? right : l === Infinity ? 'neither fits' : 'same price';
    const last = ranges[ranges.length - 1];
    if (last && last.winner === winner) {
      last.toMau = mau;
      last.to = point;
    } else {
      ranges.push({ fromMau: mau, toMau: mau, winner, from: point, to: point });
    }
  }
  return ranges;
}
