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
type Lists = Pick<Dataset, 'server_lists'>;

function priced(l: ServerList, server: ListedServer, region: string): Priced {
  const price = priceIn(server, region)!;
  return { ...server, usd: price.usd, text: usd(price.usd), traffic: traffic(l, price.included_traffic) };
}

/** The cheapest server on sale in a region with at least this much memory. */
export function cheapest(l: ServerList, region: string, gb: number, only: (s: ListedServer) => boolean = () => true): Priced | undefined {
  const sold = l.servers.filter((s) => s.available && s.memory_gb >= gb && priceIn(s, region) && only(s)).map((s) => priced(l, s, region));
  return sold.sort((a, b) => a.usd - b.usd)[0];
}

/** For a text that makes no sense without this server. */
function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`No server on sale for the text about ${what}: rewrite it in web/src/lib/serverLists.ts`);
  return value;
}

/** The price of that server, as text. */
export const cheapestPrice = (l: ServerList, region: string, gb: number) => must(cheapest(l, region, gb), `${l.name} in ${region} with ${gb} GB`).text;

type Faq = { q: string; a: string };
export interface ServerTexts {
  /** The short answer at the top of the page. */
  answer: string;
  /** Questions that only the list of servers can answer. */
  faqs: Faq[];
  /** What the prices in the list leave out. */
  notes: Faq[];
}

export const placeOf = (r: ServerList['regions'][number]) => (r.cities.includes(' and ') ? `the ${r.name}` : r.cities);

const COMPARED_SIZES = [1, 2, 4, 8, 16, 32];

/** The cheapest server by memory in each location of Hetzner, next to the cheapest Droplet. */
export function hetznerNextToDroplets(ds: Lists) {
  const [hetzner, droplets] = [serverListOf(ds, 'hetzner')!, serverListOf(ds, 'digitalocean')!];
  const rows = COMPARED_SIZES.map((gb) => {
    const droplet = must(cheapest(droplets, 'all', gb), `Droplets with ${gb} GB`);
    const places = hetzner.regions.map((r) => {
      const server = cheapest(hetzner, r.id, gb);
      return { region: r.id, server, cheaper: server !== undefined && server.usd < droplet.usd };
    });
    return { gb, droplet, places };
  });
  return { regions: hetzner.regions, rows };
}

function hetznerOrDroplets(ds: Lists): Faq {
  const { regions, rows } = hetznerNextToDroplets(ds);
  const wins = regions.map((r) => {
    const sizes = rows.filter((row) => row.places.find((p) => p.region === r.id)!.cheaper).map((row) => `${row.gb}`);
    return `in ${placeOf(r)} with ${sizes.length === 0 ? 'none of them' : sizes.length === rows.length ? 'all of them' : `${listNames(sizes)} GB`}`;
  });
  const four = rows.find((row) => row.gb === 4)!;
  const prices = regions.flatMap((r) => {
    const server = four.places.find((p) => p.region === r.id)!.server;
    return server ? [`${server.text} with ${server.traffic} of traffic in ${placeOf(r)}`] : [];
  });
  return {
    q: 'Is Hetzner cheaper than DigitalOcean?',
    a: `That depends on the location. We took the cheapest server on sale with ${listNames(rows.map((row) => `${row.gb}`))} GB of memory. Hetzner costs less ${listNames(wins)}. With 4 GB it asks ${listNames(prices)}. The Droplet costs ${four.droplet.text} with ${four.droplet.traffic}.`,
  };
}

function hetznerTexts(ds: Lists, l: ServerList): ServerTexts {
  const inHelsinki = (gb: number) => must(cheapest(l, 'finland', gb), `Hetzner in Helsinki with ${gb} GB`);
  const [start, ...sizes] = [1, 4, 8, 16].map(inHelsinki);
  // Sold out, and cheaper than what is left with the same memory.
  const missed = l.servers.filter((s) => !s.available && priceIn(s, 'finland') && priceIn(s, 'finland')!.usd < inHelsinki(s.memory_gb).usd);
  const groups = listNames([...new Set(missed.map((s) => s.name.replace(/\d+$/, '')))]);
  const dearerElsewhere = l.regions.filter((r) => r.id !== 'finland').every((r) => [start, ...sizes].every((s) => (cheapest(l, r.id, s.memory_gb)?.usd ?? Infinity) > s.usd));
  const four = l.regions.flatMap((r) => {
    const server = cheapest(l, r.id, 4);
    return server ? [`${server.text} in ${placeOf(r)} (${server.name})`] : [];
  });
  const missedFour = missed.filter((s) => s.memory_gb === 4).map((s) => `${s.name} (${usd(priceIn(s, 'finland')!.usd)})`);
  const eight = (region: string, dedicated: boolean) => must(cheapest(l, region, 8, (s) => s.dedicated === dedicated), `8 GB at Hetzner in ${region}`);
  const [shared, sharedUs, own, ownDe, ownUs] = [eight('finland', false), eight('usa', false), eight('finland', true), eight('germany', true), eight('usa', true)];
  const extra = l.regions.map((r) => r.extra_traffic_usd);
  const dear = l.regions.filter((r) => r.extra_traffic_usd > Math.min(...extra));
  return {
    answer: `The cheapest Hetzner Cloud server you can order is ${start.name} with ${start.memory_gb} GB of memory for ${start.text} a month in Helsinki. ${listNames(sizes.map((s, i) => `${s.memory_gb} GB${i === 0 ? ' cost' : ''} ${s.text} (${s.name})`))}. ${missed.length > 0 ? `With the same memory, the ${groups} servers cost less, but Hetzner marked them as not available. ` : ''}${dearerElsewhere ? 'Other locations cost more. ' : ''}Prices include an IPv4 address and leave out VAT. Checked on ${l.last_verified}.`,
    faqs: [
      {
        q: 'What does a Hetzner server with 4 GB of memory cost?',
        a: `The cheapest one you can order costs ${listNames(four)} a month. ${missedFour.length > 0 ? `${listNames(missedFour)} cost${missedFour.length === 1 ? 's' : ''} less, but Hetzner marked ${missedFour.length === 1 ? 'it' : 'them'} as not available on ${l.last_verified}. ` : ''}These prices include an IPv4 address and leave out VAT.`,
      },
      {
        q: 'What do Hetzner servers cost in the USA?',
        a: `With 8 GB of memory and shared processors, ${sharedUs.text} a month in Ashburn or Hillsboro (${sharedUs.name}, ${cores(sharedUs)}), against ${shared.text} in Helsinki (${shared.name}, ${cores(shared)}). The American server includes ${sharedUs.traffic} of traffic, the one in Helsinki ${shared.traffic}. With processors of its own, 8 GB cost ${ownUs.text} in the USA, ${ownDe.text} in Nuremberg and ${own.text} in Helsinki (${ownUs.name}, ${cores(ownUs)}).`,
      },
      hetznerOrDroplets(ds),
      {
        q: 'Do I pay for a Hetzner server that is switched off?',
        a: `Yes. Hetzner bills by the hour from the moment you create a server until you delete it, running or not, but never more than the monthly price. A started hour counts in full. An IPv4 address costs ${usd(l.ipv4_usd)} a month, also when no server uses it. For a longer break Hetzner suggests taking a snapshot, deleting the server and creating it again from the snapshot. You pay for the snapshot by the GB.`,
      },
      {
        q: 'Can the price of my Hetzner server change?',
        a: 'Yes. On April 1, 2026 Hetzner raised the prices of existing products too. The increase of June 15, 2026 left rented servers alone, and the 15% cut for CPX and CCX servers in Helsinki of November 10, 2026 was only for new orders and rescales. So an older server can cost more or less than this list says. It moves to the current price when you make it bigger or smaller, restore it after deleting it, or move it to a project in another currency. Rebuilding it, or moving it to a project in the same currency, changes nothing.',
      },
    ],
    notes: [
      { q: 'Where.', a: `${l.regions.filter((r) => r.cities !== r.name).map((r) => `${r.name}: ${r.cities}.`).join(' ')} ${l.note}` },
      { q: 'Without IPv4', a: `every server costs ${usd(l.ipv4_usd)} less. IPv6 is free.` },
      ...backupNotes(l),
      { q: 'More traffic', a: `costs ${usd(Math.min(...extra))} per ${l.traffic_unit}${dear.map((r) => `, and ${usd(r.extra_traffic_usd)} in ${placeOf(r)}`).join('')}. Only outgoing traffic counts, and nothing stops it at the limit.` },
    ],
  };
}

const backupNotes = (l: ServerList) => l.backups.map((b) => ({ q: b.name, a: `add ${b.pct}% to the price of the server.` }));

function dropletTexts(ds: Lists, l: ServerList): ServerTexts {
  const size = (gb: number, only?: (s: ListedServer) => boolean) => must(cheapest(l, 'all', gb, only), `Droplets with ${gb} GB`);
  const shared = (cpu: string) => (s: ListedServer) => !s.dedicated && s.cpu === cpu;
  const h = must(l.hourly ?? undefined, 'v5 Droplets');
  const small = size(0);
  const [regular, amd, intel, own] = [size(4, shared('Regular')), size(4, shared('Premium AMD')), size(4, shared('Premium Intel')), size(4, (s) => s.dedicated)];
  const [best8, regular8] = [size(8), size(8, shared('Regular'))];
  const month = 730 * (2 * h.shared_vcpu_usd + 4 * h.memory_gb_usd + regular.disk_gb * h.disk_gb_usd);
  return {
    answer: `Droplets start at ${small.text} a month with ${ram(small.memory_gb)} of memory. ${listNames([1, 2, 4, 8, 16].map((gb, i) => `${gb} GB ${i === 0 ? 'costs ' : ''}${size(gb).text}`))}. Processors of your own start at ${size(0, (s) => s.dedicated).text}. Every price includes an IPv4 address and leaves out tax. Checked on ${l.last_verified}.`,
    faqs: [
      {
        q: 'What does a Droplet with 4 GB of memory cost?',
        a: `With shared processors ${regular.text} a month (regular), ${amd.text} (Premium AMD) or ${intel.text} (Premium Intel). With ${own.vcpus} processors of its own, ${own.text} (${own.line}). The regular one includes ${regular.traffic} of outgoing traffic.`,
      },
      {
        q: 'Which Droplet with 8 GB is the cheapest?',
        a: `The one with ${cores(best8)} in the group \u201c${best8.line}\u201d, for ${best8.text} a month.${best8.name === regular8.name ? '' : ` The regular Droplet with 8 GB costs ${regular8.text} and has ${cores(regular8)}. DigitalOcean's page opens with the regular list; the other processors are behind a button.`}`,
      },
      hetznerOrDroplets(ds),
      {
        q: 'Do I pay for a Droplet that is powered off?',
        a: 'Yes. DigitalOcean keeps the processor and memory reserved, so billing ends only when you destroy the Droplet. The Droplets in our table are billed by the second and stop at 672 hours, which is the monthly price: a month with 730 hours costs no more than one with 672.',
      },
      {
        q: 'What are v5 Droplets, and what do they cost?',
        a: `You choose processors, memory and disk one by one and pay for each by the hour: $${h.shared_vcpu_usd} for a shared processor, $${h.dedicated_vcpu_usd} for a dedicated one, $${h.memory_gb_usd} for a GB of memory and $${h.disk_gb_usd} for a GB of disk. 2 shared processors with 4 GB and a disk of ${regular.disk_gb} GB come to about ${usd(month)} in 730 hours. The regular Droplet of that size costs ${regular.text}, the one with Premium AMD ${amd.text}. v5 has newer AMD processors and no monthly cap. DigitalOcean lists it in six data centers, all in the USA: New York (NYC2), San Francisco (SFO3), Atlanta, Richmond, Kansas City and Memphis.`,
      },
    ],
    notes: [
      { q: 'Not every size everywhere.', a: `DigitalOcean's list has one price for all locations. But Richmond and Kansas City sell only Premium Intel, Atlanta only Premium processors, SFO2 no Premium AMD, and Memphis only v5. ${l.note}` },
      ...backupNotes(l),
      { q: 'More traffic', a: `costs ${usd(l.regions[0].extra_traffic_usd)} per ${l.traffic_unit}. The included traffic of all Droplets of a team is added up, incoming traffic is free, and what you do not use does not move to the next month.` },
    ],
  };
}

/** Everything a page says about the list of its vendor. */
export function serverTexts(ds: Lists, l: ServerList): ServerTexts {
  if (l.service_id === 'hetzner') return hetznerTexts(ds, l);
  if (l.service_id === 'digitalocean') return dropletTexts(ds, l);
  throw new Error(`Write the texts about ${l.name}`);
}
