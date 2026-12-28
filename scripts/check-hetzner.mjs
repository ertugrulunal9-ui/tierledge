#!/usr/bin/env node
// Compares data/server_lists.json with Hetzner's own pages: sizes, locations, traffic and availability come from the
// three product pages, dollar and euro prices from the price service that those pages load.
//   node scripts/check-hetzner.mjs    prints every difference; exit code 1 if there is one
// It changes nothing. After an edit to the data, set last_verified yourself.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);
const get = async (url) => (await run('curl', ['-sSfL', '-m', '40', url], { maxBuffer: 2 ** 26 })).stdout;
const list = JSON.parse(readFileSync(new URL('../data/server_lists.json', import.meta.url), 'utf8')).find((l) => l.id === 'hetzner-servers');
const REGION = { HEL1: 'finland', NBG1: 'germany', FSN1: 'germany', ASH: 'usa', HIL: 'usa', SIN: 'singapore' };
const EXTRA_TRAFFIC = 'CLOUD_66';
const differences = [];
const compare = (what, ours, theirs) => {
  if (ours !== theirs) differences.push(`${what}: we have ${ours}, Hetzner has ${theirs}`);
};

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const pages = await Promise.all(['cost-optimized', 'regular-performance', 'general-purpose'].map((p) => get(`https://www.hetzner.com/cloud/${p}/`)));
const found = pages.flatMap((page) => page.replace(/<svg.*?<\/svg>/gs, '').split(/(?=<div\s+class="cloud-matrix-product\s)/).slice(1).map((card) => {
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
  return { name: cell('name-cell').split(' ')[0], available: !/^<div\s+class="[^"]*not-available/.test(card), vcpus: parseInt(cell('cpu-cell')), memory: parseInt(cell('ram-cell')), disk: parseInt(cell('drive-cell')), places };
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
  compare(`${name} memory`, ours.memory_gb, theirs.memory);
  compare(`${name} disk`, ours.disk_gb, theirs.disk);
  compare(`${name} regions`, ours.prices.map((p) => p.region).sort().join(', '), [...new Set(theirs.places.map((p) => REGION[p.place]))].sort().join(', '));
  for (const p of theirs.places) {
    const row = ours.prices.find((r) => r.region === REGION[p.place]);
    if (!row) continue;
    compare(`${name} in ${p.place}, dollars`, row.usd, sum(p.codes, p.place, 'USD'));
    compare(`${name} in ${p.place}, euros`, row.eur, sum(p.codes, p.place, 'EUR'));
    compare(`${name} in ${p.place}, TB of traffic`, row.included_tb, p.tb);
    if (sum(p.codes, p.place, 'EUR') !== p.eur) differences.push(`${name} in ${p.place}: Hetzner's page says ${p.eur} euros and its price service ${sum(p.codes, p.place, 'EUR')}`);
  }
}
for (const [place, region] of Object.entries(REGION)) compare(`A TB more in ${place}`, list.regions.find((r) => r.id === region).extra_tb_usd, Number(priceOf(EXTRA_TRAFFIC, place, 'hourly').USD));

console.log(differences.length === 0 ? `No difference: ${found.length} servers, checked on ${new Date().toISOString().slice(0, 10)}.` : differences.join('\n'));
process.exit(differences.length === 0 ? 0 : 1);
