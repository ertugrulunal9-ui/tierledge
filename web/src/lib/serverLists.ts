import { listNames, usd } from './display';
import type { Dataset, ListedServer, ServerList } from './types';

export const serverListOf = (ds: Pick<Dataset, 'server_lists'>, serviceId: string): ServerList | undefined => ds.server_lists.find((l) => l.service_id === serviceId);

export const priceIn = (s: ListedServer, region: string) => s.prices.find((p) => p.region === region);

export const ram = (gb: number) => (gb < 1 ? `${gb * 1024} MB` : `${gb} GB`);

export const cores = (s: ListedServer) => `${s.vcpus} ${s.vcpus === 1 ? 'vCPU' : 'vCPUs'}`;

/** "2 vCPUs (AMD), 4 GB RAM, 80 GB disk" */
export const specs = (s: ListedServer) => `${cores(s)} (${s.cpu}), ${ram(s.memory_gb)} RAM, ${s.disk_gb.toLocaleString('en-US')} GB disk`;

/** "20 TB" or "4,000 GiB" */
export const traffic = (l: ServerList, amount: number) => `${amount.toLocaleString('en-US')} ${l.traffic_unit}`;

/** The servers in the vendor's own groups, each with the regions that sell it. What is sold out comes last. */
export function serverGroups(l: ServerList) {
  return [...new Set(l.servers.map((s) => s.line))].map((line) => {
    const servers = l.servers.filter((s) => s.line === line);
    // Hetzner's names start with the group: CX23, CPX32.
    const names = servers.every((s) => /^[A-Z]+\d+$/.test(s.name)) ? `${listNames([...new Set(servers.map((s) => s.name.replace(/\d+$/, '')))])}: ` : '';
    return {
      title: `${names}${line}`,
      servers,
      regions: l.regions.filter((r) => servers.some((s) => priceIn(s, r.id))),
      dedicated: servers.every((s) => s.dedicated),
      soldOut: servers.every((s) => !s.available),
    };
  }).sort((a, b) => Number(a.soldOut) - Number(b.soldOut));
}

type Priced = ListedServer & { usd: number; text: string; traffic: string };

/** Looks up one server, so that a text about it stops the build when the list changes. */
function find(l: ServerList, name: string, region: string): Priced {
  const server = l.servers.find((s) => s.name === name);
  const price = server && priceIn(server, region);
  if (!server || !price) throw new Error(`The text about ${l.name} names ${name}, which is not in the list`);
  return { ...server, usd: price.usd, text: usd(price.usd), traffic: traffic(l, price.included_traffic) };
}

/** The cheapest server on sale in a region with this much memory, with the traffic that comes with it. */
function cheapest(l: ServerList, region: string, gb: number, dedicated = false): Priced {
  const sold = l.servers.filter((s) => s.available && s.memory_gb >= gb && (!dedicated || s.dedicated) && priceIn(s, region));
  return find(l, sold.sort((a, b) => priceIn(a, region)!.usd - priceIn(b, region)!.usd)[0].name, region);
}

type Faq = { q: string; a: string };
export interface ServerTexts {
  /** The short answer at the top of the page. */
  answer: string;
  /** Questions that only the list of servers can answer. */
  faqs: Faq[];
  /** What the prices in the list leave out. */
  notes: Faq[];
}

const SIZES = [1, 2, 4, 8, 16, 32];

/** From how much memory up Hetzner costs less than DigitalOcean, in Europe and in the USA. */
export function hetznerWinsFrom(ds: Pick<Dataset, 'server_lists'>) {
  const [hetzner, droplets] = [serverListOf(ds, 'hetzner')!, serverListOf(ds, 'digitalocean')!];
  const from = (region: string) => {
    const wins = SIZES.map((gb) => cheapest(hetzner, region, gb).usd < cheapest(droplets, 'all', gb).usd);
    const first = wins.indexOf(true);
    if (first < 1 || wins.slice(first).includes(false)) throw new Error('The texts say from which size up Hetzner is cheaper than DigitalOcean');
    return { from: SIZES[first], dearerUpTo: SIZES[first - 1] };
  };
  return { europe: from('finland'), usa: from('usa') };
}

function hetznerOrDroplets(ds: Pick<Dataset, 'server_lists'>): Faq {
  const [hetzner, droplets] = [serverListOf(ds, 'hetzner')!, serverListOf(ds, 'digitalocean')!];
  const { europe, usa } = hetznerWinsFrom(ds);
  const rows = [4, 8, 16].map((gb) => ({ gb, eu: cheapest(hetzner, 'finland', gb), us: cheapest(hetzner, 'usa', gb), drop: cheapest(droplets, 'all', gb) }));
  if (rows.some((r) => [r.eu, r.us, r.drop].some((s) => s.memory_gb !== r.gb))) throw new Error('The text about Hetzner and DigitalOcean compares servers with the same memory');
  return {
    q: 'Is Hetzner cheaper than DigitalOcean?',
    a: `In Europe yes, from ${europe.from} GB of memory up. In the USA only from ${usa.from} GB up. ${listNames(rows.map((r) => `${r.gb} GB`))} cost at least ${listNames(rows.map((r) => r.eu.text))} a month in Helsinki and ${listNames(rows.map((r) => r.us.text))} in Ashburn or Hillsboro. At DigitalOcean they start at ${listNames(rows.map((r) => r.drop.text))}. The server with 4 GB includes ${rows[0].eu.traffic} of traffic in Helsinki and ${rows[0].us.traffic} in the USA, the Droplet ${rows[0].drop.traffic}.`,
  };
}

function hetznerTexts(ds: Pick<Dataset, 'server_lists'>, l: ServerList): ServerTexts {
  const at = (name: string, region = 'finland') => find(l, name, region);
  const [start, ...sizes] = [1, 4, 8, 16].map((gb) => cheapest(l, 'finland', gb));
  const [small, smallUs] = [at('CPX22'), at('CPX21', 'usa')];
  const cheap = l.servers.filter((s) => s.memory_gb === 4 && !s.available);
  const [shared, sharedUs, own, ownUs] = [at('CPX32'), at('CPX31', 'usa'), at('CCX13'), at('CCX13', 'usa')];
  const out = serverGroups(l).filter((g) => g.soldOut);
  if ([small, smallUs].some((s) => s.memory_gb !== 4 || !s.available) || cheap.length !== 2 || out.length !== 1) throw new Error('The text about Hetzner names its servers with 4 GB');
  if ([shared, sharedUs, own, ownUs].some((s) => s.memory_gb !== 8) || shared.vcpus !== 4 || sharedUs.vcpus !== 4 || ownUs.usd >= sharedUs.usd || own.usd <= shared.usd) throw new Error('The text about Hetzner compares its servers with 8 GB');
  const own8 = l.servers.filter((s) => s.dedicated).map((s) => priceIn(s, 'usa')!.usd / priceIn(s, 'germany')!.usd);
  if (own8.some((r) => r < 1 || r > 1.02)) throw new Error('The text about Hetzner says that its dedicated servers cost almost the same in the USA and in Germany');
  const dear = l.regions.filter((r) => r.extra_traffic_usd > l.regions[0].extra_traffic_usd);
  if (dear.length !== 1) throw new Error('The text about Hetzner names one region where more traffic costs more');
  return {
    answer: `The cheapest Hetzner Cloud server you can order is ${start.name} with ${start.memory_gb} GB of memory for ${start.text} a month in Helsinki. ${listNames(sizes.map((s, i) => `${s.memory_gb} GB${i === 0 ? ' cost' : ''} ${s.text} (${s.name})`))}. With the same memory, the ${out[0].title.split(':')[0]} servers cost less, but Hetzner marked them as not available. Prices include an IPv4 address and leave out VAT. Checked on ${l.last_verified}.`,
    faqs: [
      {
        q: 'What does a Hetzner server with 4 GB of memory cost?',
        a: `${small.name} with ${small.vcpus} processors costs ${small.text} a month in Helsinki, ${at('CPX22', 'germany').text} in Nuremberg and ${at('CPX22', 'singapore').text} in Singapore. In the USA the size with 4 GB is ${smallUs.name} for ${smallUs.text}. ${listNames(cheap.map((s) => `${s.name} (${usd(s.prices[0].usd)})`))} cost less, but Hetzner marked them as not available on ${l.last_verified}. These prices include an IPv4 address and leave out VAT.`,
      },
      {
        q: 'Is Hetzner more expensive in the USA?',
        a: `Compared with Helsinki, yes. 8 GB of memory with 4 shared processors cost ${sharedUs.text} a month in Ashburn or Hillsboro (${sharedUs.name}) and ${shared.text} in Helsinki (${shared.name}). The American server includes ${sharedUs.traffic} of traffic instead of ${shared.traffic}. If 2 processors are enough, look at ${ownUs.name}: it has 8 GB and processors of its own for ${ownUs.text} in the USA and ${own.text} in Helsinki. In Nuremberg the servers with their own processors cost almost as much as in the USA.`,
      },
      hetznerOrDroplets(ds),
      {
        q: 'Do I pay for a Hetzner server that is switched off?',
        a: `Yes. Hetzner bills by the hour from the moment you create a server until you delete it, running or not, but never more than the monthly price. A started hour counts in full. An IPv4 address costs ${usd(l.ipv4_usd)} a month, also when no server uses it. For a longer break Hetzner suggests taking a snapshot, deleting the server and creating it again from the snapshot. You pay for the snapshot by the GB.`,
      },
      {
        q: 'Can the price of my Hetzner server change?',
        a: 'Yes. On April 1, 2026 Hetzner raised the prices of existing products too. The increase of June 15, 2026 left rented servers alone, and the 15% cut in Helsinki of November 10, 2026 was only for new orders and rescales. So an older server can cost more or less than this list says. It moves to the current price when you make it bigger or smaller, restore it after deleting it, or move it to a project in another currency. Rebuilding it, or moving it to a project in the same currency, changes nothing.',
      },
    ],
    notes: [
      { q: 'Where.', a: `${l.regions.filter((r) => r.cities !== r.name).map((r) => `${r.name}: ${r.cities}.`).join(' ')} ${l.note}` },
      { q: 'Without IPv4', a: `every server costs ${usd(l.ipv4_usd)} less. IPv6 is free.` },
      { q: 'Backups', a: `add ${l.backup_pct}% to the price of the server.` },
      { q: 'More traffic', a: `costs ${usd(l.regions[0].extra_traffic_usd)} per TB, and ${usd(dear[0].extra_traffic_usd)} in ${dear[0].name}. Only outgoing traffic counts, and nothing stops it at the limit.` },
    ],
  };
}

function dropletTexts(ds: Pick<Dataset, 'server_lists'>, l: ServerList): ServerTexts {
  const at = (name: string) => find(l, name, 'all');
  const h = l.hourly;
  const [regular, amd, intel, own] = [at('s-2vcpu-4gb'), at('s-2vcpu-4gb-amd'), at('s-2vcpu-4gb-intel'), cheapest(l, 'all', 4, true)];
  const [bigAmd, big] = [at('s-2vcpu-8gb-amd'), at('s-4vcpu-8gb')];
  if (!h || amd.usd !== intel.usd || own.memory_gb !== 4 || own.vcpus !== 2) throw new Error('The text about Droplets names the sizes with 4 GB');
  if (bigAmd.name !== cheapest(l, 'all', 8).name || big.vcpus !== 4) throw new Error('The text about Droplets names the cheapest one with 8 GB');
  const hour = (vcpu: number, cpus: number, gb: number, disk: number) => cpus * vcpu + gb * h.memory_gb_usd + disk * h.disk_gb_usd;
  const month = hour(h.shared_vcpu_usd, 2, 4, regular.disk_gb) * 730;
  if (month <= amd.usd) throw new Error('The text about Droplets says that v5 costs more');
  const small = l.servers.reduce((a, b) => (b.prices[0].usd < a.prices[0].usd ? b : a));
  return {
    answer: `Droplets start at ${usd(small.prices[0].usd)} a month with ${ram(small.memory_gb)} of memory. 1 GB costs ${cheapest(l, 'all', 1).text}, 2 GB ${cheapest(l, 'all', 2).text}, 4 GB ${regular.text}, 8 GB ${bigAmd.text} and 16 GB ${cheapest(l, 'all', 16).text}, with shared processors. Dedicated processors start at ${cheapest(l, 'all', 0, true).text}. Every price includes an IPv4 address and leaves out tax. Checked on ${l.last_verified}.`,
    faqs: [
      {
        q: 'What does a Droplet with 4 GB of memory cost?',
        a: `${regular.text} a month with 2 shared regular processors and ${amd.text} with Premium AMD or Intel ones. A CPU-Optimized Droplet, with 2 processors of its own, costs ${own.text}. All of them include ${regular.traffic} of outgoing traffic.`,
      },
      {
        q: 'Which Droplet with 8 GB is the cheapest?',
        a: `The Basic one with 2 shared Premium AMD processors, for ${bigAmd.text} a month. The regular Droplet with 8 GB costs ${big.text}, but has 4 processors. DigitalOcean's page opens with the regular list, so the cheaper one is easy to miss.`,
      },
      hetznerOrDroplets(ds),
      {
        q: 'Do I pay for a Droplet that is powered off?',
        a: 'Yes. DigitalOcean keeps the processor and memory reserved, so billing ends only when you destroy the Droplet. The Droplets in our table are billed by the second and stop at 672 hours, which is the monthly price: a month with 730 hours costs no more than one with 672.',
      },
      {
        q: 'What are v5 Droplets, and do they cost more?',
        a: `You choose processors, memory and disk one by one and pay for each by the hour: $${h.shared_vcpu_usd} for a shared processor, $${h.dedicated_vcpu_usd} for a dedicated one, $${h.memory_gb_usd} for a GB of memory and $${h.disk_gb_usd} for a GB of disk. 2 shared processors with 4 GB and an ${regular.disk_gb} GB disk come to about ${usd(month)} in 730 hours, against ${regular.text} for the regular Droplet and ${amd.text} for a Premium one. There is no monthly cap. In return you get newer AMD processors, and not every location has them.`,
      },
    ],
    notes: [
      { q: 'One price.', a: `DigitalOcean's list has no prices by location. ${l.note}` },
      { q: 'Backups', a: `add ${l.backup_pct}% to the price for weekly ones and 30% for daily ones.` },
      { q: 'More traffic', a: `costs ${usd(l.regions[0].extra_traffic_usd)} per GiB. The included traffic of all Droplets of a team is added up, incoming traffic is free, and what you do not use does not move to the next month.` },
    ],
  };
}

/** Everything a page says about the list of its vendor. */
export function serverTexts(ds: Pick<Dataset, 'server_lists'>, l: ServerList): ServerTexts {
  if (l.service_id === 'hetzner') return hetznerTexts(ds, l);
  if (l.service_id === 'digitalocean') return dropletTexts(ds, l);
  throw new Error(`Write the texts about ${l.name}`);
}
