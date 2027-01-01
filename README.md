# TierLedge

Open-math full-stack cloud, LLM API, and startup credit ledger.
Built with a hybrid **Rust (`engine` + `watcher`) + Astro (strict TypeScript + Vanilla CSS)** architecture.
100% static output (`web/dist`) — **over 230 HTML pages**, zero database, zero paid APIs, zero monthly hosting fee.

## Structure

- `data/services/*.json` — 33 individual infrastructure pricing rule files (1 service = 1 file, incl. Netlify & GitHub Pages).
- `data/storage/*.json` — object storage price lists behind `/storage-pricing/` (1 service = 1 file).
- `data/payments/*.json` — fees of payment services for digital products behind `/payment-fees/` (1 service = 1 file).
- `data/credits/*.json` — 22 verified startup credit programs with headline vs. realistic solo/funded figures.
- `data/models.json` — 18 curated Dec 2026 LLM API pricing definitions (incl. long-context cliffs, vendor-announced `scheduled_price` changes & cheaper-tier swap links).
- `data/older_models.json` — LLM models a newer one replaced and that the vendor still serves. Each names the current model to weigh it against (`successor_id`); rankings and the simulator leave them out.
- `data/closing_models.json` — Closing speech, image and other models whose price we do not track, with their shutdown dates. The date of a tracked model is in its own record (`shutdown`). Behind `/llm/shutdown-dates/`.
- `data/coming_changes.json` — Price changes, ending offers and product shutdowns that vendors have announced, with the day, the old and the new price and who they touch. Behind `/price-changes/` and the calendars in `/calendar/`, which add the closing models from the records above. The validator refuses a `scheduled_price` that is not on this list. Records stay after their day, because people subscribe to the calendars; the page itself drops them after 60 days.
- `data/spend_limits.json` — Whether each vendor stops at a budget you set, only sends an email, or keeps billing, with the vendor pages it comes from.
- `data/project_rules.json` — How each host and database charges for more than one project, behind `/side-projects/`.
- `data/presets.json` — 3 one-click starter stacks.
- `data/updates.json` — Public corrections and vendor price changes: date, record, old value, new value. Shown on `/corrections/` and in `/changelog.xml`. `record_id` is the plain id of a service, storage or payment service, model or credit program, and `set:id` for the records of one calculator (`transcription:openai-gpt-transcribe`, `spend_limits:vercel`). `copilot` and `github_actions` stand for their whole file.
- `data/changelog.json` — Notes on the first data set of December 20, 2026.
- `crates/engine/` — Strict `#[serde(deny_unknown_fields)]` schema validator, pure pricing/cliff/swap engine, credit evaluator, CLI, and golden tests.
- `crates/watcher/` — Polite price-line watcher (persisted via GitHub Actions cache), RSS/Atom policy keyword scanner, dynamic UTC freshness checker.
- `data/copilot.json` — GitHub Copilot plans, credits, model rates and code review costs, behind `/github-copilot-credits/`.
- `data/github_actions.json` — What each GitHub plan includes for Actions, the price of every runner and of artifact storage, behind `/github-actions-pricing/`.
- `data/log_costs.json` — What hosts, databases, Sentry and PostHog charge for logs and errors, behind `/log-pricing/`.
- `data/transcription.json` — What speech-to-text models charge for a minute of audio and what their transcripts contain, behind `/speech-to-text-pricing/`.
- `data/text_to_speech.json` — What text-to-speech models charge for a million characters or a minute of audio, behind `/text-to-speech-pricing/`.
- `data/image_generation.json` — What image models charge for one picture at each quality and size, behind `/image-generation-pricing/`.
- `data/open_models.json`, `data/model_hosts.json` — Models that several companies run (Kimi, GLM, gpt-oss and others), and what each of these hosts charges for them, behind `/open-model-pricing/` and its page for each family.
- `data/job_services.json` and `data/cron_services.json` — Queues, workflow engines and cron services, behind `/background-job-pricing/`.
- `data/kubernetes_hosts.json` — What a managed Kubernetes cluster costs on each host, its nodes and the dates of its versions, behind `/kubernetes-pricing/`.
- `data/redis_hosts.json` and `data/redis_extended_support.json` — What a managed Redis or Valkey costs on each host and what Amazon ElastiCache charges for old Redis versions, behind `/redis-pricing/`.
- `data/old_versions.json` and `data/old_version_hosts.json` — What managed databases charge for PostgreSQL and MySQL versions past their end of life, from which day, and what hosts without such a charge do, behind `/database-extended-support/`.
- `data/support_plans.json` and `data/support_included.json` — What support plans of clouds cost for a bill, and which plans of smaller hosts include support, behind `/cloud-support-pricing/`.
- `data/coding_plans.json` — Plans of AI coding tools such as Claude Code, Codex and Grok Build (formerly Cursor), behind `/ai-coding-pricing/`.
- `data/embeddings.json`, `data/vector_stores.json` — What embedding models charge for text, and what vector databases bill for keeping and searching the vectors, behind `/embedding-pricing/` and `/vector-database-pricing/`.
- `data/sandboxes.json` — What vendors charge for temporary machines in which AI agents run code, behind `/sandbox-pricing/`.
- `data/search_apis.json` — What a web search costs from your code or inside a model API, behind `/search-api-pricing/`.
- `data/server_lists.json` — The servers of a vendor with their price in each region, behind `/vps-pricing/`. Hetzner Cloud and DigitalOcean Droplets are also on `/services/hetzner/` and `/services/digitalocean/`; Vultr, Linode, Amazon Lightsail and OVHcloud have a page under `/vps-pricing/`.
- `data/app_hosts.json` — What a container or server costs by memory, with plan fees, traffic and team limits, behind `/hosting-pricing/`.
- `scripts/scan-dates.mjs` — Reads every vendor page named in the dataset and prints the sentences with a coming date, to find announcements that `data/coming_changes.json` does not have.
- `web/` — Static Astro site with Vanilla CSS editorial datasheet styling, a list of all calculators with short answers (`/calculators/`, from `web/src/lib/calculators.ts`), LLM price calculator and model pages (`/llm/`), shutdown dates of LLM models (`/llm/shutdown-dates/`), open models by host (`/open-model-pricing/`, from `web/src/lib/openModels.ts`), free-tier table (`/free-tiers/`), traffic costs by host (`/bandwidth/`), virtual servers by memory and place with a list for each vendor (`/vps-pricing/`, from `web/src/lib/serverPrices.ts`), spending limits (`/spending-limits/`), the cost of several projects (`/side-projects/`), GitHub Copilot credits (`/github-copilot-credits/`), GitHub Actions costs (`/github-actions-pricing/`), speech-to-text prices (`/speech-to-text-pricing/`), text-to-speech prices (`/text-to-speech-pricing/`), image generation prices (`/image-generation-pricing/`), the cost of a managed database (`/postgres-pricing/`, no data of its own: `web/src/lib/databasePrices.ts` prices the databases in `data/services/`), the cost of sending email (`/email-pricing/`, from `web/src/lib/emailPrices.ts`), the cost of user sign-in (`/auth-pricing/`, no data of its own: `web/src/lib/authPrices.ts` prices the auth services in `data/services/`), AI agent tasks (`/ai-agent-cost/`, no data of its own: `web/src/lib/agents.ts` prices `data/models.json`), log prices (`/log-pricing/`), coming price changes with calendar files (`/price-changes/`, `/calendar/*.ics`), payment fees (`/payment-fees/`), generated datasheets (`/services/[id]/`, `/credits/[id]/`, `/compare/[slug]/`, `/alternatives/[id]/`), Schema.org JSON-LD, a 1200×630 share image for every page (`/og/`, contents in `web/src/lib/shareCards.ts`), who runs the site and who checks the prices (`/about/`), a public list of corrections (`/corrections/`), and machine-readable endpoints (`/sitemap.xml`, `/changelog.xml`, `/llms.txt`, `/llms-full.txt`, `/data/tierledge-dataset.json`).
- `scripts/check-servers.mjs` — Compares `data/server_lists.json` with the vendors' own pages and price APIs, OVHcloud's stock included, and prints every difference.
- `scripts/check-parity.mjs` — Asserts penny-for-penny parity between the Rust engine and browser TypeScript mirror.
- `scripts/check-site.mjs` — Release gate for the built site: dead links, titles, canonicals, JSON-LD, sitemap coverage, parts that stay empty without scripts, share images whose amounts are not on their page, prices quoted in comparison summaries and price cliffs, and the site search (where its results lead, their prices, and what common questions find).
- `scripts/indexnow.mjs` — Tells IndexNow search engines about changed pages after a release (free, no account).
- `factory/` — Charter, work queue and log of the autonomous factory that maintains the site; its agents are in `.claude/`.
- `netlify.toml` — Zero-cost Netlify static deployment & security headers config.
- `docs/launch-playbook.md` — Practical `$0` deploy guide, SEO/GEO checklist, Netlify Free cap warning, 30-day validation targets, and launch drafts.

## License of the data

The price data in `data/` is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): free to reuse with credit and a link to tierledge.com ([terms](data/LICENSE.md)).

## Domain & Repo Configuration (Single Source)

Before publishing under your own domain and GitHub repo, update these 3 files:
1. `web/src/lib/siteConfig.ts` (`SITE_URL`, `GITHUB_REPO`)
2. `web/astro.config.mjs` (`site`)
3. `web/public/robots.txt` (`Sitemap` & `llms.txt` URLs)

## Common Commands

```bash
# 1. Test Rust crates
cargo test --workspace

# 2. Validate dataset & export browser bundle
cargo run -p tierledge-engine -- validate --data data
cargo run -p tierledge-engine -- export --data data --out web/src/data/bundle.json

# 3. Check data freshness (>30 days stale warning)
cargo run -p tierledge-watcher -- freshness --data data --max-age-days 30

# 4. Run Rust vs TypeScript parity tests
node scripts/check-parity.mjs

# 5. Build static site (outputs web/dist)
cd web && npm run build

# 6. Check the built site before a release
node scripts/check-site.mjs
```

## Zero-Cost Deployment

- **Netlify Free (Primary):** Connect the repo (reads `netlify.toml` automatically) or drag-and-drop `web/dist` in Netlify Drop. Note: new Netlify Free accounts cap at 300 credits/mo (~15 GB bandwidth, 15 credits/deploy) and pause sites at 0.
- **Cloudflare Pages Free (Fallback for high traffic spikes):** Same `web/dist` build (`cd web && npm run build`, output `web/dist`), unlimited static bandwidth, zero commercial restriction.

## Disclaimer

Figures are informational snapshots verified on the dates recorded in each JSON file. Always confirm final pricing and credit terms on the vendor's official page.
