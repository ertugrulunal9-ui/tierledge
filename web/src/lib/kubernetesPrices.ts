import type { NumberField } from '../scripts/numberInputs';
import { longDate, monthYear, planPrice } from './display';
import { estimateKubernetes } from './toolPricing';
import type { Dataset, KubernetesEstimate, KubernetesHost } from './types';

type Data = Pick<Dataset, 'kubernetes_hosts'>;

/** The calculator's state. The last three are 1 when they are ticked. */
export type KubernetesState = Record<'nodes' | 'cpu' | 'memory' | 'dedicated' | 'safe' | 'old', number>;
export const KUBERNETES_FIELDS: NumberField<keyof KubernetesState>[] = (['nodes', 'cpu', 'memory', 'dedicated', 'safe', 'old'] as const).map((key) => ({ key, id: `ku-${key}`, param: key }));
export const MAX_KUBERNETES = { nodes: 100, cpu: 16, memory: 64 };

const START: KubernetesState = { nodes: 3, cpu: 2, memory: 4, dedicated: 0, safe: 0, old: 0 };
export const KUBERNETES_EXAMPLES: { id: string; label: string; state: KubernetesState }[] = [
  { id: 'small', label: '3 small nodes', state: START },
  { id: 'production', label: 'Production', state: { nodes: 3, cpu: 4, memory: 16, dedicated: 1, safe: 1, old: 0 } },
  { id: 'old', label: 'Production, old version', state: { nodes: 3, cpu: 4, memory: 16, dedicated: 1, safe: 1, old: 1 } },
  { id: 'large', label: '20 large nodes', state: { nodes: 20, cpu: 8, memory: 32, dedicated: 1, safe: 1, old: 0 } },
];

export interface KubernetesRow {
  host: KubernetesHost;
  est: KubernetesEstimate | null;
}

/** Every host, cheapest first. Those that cannot do it come last. */
export function kubernetesRows(ds: Data, s: KubernetesState): KubernetesRow[] {
  const use = { nodes: s.nodes, memory_gb: s.memory, vcpus: s.cpu, dedicated: s.dedicated === 1, safe: s.safe === 1, old: s.old === 1 };
  return ds.kubernetes_hosts
    .map((host) => ({ host, est: estimateKubernetes(host, use) }))
    .sort((a, b) => (a.est?.monthly_usd ?? Infinity) - (b.est?.monthly_usd ?? Infinity));
}

/** The tier and the nodes that the price is for, or why there is none. */
export function kubernetesText({ host, est }: KubernetesRow, s: KubernetesState): string {
  if (!est) {
    if (s.old === 1 && host.tiers.every((t) => t.old_usd === null)) return host.versions.length ? 'Sells no support for old versions, and upgrades the cluster' : 'We could not read its rules for old versions';
    return 'No node this large in our list';
  }
  const size = (name: string) => {
    const n = host.nodes.find((x) => x.name === name)!;
    return `${n.name} with ${n.vcpus} vCPU and ${n.memory_gb} GB`;
  };
  const parts = est.system_node && est.node && est.node !== est.system_node
    ? [`${host.system_nodes} × ${size(est.system_node)} for the system`, `${est.nodes - host.system_nodes} × ${size(est.node)}`]
    : [`${est.nodes} × ${size((est.node ?? est.system_node)!)}`];
  return `${host.tiers.length > 1 ? `${est.tier}: ` : ''}${parts.join(', ')}${est.nodes > s.nodes ? `. ${host.system_nodes} nodes are the least` : ''}`;
}

/** What stands in place of a price. */
export const kubernetesMissing = (h: KubernetesHost, s: KubernetesState): string => (s.old === 1 && h.versions.length === 0 ? 'Not known' : 'Not sold');

/** One sentence with the cheapest and the dearest host. */
export function kubernetesHeadline(rows: KubernetesRow[], s: KubernetesState): string {
  const priced = rows.filter((r) => r.est);
  const what = `${s.nodes} node${s.nodes === 1 ? '' : 's'} with ${s.cpu} vCPU and ${s.memory} GB${s.old === 1 ? ' on an old version' : ''}`;
  if (priced.length === 0) return `${what}: no host here sells that.`;
  const text = (r: KubernetesRow) => `${planPrice(r.est!.monthly_usd)} a month at ${r.host.name}`;
  return priced.length === 1 ? `${what} cost${s.nodes === 1 ? 's' : ''} ${text(priced[0])}.` : `${what} cost${s.nodes === 1 ? 's' : ''} from ${text(priced[0])} to ${text(priced[priced.length - 1])}.`;
}

/** A day of a version, as exact as the vendor names it. */
export const versionDay = (h: Pick<KubernetesHost, 'by_month'>, date: string): string => (h.by_month ? monthYear(date) : longDate(date));
