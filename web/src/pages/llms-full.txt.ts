import { jobPlanLine } from '../lib/backgroundJobs';
import { planRule } from '../lib/supportPlans';
import { planCost, planIncludes, yearCost } from '../lib/codingPlans';
import { specs } from '../lib/serverLists';
import { embeddingBadge, embeddingPrice } from '../lib/embeddings';
import { HOSTING_EXAMPLES, MEMORY_SIZES, memoryText, rankHosts } from '../lib/hostingPrices';
import { billedFor, rankSandboxes, SANDBOX_EXAMPLES, sandboxUse } from '../lib/sandboxes';
import { AGENT_EXAMPLES, rankAgents } from '../lib/agents';
import { eventLines, kindLabel, plannedChanges, stageOn } from '../lib/comingChanges';
import { requestLimit } from '../lib/llm';
import { rankSearches, SEARCH_EXAMPLES } from '../lib/searchApis';
import { rankVectors, VECTOR_EXAMPLES } from '../lib/vectors';
import bundle from '../data/bundle.json';
import { BUILD_DATE, planPrice, rate, shutdownDay, verifiedRange } from '../lib/display';
import { applyScheduledPrices, lastDayBefore } from '../lib/pricing';
import { estimateSandbox, estimateSearch } from '../lib/toolPricing';
import { publicUpdates, UPDATE_LABEL, uncheckedSinceLaunch } from '../lib/records';
import { DATA_LICENSE, SITE_NAME, SITE_URL } from '../lib/siteConfig';
import { growth, growthFaq } from '../lib/serviceCalculator';
import { CONTROL, switchedOn } from '../lib/spendLimits';
import { hostRules, inOut, offers } from '../lib/openModels';
import { rateLabel } from '../lib/payments';
import { planLine } from '../lib/storage';
import { IMAGE_SIZES, imageBadge, imageLabel } from '../lib/images';
import { pictureUsd } from '../lib/toolPricing';
import { closingBadge, millionPrice, speechDetail, speechName, SPEED } from '../lib/speech';
import { audioDetail, closeBadge, fullName, hourPrice } from '../lib/transcription';
import type { Dataset, Service } from '../lib/types';

export async function GET(): Promise<Response> {
  const latest = verifiedRange(bundle as Dataset).newest;
  const lines: string[] = [
    `# ${SITE_NAME} — Full Pricing & Credit Datasheet`,
    '',
    `Source: ${SITE_URL}/ | Last updated: ${latest} | License: ${DATA_LICENSE.name} (${DATA_LICENSE.url}), credit ${SITE_NAME} with a link | Informational snapshot; always confirm official vendor pages.`,
    '',
    `## Services (${bundle.services.length})`,
    '',
  ];

  for (const s of bundle.services) {
    lines.push(`### ${s.name} (\`${s.id}\`, ${s.category})`);
    lines.push(`- URL: ${SITE_URL}/services/${s.id}/ | Official: ${s.official_url} | Verified: ${s.last_verified}`);
    if (s.cheaper_alternative_id) lines.push(`- Cheaper alternative: \`${s.cheaper_alternative_id}\``);
    lines.push(`- Note: ${s.field_note}`);
    lines.push('- Tiers:');
    for (const t of s.tiers) {
      lines.push(`  - **${t.name}**: base $${t.base_usd}/mo, per-seat $${t.per_seat_usd} (${t.included_seats} incl.), commercial=${t.commercial_allowed}, soc2=${t.soc2_included}${t.testing_only ? ', testing only' : ''}. ${t.caveat}`);
    }
    const { q, a } = growthFaq(s as Service, growth(bundle as Dataset, s as Service));
    lines.push(`- ${q} ${a}`);
    if (s.cliffs.length > 0) {
      lines.push('- Price warnings:');
      for (const cl of s.cliffs) {
        lines.push(`  - [${cl.severity.toUpperCase()}] ${cl.headline}. ${cl.detail}`);
      }
    }
    lines.push('');
  }

  lines.push(`## Object Storage (${bundle.storage.length})`, '', 'Price steps count the GB after the included ones.', '');
  for (const s of bundle.storage) {
    lines.push(`- **${s.name}** (\`${s.id}\`): ${s.plans.map(planLine).join(' | ')}. Verified ${s.last_verified} at ${s.official_url}. ${s.note}`);
  }
  lines.push('');

  lines.push(`## Payment Fees (${bundle.payments.length})`, '', 'Percent of what the customer pays, sales tax included, plus a fixed fee per sale.', '');
  for (const s of bundle.payments) {
    const extra = [s.international_pct > 0 && `+${s.international_pct}% cards from outside the US`, s.subscription_pct > 0 && `+${s.subscription_pct}% subscriptions`].filter(Boolean).join(', ');
    lines.push(`- **${s.name}** (\`${s.id}\`): ${rateLabel(s)}${extra ? `, ${extra}` : ''}. Payout: ${s.payout.note} Verified ${s.last_verified} at ${s.official_url}. ${s.note}${s.moving_offer ? ` ${s.moving_offer.detail}` : ''}`);
  }
  lines.push('');

  lines.push(`## LLM API Models (${bundle.models.length} current, ${bundle.older_models.length} older)`, '');
  const everyModel = [...(bundle as Dataset).models, ...(bundle as Dataset).older_models];
  for (const m of everyModel) {
    const lc = m.long_context_threshold_tokens
      ? ` | long-context ${m.long_context_threshold_tokens % 1000 === 999 ? `>=${m.long_context_threshold_tokens + 1}` : `>${m.long_context_threshold_tokens}`} tok: $${m.long_context_input_per_1m_usd}/$${m.long_context_output_per_1m_usd}`
      : '';
    const next = m.scheduled_price
      ? ` through ${lastDayBefore(m.scheduled_price.effective_date)} | from ${m.scheduled_price.effective_date}: $${m.scheduled_price.input_per_1m_usd} in / $${m.scheduled_price.output_per_1m_usd} out / $${m.scheduled_price.cached_input_per_1m_usd} cached`
      : '';
    const older = m.successor_id ? ` | older model, newer: \`${m.successor_id}\`${m.successor_extra_tokens_pct ? `, which counts about ${m.successor_extra_tokens_pct}% more tokens for the same text` : ''}${m.shutdown ? ` | shutdown date: ${shutdownDay(m.shutdown)} (${m.shutdown.api_names.join(', ')})` : ''}` : '';
    const alt = m.cheaper_alternative_id ? ` | cheaper alt: \`${m.cheaper_alternative_id}\`` : '';
    lines.push(`- **${m.provider} ${m.name}** (\`${m.id}\`): $${m.input_per_1m_usd} in / $${m.output_per_1m_usd} out / $${m.cached_input_per_1m_usd} cached per 1M${next} | takes ${requestLimit(m)}${lc}${older}${alt}. Verified ${m.last_verified}. ${m.field_note}`);
  }
  lines.push('');

  const planned = plannedChanges(bundle as unknown as Dataset).filter((c) => c.kind !== 'model' && stageOn(c, BUILD_DATE) !== 'past');
  lines.push(`## Announced Price Changes and Shutdowns (${planned.length} entries)`, '', 'Closing models are in the next section and in the model records.', '');
  for (const c of planned) lines.push(`- **${c.vendor}: ${c.title}** (${c.date ? `${c.kind === 'offer' ? 'until ' : ''}${c.date}${c.until ? ` to ${c.until}` : ''}` : c.when}, ${kindLabel(c.kind, stageOn(c, BUILD_DATE)).toLowerCase()}): ${eventLines(c).join(' ')} Checked ${c.verified} at ${c.sources[0]}`);
  lines.push('');

  lines.push(`## Other Closing LLM Models (${bundle.closing_models.length} entries)`, '');
  for (const c of bundle.closing_models) lines.push(`- **${c.api_names.join(', ')}** (${c.provider}, ${c.kind.toLowerCase()}): ${shutdownDay(c)}. Instead: ${c.replacement || 'nothing named'}.${c.note ? ` ${c.note}` : ''} Checked ${c.last_verified} at ${c.source_url}`);
  lines.push('');

  lines.push(`## Cost of Several Projects (${bundle.project_rules.length} services)`, '', 'Does the vendor charge for the account or for every project?', '');
  for (const r of bundle.project_rules) {
    const name = bundle.services.find((s) => s.id === r.service_id)!.name;
    lines.push(`- **${name}**: ${r.summary} ${r.watch_out} Checked ${r.last_verified} at ${r.sources[0]}`);
  }
  lines.push('');

  const speech = (bundle as unknown as Dataset).transcription;
  lines.push(`## Speech to Text (${speech.length} models)`, '', 'Price for an hour of audio, before free minutes and volume discounts.', '');
  for (const m of speech) lines.push(`- **${fullName(m)}**, ${m.mode === 'live' ? 'live audio' : 'recorded files'}: ${hourPrice(m)}. ${audioDetail(m)}${m.closes ? ` ${closeBadge(m)}.` : ''} Checked ${m.last_verified} at ${m.source_url}`);
  lines.push('');

  const voices = (bundle as unknown as Dataset).text_to_speech;
  lines.push(`## Text to Speech (${voices.length} models)`, '', `Price for a million characters, before free ones. "About" marks models that bill audio: at ${SPEED} characters spoken in a minute.`, '');
  for (const m of voices) lines.push(`- **${speechName(m)}**: ${millionPrice(m)}. ${speechDetail(m)}${m.closes ? ` ${closingBadge(m)}.` : ''} Checked ${m.last_verified} at ${m.source_url}`);
  lines.push('');

  const pictures = (bundle as unknown as Dataset).image_generation;
  lines.push(`## Image Generation (${pictures.length} prices)`, '', 'Price of one image, without the prompt, thinking and images sent along.', '');
  for (const m of pictures) lines.push(`- **${imageLabel(m)} (${m.provider})**: ${IMAGE_SIZES.filter((s) => pictureUsd(m, s.value) !== undefined).map((s) => `${s.short} ${rate(pictureUsd(m, s.value)!)}`).join(', ')}. ${m.note}${m.free ? ` Free: ${m.free}` : ''}${m.batch_discount_pct ? ` ${m.batch_discount_pct}% less as a batch.` : ''}${m.closes ? ` ${imageBadge(m)}.` : ''} Checked ${m.last_verified} at ${m.source_url}`);
  lines.push('');

  const open = bundle as unknown as Dataset;
  lines.push(`## Open Models by Host (${open.open_models.length} models, ${open.model_hosts.length} hosts)`, '', 'Price for a million tokens. Where no price for repeated input is listed, it costs the full input price or the vendor does not say. Alibaba Cloud and MiniMax sell models of other makers too.', '');
  for (const m of open.open_models) lines.push(`- **${m.name} (${m.maker})**: ${offers(open, m.id).map(({ host, price: p }) => `${host.name}${p.when ? ` (${p.when.toLowerCase()})` : ''} ${inOut(p)}${p.cached_input_per_1m_usd === null ? '' : `, ${rate(p.cached_input_per_1m_usd)} repeated input`}${p.long ? ` (above ${p.long.above_tokens.toLocaleString('en-US')} input tokens ${inOut(p.long)})` : ''}${p.weights ? `, ${p.weights} weights` : ''}${p.note ? ` (${p.note.replace(/\.$/, '')})` : ''}`).join('; ')}`);
  lines.push('');
  for (const h of open.model_hosts) lines.push(`- **${h.name}**: ${hostRules(h).map(([name, text]) => `${name}: ${text}`).join(' ')}${hostRules(h).length > 0 ? ' ' : ''}Checked ${h.last_verified} at ${h.sources.join(', ')}`);
  lines.push('');

  const embeddings = (bundle as unknown as Dataset).embeddings;
  lines.push(`## Embeddings (${embeddings.length} models)`, '', 'Price for a million tokens of text.', '');
  for (const m of embeddings) lines.push(`- **${m.name} (${m.provider})**: ${embeddingPrice(m)}. ${m.dimensions} numbers per vector. ${m.note}${m.free ? ` Free: ${m.free}` : ''}${m.batch_discount_pct ? ` ${m.batch_discount_pct}% less as a batch.` : ''}${m.closes ? ` ${embeddingBadge(m)}.` : ''} Checked ${m.last_verified} at ${m.source_url}`);
  lines.push('');

  const vectors = rankVectors(bundle as unknown as Dataset, VECTOR_EXAMPLES[0].state);
  lines.push(`## Vector Databases (${vectors.length} vendors)`, '', 'A month with a million vectors of 1,536 numbers, 1,000 bytes of text next to each, 100,000 searches and 10,000 new vectors.', '');
  for (const { store: s, est } of vectors) lines.push(`- **${s.name}**: $${est!.monthly_usd.toFixed(2)} on ${est!.plan} (${est!.formula}). ${s.note} Checked ${s.last_verified} at ${s.sources[0]}`);
  lines.push('');

  const all = bundle as unknown as Dataset;
  for (const l of all.server_lists) {
    const h = l.hourly;
    const extra = l.regions.map((r) => `${l.regions.length > 1 ? `${r.name} ` : ''}${r.extra_traffic_usd === null ? 'not sold' : `$${r.extra_traffic_usd} per ${l.traffic_unit}`}`).join(', ');
    lines.push(`## ${l.name} (${l.servers.length} sizes)`, '', `A month with an IPv4 address (${l.ipv4_usd > 0 ? `$${l.ipv4_usd.toFixed(2)}` : 'in the price'}), before tax. ${l.note} ${l.backups.map((b) => `${b.name} add ${b.pct}%.`).join(' ') || `Backups: ${l.rules.backup}.`} Switched off: ${l.rules.stopped}. Billed: ${l.rules.billed}. Traffic above what is included: ${extra}.${h ? ` ${h.name} are billed by the hour for each part: $${h.shared_vcpu_usd} for a shared vCPU, $${h.dedicated_vcpu_usd} for a dedicated one, $${h.memory_gb_usd} for a GB of memory and $${h.disk_gb_usd} for a GB of disk.` : ''} Checked ${l.last_verified} at ${l.sources.join(', ')}`, '');
    for (const s of l.servers) {
      const prices = s.prices.map((q) => `${l.regions.length > 1 ? `${l.regions.find((r) => r.id === q.region)!.name} ` : ''}$${q.usd.toFixed(2)}${q.eur === null ? '' : ` or \u20ac${q.eur.toFixed(2)}`}, ${q.included_traffic === null ? 'no traffic limit' : `${q.included_traffic.toLocaleString('en-US')} ${l.traffic_unit}`}${q.sold_out ? ', sold out' : ''}`);
      lines.push(`- **${s.name}** (${s.line}${s.dedicated ? ', dedicated CPUs' : ''}${s.available ? '' : ', marked not available'}): ${specs(s)}. ${prices.join('; ')}`);
    }
    lines.push('');
  }
  const sandboxes = rankSandboxes(bundle as unknown as Dataset, SANDBOX_EXAMPLES[0].state);
  lines.push(`## App Hosts by Memory (${all.app_hosts.length} products)`, '', 'For an app that needs this much memory and is always on, for one person, before traffic. A server has 0.5 GB more for its system. Railway bills use: here the app fills its memory and keeps a tenth of a processor busy.', '');
  for (const h of all.app_hosts) {
    const bill = (memory: number) => rankHosts(all, { ...HOSTING_EXAMPLES[0].state, memory, traffic: 0 }).find((r) => r.id === h.id)!.usd;
    const say = (gb: number) => { const n = bill(gb); return `${memoryText(gb)} ${n === undefined ? 'not sold' : `$${n.toFixed(2)}`}`; };
    lines.push(`- **${h.name}**: ${MEMORY_SIZES.map(say).join(', ')}.${h.note && ` ${h.note}`} Checked ${h.last_verified} at ${h.sources[0]}`);
  }
  lines.push('');
  lines.push(`## AI Sandboxes (${all.sandboxes.length} products)`, '', 'A month with 1,000 runs of 10 minutes, 2 vCPU and 4 GB. The CPU works 20% of the time, half of the memory is in use, and at most 5 are open at a time.', '');
  for (const { box: b, est } of sandboxes) lines.push(`- **${b.name}**: $${est!.monthly_usd.toFixed(2)} on ${est!.plan}${est!.formula ? ` (${est!.formula})` : ''}, ${rate(est!.hour_usd)} an hour. Billed: ${billedFor(b).toLowerCase().replace('cpu', 'CPU')}. ${b.note} Checked ${b.last_verified} at ${b.sources[0]}`);
  for (const b of all.sandboxes.filter((x) => x.only_with)) {
    const est = estimateSandbox(b, sandboxUse(SANDBOX_EXAMPLES[0].state));
    lines.push(`- **${b.name}** (only inside ${b.only_with}): ${est ? `$${est.monthly_usd.toFixed(2)} for the same month` : 'no price for this size'}. ${b.note} Checked ${b.last_verified} at ${b.sources[0]}`);
  }
  lines.push('');

  lines.push(`## Background Jobs and Queues (${all.job_services.length} services)`, '', 'Prices a month in US dollars without tax. A step is a part of a job whose result is saved.', '');
  for (const j of all.job_services) {
    lines.push(`### ${j.name}`, '');
    for (const p of j.plans) lines.push(`- ${jobPlanLine(j, p)}.`);
    lines.push(`- Counts: ${j.counts}. A failed attempt ${j.retry[0].toLowerCase()}${j.retry.slice(1)}. Runs on: ${j.runs_on}.${j.at_once ? ` At the same time: ${j.at_once}.` : ''} ${j.note} Checked ${j.last_verified} at ${j.sources[0]}`, '');
  }
  lines.push(`## Cron Jobs (${all.cron_services.length} services)`, '');
  for (const c of all.cron_services) lines.push(`- **${c.name}**: free: ${c.free}. After that: ${c.paid}. How often: ${c.often}. Runs on: ${c.runs_on}.${c.note ? ` ${c.note}` : ''} Checked ${c.last_verified} at ${c.sources[0]}`);
  lines.push('');

  lines.push(`## Extended Support for Old Database Versions (${all.old_versions.length} databases)`, '', 'The extra charge for each vCPU and hour in US dollars, on top of the normal price and without tax.', '');
  for (const o of (bundle as unknown as Dataset).old_versions) {
    lines.push(`### ${o.service}, ${o.engine}`, '');
    for (const r of o.regions) lines.push(`- ${r.name}: $${r.first_usd} in the first two years${r.third_usd === null ? '' : `, $${r.third_usd} in the third`}${r.acu_first_usd === null ? '' : `. Serverless: $${r.acu_first_usd}${r.acu_third_usd === null ? '' : `, then $${r.acu_third_usd}`} for each capacity unit and hour`}`);
    for (const s of o.shared) lines.push(`- ${s.name}: $${s.first_usd} an hour for the whole server, $${s.third_usd} in the third year`);
    for (const v of o.versions) lines.push(`- ${o.engine} ${v.version}: costs extra from ${v.from}${v.third === null ? '' : `, at the price of the third year from ${o.third_counted ? 'about ' : ''}${v.third}`}, ends ${v.end}`);
    lines.push(`- ${o.opt_out} ${o.standby} At the end: ${o.after}${o.note ? ` ${o.note}` : ''} Checked ${o.last_verified} at ${o.sources.join(' , ')}`, '');
  }
  lines.push(`## Hosts that Name No Charge for Old Versions (${all.old_version_hosts.length} hosts)`, '');
  for (const h of all.old_version_hosts) lines.push(`- **${h.name}**: ${h.policy}. ${h.dates}. Checked ${h.last_verified} at ${h.sources[0]}`);
  lines.push('');

  lines.push(`## Managed Kubernetes (${all.kubernetes_hosts.length} hosts)`, '', 'Prices in US dollars without tax, traffic and volumes for data.', '');
  for (const h of (bundle as unknown as Dataset).kubernetes_hosts) {
    const per = h.hourly ? 'an hour' : 'a month';
    lines.push(`### ${h.name}`, '');
    for (const t of h.tiers) lines.push(`- Control plane, ${t.name}: $${t.usd} ${per}${t.old_usd === null ? '' : `, $${Number((t.usd + t.old_usd).toFixed(4))} on a version past its normal support`}${t.credit_usd ? `, with a credit of $${t.credit_usd} a month for each billing account` : ''}`);
    lines.push(`- Nodes ${per}: ${h.nodes.map((n) => `${n.name} (${n.vcpus} vCPU, ${n.memory_gb} GB) $${n.usd}`).join(', ')}`);
    lines.push(`- ${h.disks.map((d) => `Default disk of a node${h.disks.length > 1 ? ` from ${d.from_vcpus} vCPU` : ''} $${d.usd} a month. `).join('')}${h.address_usd ? `Public address of a node $${h.address_usd} ${per}. ` : ''}Load balancer with its addresses $${Number(h.balancer_usd.toFixed(4))} ${per}.`);
    if (h.versions.length > 0) lines.push(`- Versions: ${h.versions.map((v) => `${v.version} normal until ${v.normal_until}, ends ${v.ends}`).join('; ')}`);
    lines.push(`- ${h.place ? `Prices for ${h.place}. ` : ''}Uptime promise: ${h.promise}. Counted with the nodes: ${h.extras}. Old versions: ${h.old}. ${h.note}. Checked ${h.last_verified} at ${h.sources.join(' , ')}`, '');
  }

  lines.push(`## Managed Redis and Valkey (${all.redis_hosts.length} offers)`, '', 'Prices in US dollars without tax. "Data" is what fits after the memory that the vendor sets aside.', '');
  for (const h of (bundle as unknown as Dataset).redis_hosts) {
    const per = h.hourly ? 'an hour' : 'a month';
    lines.push(`### ${h.name}, ${h.variant}`, '');
    for (const p of h.plans) {
      const size = p.per_gb ? `${p.memory_gb} to ${p.data_gb} GiB: $${p.usd} ${per} for each GiB` : `${p.name}: $${p.usd} ${per}, ${p.data_gb} GB of data`;
      const pair = p.pair_usd === null ? '' : `, $${p.pair_usd}${p.pair_data_gb === p.data_gb ? '' : ` for ${p.pair_data_gb} GB`} with a standby`;
      lines.push(`- ${size}${pair}${p.transfer_gb === null ? '' : `, up to ${p.transfer_gb.toLocaleString('en-US')} GB of traffic a month`}${p.commands_m === null ? '' : `, up to ${(p.commands_m * 1e6).toLocaleString('en-US')} commands a month`}`);
    }
    lines.push(`- Runs ${h.engine}.${h.place ? ` Prices for ${h.place}.` : ''} Room for data: ${h.room}. Standby: ${h.standby}. Saved to disk: ${h.disk}. When memory is full: ${h.full}.${h.note ? ` ${h.note}.` : ''} Checked ${h.last_verified} at ${h.sources.join(' , ')}`, '');
  }
  const oldRedis = (bundle as unknown as Dataset).redis_extended_support;
  lines.push('## Old Redis OSS Versions on Amazon ElastiCache', '', `The extra charge is ${oldRedis.first_pct}% of the normal price of a node in the first two years and ${oldRedis.third_pct}% in the third.`, '');
  for (const v of oldRedis.versions) lines.push(`- Redis OSS ${v.version}: costs extra from ${v.from}, at the price of the third year from ${v.third}, ends ${v.end}`);
  for (const n of oldRedis.nodes) lines.push(`- ${n.name} (${n.memory_gb} GiB, ${oldRedis.place}): $${n.redis_usd} an hour with Redis OSS, $${n.first_usd} extra, $${n.third_usd} extra in the third year, $${n.valkey_usd} with Valkey`);
  lines.push(`- Checked ${oldRedis.last_verified} at ${oldRedis.sources.join(' , ')}`, '');

  lines.push(`## Support Plans (${all.support_plans.length} vendors)`, '', 'Prices a month in US dollars without tax. The times are goals for a first answer.', '');
  for (const v of (bundle as unknown as Dataset).support_plans) {
    lines.push(`### ${v.name}`, '');
    for (const p of v.plans) lines.push(`- **${p.name}**${p.ended ? ` (ended on ${p.ended})` : ''}: ${planRule(p)}. ${p.answer}.${p.extra ? ` ${p.extra}.` : ''}`);
    lines.push(`- Free: ${v.free} A share is taken from: ${v.counts} ${v.note} Checked ${v.last_verified} at ${v.sources[0]}`, '');
  }
  lines.push(`## Hosts that Include Support (${all.support_included.length} hosts)`, '');
  for (const h of all.support_included) lines.push(`- **${h.name}**: ${h.plan}. ${h.answer}.${h.without ? ` ${h.without}.` : ''}${h.faster ? ` Faster: ${h.faster}.` : ''} Checked ${h.last_verified} at ${h.sources[0]}`);
  lines.push('');

  lines.push(`## AI Coding Tools (${all.coding_plans.length} tools)`, '', 'US prices a month without tax. The amounts of usage of two tools cannot be compared unless they are in dollars.', '');
  for (const t of all.coding_plans) {
    lines.push(`### ${t.name}${t.former ? ` (formerly ${t.former.name})` : ''}`, '');
    for (const p of t.plans) lines.push(`- **${p.name}**: ${planCost(p)}${p.yearly_usd && !p.yearly_only ? `, or ${yearCost(p)} a month if paid by the year` : ''}. ${planIncludes(p)}`);
    if (t.former) lines.push(`- Old ${t.former.name} plans, only for customers who have them: ${t.former.plans.map((p) => `${p.name} ${planPrice(p.monthly_usd)}`).join(', ')}.`);
    lines.push(`- Models: ${t.models}. When the usage is used up: ${t.after}${t.note ? ` ${t.note}` : ''} Checked ${t.last_verified} at ${t.sources[0]}`, '');
  }

  const searches = rankSearches(bundle as unknown as Dataset, { ...SEARCH_EXAMPLES[0].state, who: 0 });
  lines.push(`## Web Search APIs (${all.search_apis.length} products)`, '', 'A month with 10,000 searches of up to 10 results. The tokens of the model that reads them are not in it.', '');
  for (const { api: a, est } of searches) lines.push(`- **${a.name}**${a.kind === 'tool' ? ' (inside the model)' : ''}: $${est!.monthly_usd.toFixed(2)} on ${est!.plan}${est!.formula ? ` (${est!.formula})` : ''}. ${a.returns}. ${a.note} Checked ${a.last_verified} at ${a.sources[0]}`);
  for (const a of all.search_apis.filter((x) => x.closes || x.kind === 'sites')) {
    const est = estimateSearch(a, { searches: SEARCH_EXAMPLES[0].state.searches });
    lines.push(`- **${a.name}** (${a.closes ? `${a.closes <= BUILD_DATE ? 'closed' : 'closes'} on ${a.closes}` : 'only for websites you name'}): ${est ? `$${est.monthly_usd.toFixed(2)}` : 'no plan for so many'}. ${a.returns}. ${a.note} Checked ${a.last_verified} at ${a.sources[0]}`);
  }
  lines.push('');

  lines.push('## AI Agent Tasks', '', `One task at the prices of ${BUILD_DATE}, with every possible hit in the prompt cache. Each call sends the whole conversation again. The token counts are our assumptions. DeepSeek is priced at its peak hours.`, '');
  const { models } = applyScheduledPrices(all, BUILD_DATE);
  for (const { label, state: s } of AGENT_EXAMPLES) {
    lines.push(`- **${label}** (${s.steps} calls, first prompt ${s.start} tokens, each tool result ${s.result}, each reply ${s.output}): ${rankAgents(models, s).map((r) => `${r.model.name} ${rate(r.est.task_usd)}`).join(', ')}`);
  }
  lines.push('');

  const logs = (bundle as unknown as Dataset).log_costs;
  lines.push(`## Log Pricing (${logs.length} entries)`, '');
  for (const l of logs) lines.push(`- **${l.name}**: ${l.summary}${l.kept ? ` Kept: ${l.kept}.` : ''} To pay less: ${l.pay_less} Checked ${l.last_verified} at ${l.sources[0]}`);
  lines.push('');

  const copilot = (bundle as unknown as Dataset).copilot;
  lines.push(`## GitHub Copilot Credits (${copilot.models.length} models)`, '', `1 AI credit = $${copilot.credit_usd}. Tokens are counted at the rates below. Checked ${copilot.last_verified} at ${copilot.sources.models}`, '');
  for (const p of copilot.plans) lines.push(`- **${p.name}**: $${p.price_usd} a month${p.sold_to === 'seat' ? ' for each seat' : ''}, ${p.credits} credits. ${p.note}`.trim());
  for (const r of copilot.reviews) lines.push(`- **${r.name} code review**: $${r.average_usd} on average, usually $${r.low_usd} to $${r.high_usd}, plus GitHub Actions minutes`);
  for (const m of copilot.models) lines.push(`- **${m.name}** in Copilot: $${m.input_per_1m_usd} in / $${m.output_per_1m_usd} out / $${m.cached_input_per_1m_usd} cached per 1M. Plans: ${m.plans.map((id) => copilot.plans.find((p) => p.id === id)!.name.replace('Copilot ', '')).join(', ')}`);
  lines.push('');

  const actions = (bundle as unknown as Dataset).github_actions;
  lines.push(`## GitHub Actions (${actions.runners.length} runners)`, '', `For private repositories. Every job is rounded up to a whole minute. Artifacts beyond the plan cost $${actions.storage_usd_per_gb_month} per GB a month. Checked ${actions.last_verified} at ${actions.sources.rates}`, '');
  for (const p of actions.plans) lines.push(`- **${p.name}**: $${p.included_usd} of runner time a month, ${p.storage_mb} MB of artifacts${p.larger_runners ? ', larger runners available' : ''}`);
  for (const r of actions.runners) lines.push(`- **${r.name}**${r.larger ? (r.name.includes('larger') ? '' : ' (larger runner)') : ` (${r.label})`}: $${r.usd_per_minute} a minute`);
  lines.push('');

  lines.push(`## Spending Limits (${bundle.spend_limits.length} services)`, '', 'Can it stop at your budget?', '');
  for (const l of (bundle as Dataset).spend_limits) {
    const facts = [switchedOn(l), l.still_billed && `Still billed: ${l.still_billed}`, l.delay && `Delay: ${l.delay}`, l.free_plan && `Free plan: ${l.free_plan}`, l.setup && `Where to set it: ${l.setup}`, l.promise && `Attacks and refunds: ${l.promise}`];
    lines.push(`- **${l.name}** (${CONTROL[l.control].label}): ${[l.summary, ...facts].filter(Boolean).map((s) => `${String(s).replace(/\.$/, '')}.`).join(' ')} Checked ${l.last_verified} at ${l.sources[0]}`);
  }
  lines.push('');

  lines.push(`## Startup Credit Programs (${bundle.credits.length})`, '');
  const unchecked = uncheckedSinceLaunch(bundle as Dataset);
  for (const c of bundle.credits) {
    lines.push(`### ${c.name} (\`${c.id}\`, status: ${c.status})`);
    lines.push(`- URL: ${SITE_URL}/credits/${c.id}/ | Official: ${c.official_url} | Verified: ${c.last_verified}`);
    if (c.id === unchecked?.id) lines.push(`- Not rechecked since launch: ${c.provider}'s page blocks our agents. Confirm the amounts and rules there.`);
    lines.push(`- Amounts: Headline $${c.headline_value_usd.toLocaleString('en-US')} | Realistic solo $${c.realistic_solo_value_usd.toLocaleString('en-US')} | Realistic funded $${c.realistic_funded_value_usd.toLocaleString('en-US')} | Expiry: ${c.expiry_months === null ? 'not stated' : `${c.expiry_months} months`}`);
    lines.push(`- Requirements: company=${c.company_requirement}, funding=${c.funding_requirement}, student_or_oss_only=${c.student_or_oss_only}, custom_domain_email=${c.requires_custom_domain_email ?? 'not stated'}, live_website=${c.requires_live_website ?? 'not stated'}`);
    lines.push(`- Note: ${c.field_note}`);
    if (c.exclusions.length > 0) lines.push(`- Exclusions: ${c.exclusions.join(' ')}`);
    if (c.common_rejection_reasons.length > 0) lines.push(`- Common rejections: ${c.common_rejection_reasons.join(' ')}`);
    lines.push('');
  }

  lines.push(`## Corrections and Price Changes (${bundle.updates.length})`, '');
  for (const u of publicUpdates(bundle as Dataset)) {
    lines.push(`- ${u.date} ${UPDATE_LABEL[u.kind]}, ${u.record.name} (\`${u.record_id}\`). Before: ${u.before} Now: ${u.after}`);
  }
  lines.push('');

  lines.push('## Launch Notes', '');
  for (const ch of bundle.changelog) {
    lines.push(`- ${ch.date} (\`${ch.scope}\`): ${ch.note}`);
  }
  lines.push('');

  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
