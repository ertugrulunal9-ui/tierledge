import { listNames, usd } from './display';
import type { Dataset, ListedServer, ServerList } from './types';

export const serverListOf = (ds: Pick<Dataset, 'server_lists'>, serviceId: string): ServerList | undefined => ds.server_lists.find((l) => l.service_id === serviceId);

export const priceIn = (s: ListedServer, region: string) => s.prices.find((p) => p.region === region);

/** "2 vCPUs (AMD), 4 GB RAM, 80 GB disk" */
export const specs = (s: ListedServer) => `${s.vcpus} ${s.vcpus === 1 ? 'vCPU' : 'vCPUs'} (${s.cpu}), ${s.memory_gb} GB RAM, ${s.disk_gb} GB disk`;

/** The servers in the vendor's own groups, each with the regions that sell it. What is sold out comes last. */
export function serverGroups(l: ServerList) {
  return [...new Set(l.servers.map((s) => s.line))].map((line) => {
    const servers = l.servers.filter((s) => s.line === line);
    const names = [...new Set(servers.map((s) => s.name.replace(/\d+$/, '')))];
    return {
      line,
      title: `${listNames(names)}: ${line}`,
      servers,
      regions: l.regions.filter((r) => servers.some((s) => priceIn(s, r.id))),
      dedicated: servers.every((s) => s.dedicated),
      soldOut: servers.every((s) => !s.available),
    };
  }).sort((a, b) => Number(a.soldOut) - Number(b.soldOut));
}

/** Looks up one server, so that a text about it stops the build when the list changes. */
function find(l: ServerList, name: string, region: string) {
  const server = l.servers.find((s) => s.name === name);
  const price = server && priceIn(server, region);
  if (!server || !price) throw new Error(`The text about ${l.name} names ${name}, which is not in the list`);
  return { ...server, usd: price.usd, text: usd(price.usd), tb: price.included_tb };
}

/** The short answer at the top of the page. */
export function hetznerAnswer(l: ServerList): string {
  const sold = l.servers.filter((s) => s.available && priceIn(s, 'finland')).sort((a, b) => priceIn(a, 'finland')!.usd - priceIn(b, 'finland')!.usd);
  const least = (gb: number) => sold.find((s) => s.memory_gb >= gb)!;
  const text = (s: ListedServer) => `${usd(priceIn(s, 'finland')!.usd)} (${s.name})`;
  const out = serverGroups(l).filter((g) => g.soldOut);
  return `The cheapest Hetzner Cloud server you can order is ${sold[0].name} with ${sold[0].memory_gb} GB of memory for ${usd(priceIn(sold[0], 'finland')!.usd)} a month in Helsinki. 4 GB cost ${text(least(4))}, 8 GB ${text(least(8))} and 16 GB ${text(least(16))}. ${out.length > 0 ? `The ${out[0].title.split(':')[0]} servers are cheaper, but Hetzner marked them as not available. ` : ''}Prices include an IPv4 address and leave out VAT. Checked on ${l.last_verified}.`;
}

/** Questions that only the list of Hetzner's servers can answer. */
export function hetznerFaqs(l: ServerList): { q: string; a: string }[] {
  const at = (name: string, region = 'finland') => find(l, name, region);
  const [small, smallUs] = [at('CPX22'), at('CPX21', 'usa')];
  const cheap = l.servers.filter((s) => s.memory_gb === 4 && !s.available);
  const [shared, sharedUs, own, ownUs] = [at('CPX32'), at('CPX31', 'usa'), at('CCX13'), at('CCX13', 'usa')];
  if ([small, smallUs].some((s) => s.memory_gb !== 4 || !s.available) || cheap.length !== 2) throw new Error('The text about Hetzner names its servers with 4 GB');
  if ([shared, sharedUs, own, ownUs].some((s) => s.memory_gb !== 8) || shared.vcpus !== 4 || sharedUs.vcpus !== 4 || ownUs.usd >= sharedUs.usd || own.usd <= shared.usd) throw new Error('The text about Hetzner compares its servers with 8 GB');
  return [
    {
      q: 'What does a Hetzner server with 4 GB of memory cost?',
      a: `${small.name} with ${small.vcpus} processors costs ${small.text} a month in Helsinki, ${at('CPX22', 'germany').text} in Nuremberg and ${at('CPX22', 'singapore').text} in Singapore. In the USA the size with 4 GB is ${smallUs.name} for ${smallUs.text}. ${listNames(cheap.map((s) => `${s.name} (${usd(s.prices[0].usd)})`))} cost less, but Hetzner marked them as not available on ${l.last_verified}. These prices include an IPv4 address and leave out VAT.`,
    },
    {
      q: 'Is Hetzner more expensive in the USA?',
      a: `Yes. 8 GB of memory with 4 shared processors cost ${sharedUs.text} a month in Ashburn or Hillsboro (${sharedUs.name}) and ${shared.text} in Helsinki (${shared.name}). The American server includes ${sharedUs.tb} TB of traffic instead of ${shared.tb} TB. If 2 processors are enough, look at ${ownUs.name}: it has 8 GB and processors of its own for ${ownUs.text} in the USA and ${own.text} in Helsinki.`,
    },
    {
      q: 'Do I pay for a Hetzner server that is switched off?',
      a: `Yes. Hetzner bills by the hour from the moment you create a server until you delete it, running or not, but never more than the monthly price. A started hour counts in full. An IPv4 address costs ${usd(l.ipv4_usd)} a month, also when no server uses it. For a longer break Hetzner suggests taking a snapshot, deleting the server and creating it again from the snapshot.`,
    },
    {
      q: 'Can the price of my Hetzner server change?',
      a: 'If yours is still billed at an older price, some actions move it to the current one: making it bigger or smaller, restoring a deleted server, or moving it to a project in another currency. Rebuilding it, or moving it to a project in the same currency, does not.',
    },
  ];
}
