import { countOf, exact, fixed, round2 } from './amounts';
import { REQUESTS_PER_USER, priceTier, soldByMemory, tierFits } from './pricing';
import type {
  ProjectEstimate,
  ProjectPlan,
  ProjectRule,
  ProjectUse,
  Service,
  StackInput,
  Tier,
} from './types';

/** An average month of 730 hours, as the vendors count it. */
const DAYS_PER_MONTH = 730 / 24;

/**
 * The part of the projects a plan takes. The paid plan next to a free one carries the traffic of all of them.
 */
interface ProjectShare { count: number; total: number; traffic: boolean }
interface ProjectCost { usd: number; parts: string[] }

const projectInput = (use: ProjectUse, mau: number, db_gb: number, egress_gb: number): StackInput => ({
  hosting_id: '', database_id: '', auth_id: '', email_id: '', llm_model_id: '',
  mau, seats: 1, db_gb, db_memory_gb: 0, requests_per_user: REQUESTS_PER_USER, egress_gb, emails_per_month: 0,
  ai_requests_per_day: 0, avg_input_tokens: 0, avg_output_tokens: 0, cache_hit_pct: 0, commercial: use.commercial > 0, need_soc2: false,
});

/**
 * Traffic above what is included. Undefined where an included amount without a rate is a limit;
 * a plan that names neither does not meter traffic.
 */
function projectTraffic(tier: Tier, included: number, egressGb: number): { over: number; usd: number } | undefined {
  const over = Math.max(0, egressGb - included);
  if (over > 0 && tier.included_egress_gb > 0 && tier.overage_egress_per_gb_usd === 0) return undefined;
  return { over, usd: over * tier.overage_egress_per_gb_usd };
}

const trafficPart = (tier: Tier, t: { over: number; usd: number }): string =>
  `${fixed(t.over, 1)} GB egress x $${exact(tier.overage_egress_per_gb_usd)} = $${fixed(t.usd, 2)}`;

/** One plan for its share of the projects. Undefined when they do not fit. */
function priceProjectPlan(svc: Service, tier: Tier, p: ProjectPlan, use: ProjectUse, share: ProjectShare): ProjectCost | undefined {
  const n = share.count;
  const hours = use.awake_hours * DAYS_PER_MONTH;
  // The traffic a visitor causes leaves the host. The app reads its database within the same cloud.
  const egressGb = share.traffic && svc.category === 'hosting' ? share.total * use.egress_gb : 0;
  // A paid plan counts the free projects next to it: they are in the same account.
  if (p.max_projects > 0 && (share.traffic ? share.total : n) > p.max_projects) return undefined;
  if (p.always_sleeps && use.awake_hours >= 24) return undefined;
  if ((p.hours_each > 0 && hours > p.hours_each) || (p.hours_total > 0 && n * hours > p.hours_total)) return undefined;
  if (p.max_total_db_gb > 0 && n * use.db_gb > p.max_total_db_gb) return undefined;
  const pooled = p.billing === 'pooled';
  // A plan that limits awake hours already limits what the users can do.
  const mau = pooled ? use.mau * n : p.hours_each > 0 ? 0 : use.mau;
  const inp = projectInput(use, mau, pooled ? n * use.db_gb : use.db_gb, pooled ? egressGb : 0);
  if (!tierFits(tier, inp, svc.category, 0, soldByMemory(svc))) return undefined;
  if (pooled) {
    const cost = priceTier(tier, inp, svc.category, svc.bills_requests);
    return { usd: cost.total, parts: cost.parts };
  }
  if (p.billing === 'hourly') {
    const used = [`${n} x ${fixed(hours, 0)} awake hours x $${fixed(p.hour_usd, 4)}`];
    if (p.storage_per_gb_usd > 0) used.push(`${fixed(n * use.db_gb, 1)} GB x $${fixed(p.storage_per_gb_usd, 2)}`);
    if (egressGb > 0 && p.egress_per_gb_usd > 0) used.push(`${fixed(egressGb, 1)} GB egress x $${exact(p.egress_per_gb_usd)}`);
    const usage = n * (hours * p.hour_usd + use.db_gb * p.storage_per_gb_usd) + egressGb * p.egress_per_gb_usd;
    if (p.credit_is_cap && usage > p.credit_usd + 1e-9) return undefined;
    const extra = Math.max(0, usage - p.credit_usd);
    const parts = p.credit_usd > 0
      ? [`${tier.name} $${p.fee_usd.toFixed(2)} + $${fixed(extra, 2)} above the $${p.credit_usd.toFixed(2)} usage credit (${used.join(' + ')} = $${fixed(usage, 2)})`]
      : used;
    return { usd: p.fee_usd + extra, parts };
  }
  const traffic = projectTraffic(tier, tier.included_egress_gb * (p.egress_shared ? 1 : share.total), egressGb);
  if (!traffic) return undefined;
  const each = priceTier(tier, inp, svc.category, svc.bills_requests).total - p.fee_usd;
  const parts: string[] = [];
  if (p.fee_usd > 0) parts.push(`${tier.name} $${fixed(p.fee_usd, 2)} once`);
  if (each > 0) parts.push(`${countOf(n, 'project')} x $${fixed(each, 2)}`);
  if (traffic.usd > 0) parts.push(trafficPart(tier, traffic));
  return { usd: p.fee_usd + n * each + traffic.usd, parts };
}

/** The cheapest servers that hold all projects. They can have different sizes. */
function priceProjectServers(svc: Service, sizes: { p: ProjectPlan; tier: Tier }[], use: ProjectUse): ProjectEstimate | undefined {
  const prices = sizes.map(({ p, tier }) => {
    const inp = projectInput(use, use.mau * Math.min(use.projects, p.max_projects), use.db_gb, 0);
    return tierFits(tier, inp, svc.category, 0, soldByMemory(svc)) ? priceTier(tier, inp, svc.category, svc.bills_requests).total : undefined;
  });
  // The cheapest way to hold 1, 2, 3 and more projects, each built on the smaller ones.
  const best: { usd: number; servers: number[] }[] = [{ usd: 0, servers: sizes.map(() => 0) }];
  for (let held = 1; held <= use.projects; held++) {
    let low: { usd: number; servers: number[] } | undefined;
    prices.forEach((usd, i) => {
      if (usd === undefined) return;
      const before = best[Math.max(0, held - sizes[i].p.max_projects)];
      if (!low || before.usd + usd < low.usd) low = { usd: before.usd + usd, servers: before.servers.map((n, k) => (k === i ? n + 1 : n)) };
    });
    if (!low) return undefined;
    best.push(low);
  }
  const { usd, servers } = best[use.projects];
  const used = sizes.map((_, i) => i).filter((i) => servers[i] > 0).reverse();
  const traffic = projectTraffic(sizes[used[0]].tier, used.reduce((sum, i) => sum + servers[i] * sizes[i].tier.included_egress_gb, 0), use.projects * use.egress_gb);
  if (!traffic) return undefined;
  const count = servers.reduce((sum, n) => sum + n, 0);
  const parts = used.map((i) => `${count === 1 ? '' : `${sizes[i].tier.name} `}${servers[i] > 1 ? `${servers[i]} x ` : ''}$${fixed(prices[i]!, 2)}`);
  if (traffic.usd > 0) parts.push(trafficPart(sizes[used[0]].tier, traffic));
  return { tier_ids: used.map((i) => sizes[i].tier.id), plan: count === 1 ? sizes[used[0]].tier.name : countOf(count, 'server'), monthly_usd: round2(usd + traffic.usd), formula: parts.join(' + ') };
}

/** The cheapest way to run several projects of the same size for one month. Undefined when no plan takes them. */
export function estimateProjects(svc: Service, rule: ProjectRule, use: ProjectUse): ProjectEstimate | undefined {
  const plans = rule.plans.map((p) => ({ p, tier: svc.tiers.find((t) => t.id === p.tier_id)! }));
  if (rule.plans.every((p) => p.billing === 'server')) return priceProjectServers(svc, plans, use);
  const total = use.projects;
  let best: ProjectEstimate | undefined;
  const offer = (tiers: Tier[], usd: number, parts: string[]) => {
    const monthly_usd = round2(usd);
    if (!best || monthly_usd < best.monthly_usd) best = { tier_ids: tiers.map((t) => t.id), plan: tiers.map((t) => t.name).join(' and '), monthly_usd, formula: parts.join(' + ') };
  };
  for (const { p, tier } of plans) {
    const cost = priceProjectPlan(svc, tier, p, use, { count: total, total, traffic: true });
    if (cost) offer([tier], cost.usd, cost.parts);
  }
  // As many projects as fit on the small plan, the others on a paid one. The ones that earn money are among the paid ones.
  for (const small of plans.filter((x) => x.p.beside_paid)) {
    let count = total - 1;
    let first: ProjectCost | undefined;
    while (count > 0 && !(first = priceProjectPlan(svc, small.tier, small.p, { ...use, commercial: 0 }, { count, total, traffic: false }))) count--;
    if (!first) continue;
    for (const { p, tier } of plans.filter((x) => !x.p.beside_paid)) {
      const cost = priceProjectPlan(svc, tier, p, use, { count: total - count, total, traffic: true });
      if (cost) offer([small.tier, tier], first.usd + cost.usd, [...(first.usd > 0 ? first.parts : [`${countOf(count, 'project')} free`]), ...cost.parts]);
    }
  }
  return best;
}
