# TierLedge

Free static site (tierledge.com) that prices developer stacks. Astro site in `web/`, dataset in `data/`,
Rust validator and pricing engine in `crates/`. README.md lists the commands.

The site is run as an autonomous factory. Goals, limits and roles: `factory/CHARTER.md`. Work queue:
`factory/BACKLOG.md`. What each shift built: `factory/LOG.md`. A shift follows the `factory-shift` skill.

## Rules that are easy to break

- **Netlify Free has 300 credits a month, a production deploy costs 15, and at 0 the site is paused.**
  Every merge to `main` that touches `web/` deploys. Batch work: at most 2 production releases a week.
- Never invent or estimate a vendor price. A price, limit or date enters `data/` only from the vendor's own
  page or announcement, and `last_verified` changes only on a record that was really checked.
- When a published price, limit or rule turns out wrong, or a vendor changes one, add an entry to `data/updates.json` in the
  same commit. It feeds `/corrections/` and the RSS feed. `data/changelog.json` holds the launch notes: agents do not edit it.
- Never call the data human-verified. AI agents check it, and `/about/` says so.
- Pricing math lives twice, in `crates/engine/src/pricing.rs` and in `web/src/lib/` (`pricing.ts` for stacks and LLMs, which the
  home page loads, `projectPricing.ts`, and `toolPricing.ts` for the calculators of single pages). Change both,
  and keep `scripts/check-parity.mjs` passing. Pages and rankings call
  `estimateLayer` or `estimateLlm`, never `estimateService` alone: it leaves out the host plan of a bundled service.
- After editing `data/`, re-export `web/src/data/bundle.json` (README, step 2).
- **This repository is public.** Traffic numbers, form submissions, subscriber details and owner to-dos go into the
  shift report in the conversation, never into a file, commit message or pull request.
- No paid services, trackers, cookies, sign-up walls or pay-to-rank.
- Site copy is plain English. Write to the owner in Turkish.

## Before a release

```bash
cargo test --workspace
node scripts/check-parity.mjs
cd web && npm run build && node ../scripts/check-site.mjs
```

`check-site.mjs` fails on dead links, missing or duplicate titles, wrong canonicals, broken JSON-LD, pages
missing from the sitemap, and dollar amounts in the comparison summaries and price cliffs of `llms.txt` that are not in
the dataset. Prices typed elsewhere are not checked. It does not judge layout: look at changed pages at 390 px and 1280 px.
