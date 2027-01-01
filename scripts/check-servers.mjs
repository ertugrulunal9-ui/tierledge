#!/usr/bin/env node
// Compares data/server_lists.json with the vendors' own pages.
// Hetzner: sizes, locations, traffic and availability come from the three product pages, dollar and euro prices from the
// price service that those pages load. DigitalOcean: everything comes from the data inside the Droplet price page, which
// also holds the lists that open only after a click. Vultr, Linode and OVHcloud: their public APIs, for OVHcloud with the
// stock of its order page. Amazon Lightsail: its price page.
//   node scripts/check-servers.mjs    prints every difference; exit code 1 if there is one
// It changes nothing. After an edit to the data, set last_verified yourself.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);
const get = async (url) => (await run('curl', ['-sSfL', '--compressed', '-m', '60', url], { maxBuffer: 2 ** 26 })).stdout;
const lists = JSON.parse(readFileSync(new URL('../data/server_lists.json', import.meta.url), 'utf8'));
const list = lists.find((l) => l.id === 'hetzner-servers');
const droplets = lists.find((l) => l.id === 'digitalocean-droplets-list');
const CITY = { HEL1: 'Helsinki', NBG1: 'Nuremberg', FSN1: 'Falkenstein', ASH: 'Ashburn', HIL: 'Hillsboro', SIN: 'Singapore' };
const PAGES = { 'cost-optimized': 'Cost-Optimized', 'regular-performance': 'Regular Performance', 'general-purpose': 'General Purpose' };
const REGION = { HEL1: 'finland', NBG1: 'germany', FSN1: 'germany', ASH: 'usa', HIL: 'usa', SIN: 'singapore' };
const EXTRA_TRAFFIC = 'CLOUD_66';
const differences = [];
const compare = (what, ours, theirs) => {
  if (ours !== theirs) differences.push(`${what}: we have ${ours}, the vendor has ${theirs}`);
};

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const pages = await Promise.all(Object.keys(PAGES).map(async (p) => [PAGES[p], await get(`https://www.hetzner.com/cloud/${p}/`)]));
const found = pages.flatMap(([line, page]) => page.replace(/<svg.*?<\/svg>/gs, '').split(/(?=<div\s+class="cloud-matrix-product\s)/).slice(1).map((card) => {
  const cell = (name) => text(card.match(new RegExp(`class="cell ${name}"[^>]*>(.*?)(?=<div class="cell|<div class="label-cell)`, 's'))[1]);
  const places = card.split(/(?=<div class="location-box)/).slice(1).flatMap((box) => {
    const detail = box.split('class="detail-price"')[1];
    const tag = detail?.match(/<ho-price-container([^>]*)>/)?.[1];
    if (!tag) return [];
    const traffic = box.match(/traffic-info-amount">\s*([\d.]+)\s*(TB|GB)/);
    return tag.match(/location="([^"]+)"/)[1].split(',').map((place) => ({
      place,
      codes: tag.match(/product-key="([^"]+)"/)[1].split('+'),
      eur: Number(detail.match(/hidden">\u20ac ([\d.,]+) per month/)[1].replace(/,/g, '')),
      tb: Number(traffic[1]) / (traffic[2] === 'GB' ? 1000 : 1),
    }));
  });
  return { name: cell('name-cell').split(' ')[0], available: !/^<div\s+class="[^"]*not-available/.test(card), line, vcpus: parseInt(cell('cpu-cell')), cpu: cell('cpu-cell').replace(/^\d+ /, '').replaceAll('\u00ae', ''), memory: parseInt(cell('ram-cell')), disk: parseInt(cell('drive-cell')), places };
}));
if (found.length < 20 || found.some((s) => s.places.length === 0)) throw new Error('Hetzner changed its pages: this script no longer finds every server');

const codes = [...new Set([EXTRA_TRAFFIC, ...found.flatMap((s) => s.places.flatMap((p) => p.codes))])];
const prices = Object.fromEntries(await Promise.all(codes.map(async (code) => [code, JSON.parse(await get(`https://website-price-api.hetzner.com/api/v1/products/${code}`)).locations.filter((l) => l.active)])));
const priceOf = (code, place, period) => {
  const at = prices[code].find((l) => l.datacenter === place) ?? prices[code].find((l) => l.datacenter === 'ALL');
  return at.prices[period];
};
const sum = (codes, place, currency) => Math.round(codes.reduce((s, code) => s + Number(priceOf(code, place, 'monthly')[currency]), 0) * 100) / 100;

for (const name of new Set([...list.servers, ...found].map((s) => s.name))) {
  const [ours, theirs] = [list.servers, found].map((all) => all.find((s) => s.name === name));
  if (!ours || !theirs) {
    differences.push(`${name}: ${ours ? 'no longer on the pages' : 'new'}`);
    continue;
  }
  compare(`${name} available`, ours.available, theirs.available);
  compare(`${name} vCPUs`, ours.vcpus, theirs.vcpus);
  compare(`${name} processor`, { 'Intel or AMD': 'Intel/AMD', 'Ampere Arm': 'Ampere' }[ours.cpu] ?? ours.cpu, theirs.cpu);
  compare(`${name} group`, ours.line.replace(' in the USA', ''), theirs.line);
  compare(`${name} dedicated`, ours.dedicated, theirs.line === PAGES['general-purpose']);
  compare(`${name} memory`, ours.memory_gb, theirs.memory);
  compare(`${name} disk`, ours.disk_gb, theirs.disk);
  // Falkenstein has few servers: the note of the list names them.
  const cities = list.regions.filter((r) => ours.prices.some((p) => p.region === r.id)).flatMap((r) => r.cities.split(' and ')).concat(list.note.includes(name) ? 'Falkenstein' : []);
  compare(`${name} cities`, cities.sort().join(', '), theirs.places.map((p) => CITY[p.place]).sort().join(', '));
  compare(`${name} regions`, ours.prices.map((p) => p.region).sort().join(', '), [...new Set(theirs.places.map((p) => REGION[p.place]))].sort().join(', '));
  for (const p of theirs.places) {
    const row = ours.prices.find((r) => r.region === REGION[p.place]);
    if (!row) continue;
    compare(`${name} in ${p.place}, dollars`, row.usd, sum(p.codes, p.place, 'USD'));
    compare(`${name} in ${p.place}, euros`, row.eur, sum(p.codes, p.place, 'EUR'));
    compare(`${name} in ${p.place}, TB of traffic`, row.included_traffic, p.tb);
    if (sum(p.codes, p.place, 'EUR') !== p.eur) differences.push(`${name} in ${p.place}: Hetzner's page says ${p.eur} euros and its price service ${sum(p.codes, p.place, 'EUR')}`);
  }
}
compare('Hetzner IPv4', list.ipv4_usd, sum(['CLOUD_21'], 'ALL', 'USD'));
const billing = text(await get('https://docs.hetzner.com/cloud/billing/faq/'));
compare('Hetzner backups, percent', list.backups[0].pct, Number(billing.match(/Backups with a monthly flat price, which is (\d+)% of the price/)?.[1]));
for (const [place, region] of Object.entries(REGION)) compare(`A TB more in ${place}`, list.regions.find((r) => r.id === region).extra_traffic_usd, Number(priceOf(EXTRA_TRAFFIC, place, 'hourly').USD));

const html = await get('https://www.digitalocean.com/pricing/droplets');
const flight = [...html.matchAll(/self\.__next_f\.push\((\[1,.*?\])\)<\/script>/gs)].map((m) => JSON.parse(m[1])[1]).join('');
// The data ends where its line ends: one JSON value on each line.
const line = flight.split('\n').find((l) => l.includes('{"data":{"basic"'));
if (!line) throw new Error('DigitalOcean changed its page: this script no longer finds the prices');
const page = JSON.parse(line.slice(line.indexOf('['))).find((part) => part?.data?.basic).data;
const CPU = { regular: 'Regular', premiumAMD: 'Premium AMD', premiumIntel: 'Premium Intel' };
const KIND = { generalPurpose: 'General Purpose', cpuOptimized: 'CPU-Optimized', memoryOptimized: 'Memory-Optimized', storageOptimized: 'Storage-Optimized' };
const sizes = Object.keys(CPU).flatMap((cpu) => page.basic[cpu].map((s) => ({ ...s, cpu: CPU[cpu], line: `Basic, ${cpu === 'regular' ? 'regular CPU' : CPU[cpu]}` })))
  .concat(Object.keys(KIND).flatMap((kind) => page[kind].regular.filter((s) => s.disk.variant === 1).map((s) => ({ ...s, cpu: CPU.regular, line: KIND[kind] }))));
for (const name of new Set([...droplets.servers.map((s) => s.name), ...sizes.map((s) => s.slug)])) {
  const [ours, theirs] = [droplets.servers.find((s) => s.name === name), sizes.find((s) => s.slug === name)];
  if (!ours || !theirs) {
    differences.push(`${name}: ${ours ? 'no longer on the page' : 'new'}`);
    continue;
  }
  compare(`${name} vCPUs`, ours.vcpus, theirs.cpus);
  compare(`${name} processor`, ours.cpu, theirs.cpu);
  compare(`${name} group`, ours.line, theirs.line);
  compare(`${name} dedicated`, ours.dedicated, !theirs.line.startsWith('Basic'));
  compare(`${name} memory`, ours.memory_gb, theirs.memory);
  compare(`${name} disk`, ours.disk_gb, theirs.disk.boot);
  compare(`${name}, dollars`, ours.prices[0].usd, theirs.price.monthly);
  compare(`${name}, GiB of traffic`, ours.prices[0].included_traffic, theirs.price.transferQuota);
}
compare('DigitalOcean IPv4 in the price', droplets.ipv4_usd === 0, /For Bundled Plans, a public IPv4 is included at no extra cost/.test(text(html)));
for (const [name, period] of [['Weekly backups', 'weekly'], ['Daily backups', 'daily']]) {
  const { price } = page.extras.backup[period];
  compare(`DigitalOcean ${period} backups, percent`, droplets.backups.find((b) => b.name === name)?.pct, Math.round(price.allowance * price.multiplier * 100));
}
compare('A GiB more', droplets.regions[0].extra_traffic_usd, page.extras.bandwidth.price);
// The page rounds the hourly prices of v5 to six digits, the docs name seven.
const near = (what, ours, theirs) => Math.abs(ours - theirs) > 1.5e-6 && differences.push(`${what}: we have ${ours}, the vendor has ${theirs}`);
near('v5 shared vCPU', droplets.hourly.shared_vcpu_usd, page.v5Rates.shared.cpu);
near('v5 dedicated vCPU', droplets.hourly.dedicated_vcpu_usd, page.v5Rates.generalPurpose.cpu);
near('v5 memory', droplets.hourly.memory_gb_usd, page.v5Rates.shared.memory);
near('v5 disk', droplets.hourly.disk_gb_usd, page.v5Rates.shared.disk);

// The lists below have one row for each size and only a few regions, so they share one comparison.
const byId = (id) => lists.find((l) => l.id === id);
function compareList(list, sizes) {
  for (const name of new Set([...list.servers.map((s) => s.name), ...sizes.map((s) => s.name)])) {
    const [ours, theirs] = [list.servers.find((s) => s.name === name), sizes.find((s) => s.name === name)];
    const what = `${list.vendor} ${name}`;
    if (!ours || !theirs) {
      differences.push(`${what}: ${ours ? 'no longer sold' : 'new'}`);
      continue;
    }
    for (const key of ['vcpus', 'cpu', 'dedicated', 'memory_gb', 'disk_gb']) if (theirs[key] !== undefined) compare(`${what}, ${key}`, ours[key], theirs[key]);
    compare(`${what}, regions`, ours.prices.map((p) => p.region).sort().join(', '), Object.keys(theirs.prices).sort().join(', '));
    for (const p of ours.prices) {
      const price = theirs.prices[p.region];
      if (!price) continue;
      compare(`${what} in ${p.region}, dollars`, p.usd, price.usd);
      if (price.eur !== undefined) compare(`${what} in ${p.region}, euros`, p.eur, price.eur);
      compare(`${what} in ${p.region}, traffic`, p.included_traffic, price.traffic);
      if (price.soldOut !== undefined) compare(`${what} in ${p.region}, sold out`, p.sold_out === true || !ours.available, price.soldOut);
    }
  }
}
const json = async (url) => JSON.parse(await get(url));

const [vultrPlans, vultrRegions, linodeTypes, linodeTraffic, lightsail, ovhUs, ovhIe] = await Promise.all([
  json('https://api.vultr.com/v2/plans?per_page=500'),
  json('https://api.vultr.com/v2/regions?per_page=500'),
  json('https://api.linode.com/v4/linode/types?page_size=500'),
  json('https://api.linode.com/v4/network-transfer/prices'),
  get('https://aws.amazon.com/lightsail/pricing/'),
  json('https://api.us.ovhcloud.com/1.0/order/catalog/public/vps?ovhSubsidiary=US'),
  json('https://api.ovh.com/1.0/order/catalog/public/vps?ovhSubsidiary=IE'),
]);

const inUsa = new Set(vultrRegions.regions.filter((r) => r.country === 'US').map((r) => r.id));
// VX1 only with a disk of its own, and only what a city has right now.
const vultr = vultrPlans.plans.filter((p) => (['vc2', 'vhf', 'vhp', 'voc'].includes(p.type) && !/-(free|v6)$/.test(p.id)) || (p.type === 'vx1' && p.storage_type === 'local_and_block_storage' && p.locations.length > 0));
compareList(byId('vultr-servers'), vultr.map((p) => {
  const row = (usd) => ({ usd, traffic: p.bandwidth });
  for (const place of Object.keys(p.location_cost ?? {})) if (place !== 'sao') differences.push(`Vultr ${p.id}: ${place} has a price of its own now`);
  return {
    name: p.id, vcpus: p.vcpu_count, cpu: p.cpu_vendor, dedicated: ['voc', 'vx1'].includes(p.type), memory_gb: p.ram / 1024, disk_gb: p.disk * p.disk_count,
    prices: p.type === 'vx1' ? { [p.locations.join() === 'ord' ? 'chicago' : p.locations.every((id) => ['ord', 'sea'].includes(id)) ? 'chicago-seattle' : 'vx1']: row(p.monthly_cost) } : p.locations.join() === 'ewr' ? { 'new-jersey': row(p.monthly_cost) } : { most: row(p.monthly_cost), ...(p.locations.includes('sao') && { 'sao-paulo': row(p.location_cost.sao.monthly_cost) }) },
  };
}));
// Our page prices the region "vx1" as a place in the USA, Europe and Asia-Pacific, so each size needs a city in all three.
const EUROPE = ['NL', 'FR', 'DE', 'GB', 'ES', 'PL', 'SE', 'IT'];
const countryOf = Object.fromEntries(vultrRegions.regions.map((r) => [r.id, r.country]));
for (const p of vultr.filter((x) => x.type === 'vx1' && !x.locations.every((id) => ['ord', 'sea'].includes(id)))) {
  const countries = p.locations.map((id) => countryOf[id]);
  for (const [area, there] of [['the USA', countries.includes('US')], ['Europe', countries.some((c) => EUROPE.includes(c))], ['Asia-Pacific', countries.some((c) => ['AU', 'JP', 'SG', 'KR', 'IN'].includes(c))]]) {
    if (!there) differences.push(`Vultr ${p.id}: no city in ${area} has it any more, but our list says so`);
  }
}
const bare = vultrPlans.plans.find((p) => p.id === 'vx1-m-2c-16g');
compare('Vultr VX1 without a disk, 16 GB, in the note', byId('vultr-servers').note.match(/16 GB of memory for \$([\d.]+)/)?.[1], bare?.monthly_cost.toFixed(2));
const vx1 = new Set(vultr.filter((p) => p.type === 'vx1').flatMap((p) => p.locations));
compare('Vultr cities with VX1', byId('vultr-servers').regions.find((r) => r.id === 'vx1').name, `Up to ${vx1.size} cities`);
const cities = vultr.find((p) => p.id === 'vc2-1c-1gb').locations.filter((id) => id !== 'sao');
compare('Vultr cities', byId('vultr-servers').regions[0].cities, `${cities.length} cities, ${cities.filter((id) => inUsa.has(id)).length} of them in the USA`);

compareList(byId('linode-servers'), linodeTypes.data.filter((t) => ['nanode', 'standard', 'dedicated', 'highmem'].includes(t.class) && t.price.monthly !== null).map((t) => {
  const at = Object.fromEntries(t.region_prices.map((p) => [p.id, p.monthly]));
  const row = (usd) => ({ usd, traffic: t.transfer });
  return { name: t.label, vcpus: t.vcpus, dedicated: ['dedicated', 'highmem'].includes(t.class), memory_gb: t.memory / 1024, disk_gb: t.disk / 1024, prices: { most: row(t.price.monthly), jakarta: row(at['id-cgk']), 'sao-paulo': row(at['br-gru']) } };
}));
const extra = linodeTraffic.data.find((t) => t.id === 'network_transfer');
for (const [region, usd] of [['most', extra.price.hourly], ...extra.region_prices.map((p) => [{ 'id-cgk': 'jakarta', 'br-gru': 'sao-paulo' }[p.id] ?? p.id, p.hourly])]) {
  compare(`Linode, a GiB more in ${region}`, byId('linode-servers').regions.find((r) => r.id === region)?.extra_traffic_usd, usd);
}

const bundles = text(lightsail).split('Bundles with public IPv4 address')[1].split('Windows General Purpose')[0];
const found2 = bundles.split(/(?=General Purpose|Memory optimized|Compute Optimized)/).filter((part) => /^(General|Memory|Compute)/.test(part)).flatMap((part) => [...part.matchAll(/\$([\d,]+) USD\/mo ([\d.]+) ?(MB|GB) Memory (\d+) vCPUs\*{0,3} (\d+) GB SSD Disk (\d+) TB Transfer/g)].map((m) => {
  const row = { usd: Number(m[1].replace(/,/g, '')), traffic: Number(m[6]) };
  return { name: `${m[2]} ${m[3]}${part.startsWith('Memory') ? ', memory-optimized' : part.startsWith('Compute') ? ', compute-optimized' : ''}`, dedicated: part.startsWith('Compute'), vcpus: Number(m[4]), memory_gb: Number(m[2]) / (m[3] === 'MB' ? 1024 : 1), disk_gb: Number(m[5]), prices: { most: row, singapore: row } };
}));
compareList(byId('lightsail-servers'), found2);
const cell = (name, label) => {
  const table = [...lightsail.matchAll(/<table.*?<\/table>/gs)].map((m) => [...m[0].matchAll(/<tr.*?<\/tr>/gs)].map((tr) => [...tr[0].matchAll(/<t[dh].*?<\/t[dh]>/gs)].map((td) => text(td[0])))).find((rows) => rows[0]?.includes(name));
  return Number(table.find((row) => row[0] === label)[table[0].indexOf(name)].match(/[\d.]+/)[0]);
};
for (const [region, city] of [['most', 'US East (N. Virginia)'], ['most', 'Europe (Frankfurt)'], ['most', 'Europe (Stockholm)'], ['singapore', 'Asia Pacific (Singapore)']]) {
  compare(`Lightsail, a GB more in ${city}`, byId('lightsail-servers').regions.find((r) => r.id === region).extra_traffic_usd / 1000, cell(city, 'Transfer'));
}

// OVHcloud: one plan code for each part of the world. A region counts as sold out when none of its data centers has Linux in stock.
const ovh = byId('ovhcloud-servers');
const WHERE = { usa: ['', /^US-/], europe: ['-eu', /^(DE|UK|GRA|SBG|WAW|EU-)/], canada: ['-ca', /^BHS$/], asia: ['-ca', /^(SGP|SYD|YNM)$/] };
const monthly = (catalog, code) => catalog.plans.find((p) => p.planCode === code).pricings.find((p) => p.capacities.includes('renew') && p.mode === 'default' && p.commitment === 0).price / 1e8;
compareList(ovh, await Promise.all(ovh.servers.map(async (s) => {
  const code = `vps-2027-model${s.name.slice(-1)}`;
  const [us, world] = await Promise.all([['https://api.us.ovhcloud.com', 'US'], ['https://api.ovh.com', 'IE']].map(([host, country]) => json(`${host}/1.0/vps/order/rule/datacenter?ovhSubsidiary=${country}&planCode=${code}`)));
  const stock = [...us.datacenters, ...world.datacenters];
  return {
    name: s.name,
    prices: Object.fromEntries(Object.entries(WHERE).map(([region, [suffix, centers]]) => {
      const there = stock.filter((d) => centers.test(d.datacenter));
      if (there.length === 0) throw new Error(`OVHcloud's stock list no longer names a data center in ${region}`);
      return [region, {
        usd: monthly(ovhUs, code + suffix), eur: region === 'usa' ? null : monthly(ovhIe, code),
        traffic: s.prices.find((p) => p.region === region).included_traffic, soldOut: there.every((d) => d.linuxStatus !== 'available'),
      }];
    })),
  };
})));
const sold = ovhUs.plans.filter((p) => /^vps-\d+-model\d+$/.test(p.planCode) && p.blobs?.tags?.includes('order-funnel:show')).map((p) => p.invoiceName.replace(/ \d+$/, ''));
compare('OVHcloud sizes', ovh.servers.map((s) => s.name).sort().join(', '), sold.sort().join(', '));

// The rules in words have no field to compare.
console.log('Read by hand before you renew last_verified: the billing rules in web/src/lib/serverLists.ts, at the sources of each list.');
console.log(differences.length === 0 ? `No difference: ${lists.map((l) => `${l.servers.length} ${l.vendor}`).join(', ')}. Checked on ${new Date().toISOString().slice(0, 10)}.` : differences.join('\n'));
process.exit(differences.length === 0 ? 0 : 1);
