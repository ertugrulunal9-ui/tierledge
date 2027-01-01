import { listNames, usd } from './display';
import { estimateServer } from './toolPricing';
import type { Dataset, ListedServer, ServerArea, ServerList } from './types';

/** Lists of vendors that have no page about their service. Each gets one under /vps-pricing/. */
export const ownLists = (ds: Lists): ServerList[] => ds.server_lists.filter((l) => l.service_id === null);

export const serverListOf = (ds: Pick<Dataset, 'server_lists'>, serviceId: string): ServerList | undefined => ds.server_lists.find((l) => l.service_id === serviceId);

export const priceIn = (s: ListedServer, region: string) => s.prices.find((p) => p.region === region);

export const ram = (gb: number) => (gb < 1 ? `${gb * 1024} MB` : `${gb} GB`);

export const cores = (s: Pick<ListedServer, 'vcpus'>) => `${s.vcpus} ${s.vcpus === 1 ? 'vCPU' : 'vCPUs'}`;

/** "2 vCPUs (AMD), 4 GB RAM, 80 GB disk" */
export const specs = (s: ListedServer) => `${cores(s)}${s.cpu ? ` (${s.cpu})` : ''}, ${ram(s.memory_gb)} RAM, ${s.disk_gb.toLocaleString('en-US')} GB disk`;

/** "20 TB" or "4,000 GiB" */
export const traffic = (l: Pick<ServerList, 'traffic_unit'>, amount: number | null) => (amount === null ? 'No limit' : `${amount.toLocaleString('en-US')} ${l.traffic_unit}`);

/** What the region asks for more traffic. Only for a vendor that sells it. */
const extraTraffic = (r: ServerList['regions'][number]): number => must(r.extra_traffic_usd ?? undefined, `more traffic in ${r.name}`);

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
  const sold = l.servers.filter((s) => s.available && s.memory_gb >= gb && priceIn(s, region) && !priceIn(s, region)!.sold_out && only(s)).map((s) => priced(l, s, region));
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
  const extra = l.regions.map(extraTraffic);
  const dear = l.regions.filter((r) => extraTraffic(r) > Math.min(...extra));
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
      { q: 'More traffic', a: `costs ${usd(Math.min(...extra))} per ${l.traffic_unit}${dear.map((r) => `, and ${usd(extraTraffic(r))} in ${placeOf(r)}`).join('')}. Only outgoing traffic counts, and nothing stops it at the limit.` },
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
      { q: 'More traffic', a: `costs ${usd(extraTraffic(l.regions[0]))} per ${l.traffic_unit}. The included traffic of all Droplets of a team is added up, incoming traffic is free, and what you do not use does not move to the next month.` },
    ],
  };
}

/** How much more a region asks for every size, in percent. */
function surcharge(l: ServerList, region: string): number {
  const pct = l.servers.flatMap((s) => (priceIn(s, region) && priceIn(s, 'most') ? [Math.round((priceIn(s, region)!.usd / priceIn(s, 'most')!.usd - 1) * 100)] : []));
  if (new Set(pct).size !== 1) throw new Error(`${l.name}: the sizes in ${region} no longer cost the same share more. Rewrite the note in web/src/lib/serverLists.ts`);
  return pct[0];
}

/** What a server with 4 GB and one with 8 GB cost at every vendor, for the page of one of them. */
function nextToOthers(ds: Lists, l: ServerList, area: ServerArea, where: string): Faq {
  const at = (gb: number) => ds.server_lists.map((x) => ({ vendor: x.vendor, est: estimateServer(x, { area, memory_gb: gb, vcpus: 1, disk_gb: 0, dedicated: false, out_gb: 0, in_gb: 0 }) }))
    .filter((x) => x.est && !x.est.sold_out).sort((a, b) => a.est!.monthly_usd - b.est!.monthly_usd);
  const mine = [4, 8].map((gb) => estimateServer(l, { area, memory_gb: gb, vcpus: 1, disk_gb: 0, dedicated: false, out_gb: 0, in_gb: 0 }));
  const gone = mine.every((e) => e?.sold_out) ? ` ${l.vendor} asks ${usd(mine[0]!.monthly_usd)} and ${usd(mine[1]!.monthly_usd)}, but neither was on sale ${where} when we checked.` : '';
  const line = (gb: number) => listNames(at(gb).map((x) => `${usd(x.est!.monthly_usd)} at ${x.vendor}`));
  return { q: `How does ${l.vendor} compare with other vendors?`, a: `The cheapest server on sale ${where} with 4 GB of memory costs ${line(4)}. With 8 GB it costs ${line(8)}.${gone} All of these prices are for a full month with an IPv4 address and before tax.` };
}

function vultrTexts(ds: Lists, l: ServerList): ServerTexts {
  /** The cheapest size, also of the VX1 servers, which fewer cities have. */
  const size = (gb: number, only?: (s: ListedServer) => boolean) => must(['most', 'vx1'].flatMap((region) => cheapest(l, region, gb, only) ?? []).sort((a, b) => a.usd - b.usd)[0], `Vultr with ${gb} GB`);
  const line = (name: string) => size(4, (s) => s.line === name);
  const tiny = must(cheapest(l, 'new-jersey', 0), 'Vultr in New Jersey');
  const shared = size(8, (s) => !s.dedicated);
  const [regular, fast, amd, own, own4] = [line('Regular Performance'), line('High Frequency'), line('High Performance, AMD'), size(8, (s) => s.dedicated), size(4, (s) => s.dedicated)];
  const more = extraTraffic(l.regions[0]);
  return {
    answer: `Vultr servers start at ${size(1).text} a month with 1 GB of memory, and at ${tiny.text} with ${ram(tiny.memory_gb)} in New Jersey only. ${listNames([2, 4, 8, 16, 32].map((gb, i) => `${gb} GB ${i === 0 ? 'cost ' : ''}${size(gb).text}${size(gb).line === 'VX1' ? ' (VX1)' : ''}`))}. Processors of your own start at ${size(0, (s) => s.dedicated).text}. Prices include an IPv4 address and leave out tax. Checked on ${l.last_verified}.`,
    faqs: [
      { q: 'What does a Vultr server with 4 GB of memory cost?', a: `${regular.text} a month with ${cores(regular)} in Regular Performance, ${fast.text} in High Frequency and ${amd.text} in High Performance. With ${cores(own4)} of its own, ${own4.text}. With 8 GB you pay ${shared.text} for ${cores(shared)} that you share, and ${own.text} for ${own.vcpus} of your own.` },
      { q: 'Do I pay for a Vultr server that is stopped?', a: 'Yes, the full price until you destroy it. Vultr bills by the hour, but at most 672 hours a month. So a server that runs for four weeks costs the same as one that runs all month. Of the servers in our list, only the VX1 ones have no such limit: 31 days cost more than 28.' },
      { q: 'How much traffic is included at Vultr?', a: `The regular server with 4 GB includes ${regular.traffic}. Every account also gets ${traffic(l, l.free_traffic)} a month, shared by all its servers. After that a GB costs ${usd(more)}. Only outgoing traffic counts.` },
      nextToOthers(ds, l, 'usa', 'in the USA'),
    ],
    notes: [
      { q: 'S\u00e3o Paulo', a: `costs ${surcharge(l, 'sao-paulo')}% more for every size it has, and it has no VX1. The other cities have the prices of this table.` },
      { q: 'More.', a: l.note },
      ...backupNotes(l),
    ],
  };
}

function linodeTexts(ds: Lists, l: ServerList): ServerTexts {
  const size = (gb: number, only?: (s: ListedServer) => boolean) => must(cheapest(l, 'most', gb, only), `Linode with ${gb} GB`);
  const own = (gb: number) => size(gb, (s) => s.dedicated);
  const plain = (gb: number) => size(gb, (s) => s.line.startsWith('Dedicated CPU'));
  const high = size(0, (s) => s.line === 'High Memory');
  const shared16 = size(16, (s) => !s.dedicated);
  const bargain = high.memory_gb >= 16 && high.usd < shared16.usd;
  const [most, jakarta, sao] = l.regions.map(extraTraffic);
  return {
    answer: `Linode servers from Akamai start at ${size(1).text} a month with 1 GB of memory. ${listNames([2, 4, 8].map((gb, i) => `${gb} GB ${i === 0 ? 'cost ' : ''}${size(gb).text}`))}. ${bargain ? `For more, the High Memory servers are the cheapest: ${ram(high.memory_gb)} for ${high.text}.` : `16 GB cost ${size(16).text}.`} Processors of your own start at ${own(0).text} with 4 GB. Prices include an IPv4 address and leave out tax. Checked on ${l.last_verified}.`,
    faqs: [
      { q: 'What does a Linode with 4 GB of memory cost?', a: `${size(4).text} a month with ${cores(size(4))} that you share, or ${own(4).text} with ${cores(own(4))} of its own. With 8 GB, ${size(8, (s) => !s.dedicated).text} or ${plain(8).text}.${bargain ? ` One size stands out: the High Memory server with ${ram(high.memory_gb)} and ${cores(high)} of its own costs ${high.text}, less than a shared server with 16 GB (${shared16.text}). Its disk has only ${high.disk_gb} GB.` : ''}` },
      { q: 'Do I pay for a Linode that is powered off?', a: 'Yes, until you delete it. Akamai bills by the hour and never more than the monthly price. The exceptions are the G8 servers with processors of their own, the GPU servers and additional IPv4 addresses: since July 1, 2026 they have no monthly cap, so you pay for every hour of the month.' },
      { q: 'How much traffic does a Linode include?', a: `The server with 4 GB includes ${size(4).traffic}. The traffic of all your servers is added up, but Jakarta and S\u00e3o Paulo each count on their own. Incoming traffic is free. After that a ${l.traffic_unit} costs $${most}, in Jakarta $${jakarta} and in S\u00e3o Paulo $${sao}.` },
      nextToOthers(ds, l, 'usa', 'in the USA'),
    ],
    notes: [
      { q: 'Dearer places.', a: `Every size costs ${surcharge(l, 'jakarta')}% more in Jakarta and ${surcharge(l, 'sao-paulo')}% more in S\u00e3o Paulo.` },
      { q: 'More.', a: l.note },
      { q: 'Backups', a: 'have a fixed price per size: $2 a month for 1 GB of memory, $2.50 for 2 GB, $5 for 4 GB, $10 for 8 GB and $20 for 16 GB. High Memory servers pay less for their size: $5 with 24 GB and $10 with 48 GB. In Jakarta and S\u00e3o Paulo backups cost more, like the servers.' },
    ],
  };
}

function lightsailTexts(ds: Lists, l: ServerList): ServerTexts {
  const size = (gb: number, only?: (s: ListedServer) => boolean) => must(cheapest(l, 'most', gb, only), `Lightsail with ${gb} GB`);
  const memory = size(16, (s) => s.line === 'Memory-optimized');
  const own = size(0, (s) => s.dedicated);
  const [most, singapore] = l.regions.map(extraTraffic);
  const small = size(0);
  return {
    answer: `Amazon Lightsail starts at ${small.text} a month with ${ram(small.memory_gb)} of memory on Linux. ${listNames([1, 2, 4, 8].map((gb, i) => `${gb} GB ${i === 0 ? 'costs ' : ''}${size(gb).text}`))}. With 16 GB you pay ${size(16).text} for ${cores(size(16))}. Processors of your own start at ${own.text} with ${ram(own.memory_gb)}. Prices include an IPv4 address and leave out tax. Checked on ${l.last_verified}.`,
    faqs: [
      { q: 'What does Lightsail cost with 4 GB of memory?', a: `${size(4).text} a month with ${cores(size(4))}, ${size(4).disk_gb} GB of disk and ${size(4).traffic} of traffic. With 8 GB it is ${size(8).text}. With 16 GB there are two with shared processors: ${memory.text} with ${cores(memory)} (memory-optimized) and ${size(16, (s) => s.line === 'General Purpose').text} with ${cores(size(16, (s) => s.line === 'General Purpose'))}.` },
      { q: 'Does stopping a Lightsail server save money?', a: 'No. AWS charges for a server while it runs and while it is stopped, until you delete it. A static IP address is free while it belongs to a server. Without one it costs $0.005 an hour, about $3.65 a month.' },
      { q: 'What happens when I use more traffic than included?', a: `Incoming and outgoing traffic both use up the allowance, but only outgoing traffic above it is billed. Servers of the same size in one region share their allowance. A GB costs $${most / 1000} in the USA, Canada and most of Europe and $${singapore / 1000} in Singapore. That is ${usd(most)} for a TB, much more than at the other vendors here: ${listNames(ds.server_lists.filter((x) => x.id !== l.id && x.regions[0].extra_traffic_usd !== null).map((x) => `about ${usd(moreTrafficTb(x))} at ${x.vendor}`))}.` },
      nextToOthers(ds, l, 'usa', 'in the USA'),
    ],
    notes: [
      { q: 'Shared processors.', a: `AWS says that Lightsail servers have a base speed and can go above it for a while. That suits sites and small apps. For work that keeps the processor busy there are the compute-optimized servers, whose processors are only yours. They start at ${own.text}.` },
      { q: 'Other places.', a: l.note },
      { q: 'Backups', a: 'are snapshots, also daily ones if you turn them on. You pay for the GB they take.' },
    ],
  };
}

/** What of a list is on sale, in words that stay true when the vendor's stock changes. Undefined when nothing is sold out. */
export function stock(l: ServerList): { short: string; long: string } | undefined {
  const place = (id: string) => (id === 'usa' ? 'the USA' : l.regions.find((r) => r.id === id)!.name);
  const all = l.servers.flatMap((s) => s.prices.map((p) => ({ gone: p.sold_out === true || !s.available, name: `${s.name} in ${place(p.region)}` })));
  const left = all.filter((x) => !x.gone).map((x) => x.name);
  if (left.length === all.length) return undefined;
  if (left.length === 0) return { short: 'every size was sold out', long: 'every size was sold out in every region' };
  if (left.length <= 3) return { short: 'almost everything was sold out', long: `only ${listNames(left)} ${left.length === 1 ? 'was' : 'were'} on sale` };
  return { short: 'some sizes were sold out', long: `${all.length - left.length} of the ${all.length} sizes and regions were sold out` };
}

function ovhTexts(ds: Lists, l: ServerList): ServerTexts {
  const size = (gb: number) => l.servers.find((s) => s.memory_gb === gb)!;
  const all = l.servers.map((s) => `${usd(s.prices[0].usd)} with ${ram(s.memory_gb)} (${s.name})`);
  const left = stock(l);
  const [small, eight] = [size(4), size(8)];
  if (new Set(l.servers.map((s) => new Set(s.prices.map((p) => p.usd)).size)).size !== 1) throw new Error('The text about OVHcloud says that all regions cost the same');
  const elsewhere = ds.server_lists.filter((x) => x.id !== l.id).flatMap((x) => estimateServer(x, { area: '', memory_gb: 4, vcpus: 1, disk_gb: 0, dedicated: false, out_gb: 0, in_gb: 0 }) ?? []).filter((e) => !e.sold_out);
  return {
    answer: `An OVHcloud VPS costs ${listNames(all)} a month without a commitment, in every region.${left ? ` But when we checked, on ${l.last_verified}, ${left.long} for Linux.` : ''} At the other vendors on this site the cheapest server on sale with 4 GB costs ${usd(Math.min(...elsewhere.map((e) => e.monthly_usd)))}. Prices include an IPv4 address and leave out tax.`,
    faqs: [
      { q: 'Is the OVHcloud VPS in stock?', a: `${left ? `By OVHcloud's own stock list, ${left.long} for Linux on ${l.last_verified}.` : `Yes, by OVHcloud's own stock list every size was available for Linux in every region on ${l.last_verified}.`} This can change at any time: on December 29, 2026 one size sold out, came back and sold out again within an hour. Look at the locations on the order page before you plan with it.` },
      { q: 'What does an OVHcloud VPS with 8 GB cost?', a: `${eight.name} has ${cores(eight)}, ${ram(eight.memory_gb)} of memory and ${eight.disk_gb} GB of disk for ${usd(eight.prices[0].usd)} a month. If you pay 12 months in advance it is 15% less, with 6 months 5%. ${small.name} with ${ram(small.memory_gb)} costs ${usd(small.prices[0].usd)}.` },
      { q: 'Is traffic really unlimited at OVHcloud?', a: `In the USA, Canada and Europe yes, at the speed of the size you rent. In Singapore, Sydney and Mumbai the two smaller sizes include 1 TB a month and the two bigger ones 3 TB. After that the connection drops to 10 Mbps, and more is not for sale.` },
      nextToOthers(ds, l, 'usa', 'in the USA'),
    ],
    notes: [
      { q: 'Commitment.', a: l.note },
      { q: 'Traffic in Asia-Pacific', a: 'has a limit, after which the connection slows down to 10 Mbps.' },
      { q: 'Backup.', a: 'One automatic backup a week is in the price. Daily ones cost extra.' },
    ],
  };
}

const TB = { TB: 1, GB: 1000, GiB: 1000 / 1.073741824 };
/** What 1,000 GB more cost in the first region of the list. */
export const moreTrafficTb = (l: ServerList): number => extraTraffic(l.regions[0]) * TB[l.traffic_unit];

/** Everything a page says about the list of its vendor. */
export function serverTexts(ds: Lists, l: ServerList): ServerTexts {
  if (l.service_id === 'hetzner') return hetznerTexts(ds, l);
  if (l.service_id === 'digitalocean') return dropletTexts(ds, l);
  const own: Record<string, (ds: Lists, l: ServerList) => ServerTexts> = { 'vultr-servers': vultrTexts, 'linode-servers': linodeTexts, 'lightsail-servers': lightsailTexts, 'ovhcloud-servers': ovhTexts };
  if (own[l.id]) return own[l.id](ds, l);
  throw new Error(`Write the texts about ${l.name}`);
}
