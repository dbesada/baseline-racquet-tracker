# Baseline — tennis gear finder

Baseline is a Canadian-first tennis gear discovery app for comparing racquets, strings, balls, tennis shoes, and accessories across retailers, with used-market listings, specs, and buying guides.

## Run locally

Requirements: Node.js 22.13 or newer and npm.

```powershell
npm install
npm run dev
```

Use `npm.cmd` instead of `npm` in PowerShell environments where script execution policy blocks npm's PowerShell shim.

`npm run dev` serves the app and its API but does not check prices. Price checks run in the price monitor (`scripts/check-prices.mjs`), which the relay (`scripts/baseline-relay.mjs`) starts when it boots, every 3 hours, and when an admin presses Check prices now; the relay then merges the results into the dashboard. The relay only runs in the deployed container, so under `npm run dev` Check prices now fails: the API answers with a 501 error that says so.

Useful checks:

```powershell
npm run build
npm test
```

Check `package.json` for the complete scripts list. Some catalog refreshes and retailer checks require environment variables; copy `.env.example` to `.env` as the template and keep real credentials in that untracked file or a secret manager.

## Access control

The relay (`scripts/baseline-relay.mjs`) decides who may change settings or start price checks. A request is an admin request only if it comes directly from the local network, or if it arrives through Cloudflare with a valid Cloudflare Access token for this application. Everyone else gets the read-only public preview. To enable admin access through Cloudflare, set `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` on the relay service (see `.env.example` and `deploy/truenas-compose.yml`).

## Tailscale routes

The Android app reaches Baseline through the NAS's Tailscale address, and eBay's account-deletion callback arrives through Tailscale Funnel. These routes are settings inside the TrueNAS Tailscale app, not part of `deploy/truenas-compose.yml`, and they persist across restarts. If the Tailscale app is reinstalled or its state is reset, apply them again from a TrueNAS shell:

```sh
docker exec ix-tailscale-tailscale-1 tailscale serve --bg --https=443 http://127.0.0.1:4600
docker exec ix-tailscale-tailscale-1 tailscale funnel --bg --https=8443 http://127.0.0.1:4602
docker exec ix-tailscale-tailscale-1 tailscale serve status
```

Port 443 is the relay, private to the tailnet. Port 8443 is the eBay callback, public through Funnel.

## Releasing to TrueNAS

The containers run as the unprivileged `node` user (uid 1000), so uid 1000 must own the data folders on the NAS: `/mnt/pool0/apps/baseline/direct-data` and `/mnt/pool0/apps/baseline/direct-wrangler`.

The API's database is kept in `direct-wrangler/state`, so it survives releases. The relay also keeps a copy of the settings in `direct-data/baseline-settings.json` and writes it into the database each time it starts, so a new or reset database gets the saved settings back.

Retailer links go through the relay's `/go/<offer id>` redirect, which sends the visitor to the URL stored for that offer and adds one line to `direct-data/baseline-clicks.jsonl`: time, offer ID, retailer, market, affiliate network, the kind of listing (`racquet`, `sale`, `special`, `used`, `string`, `ball`, `shoe`, `accessory`) and, for racquets, the model key (no IP address or user agent). Older rows without a kind are reported as earlier clicks. Only public-site visits are logged: requests from the admin site and from crawlers or scripts (judged from the user agent, which is not stored) still redirect but are not counted. Rows older than 90 days are removed, and the file stops growing at 5 MB. The market defaults to `CA`; a deployment for another market sets `BASELINE_MARKET` on the relay. The file is new and additive; deleting it only loses click counts. The admin Analytics panel reads it to show clicks per retailer for the last eight weeks (Monday to Sunday, Toronto time), with each retailer's affiliate share; public visitors never receive this report. The same panel (7, 30 or 90 days, compared with the period before) takes buy clicks, clicks by section and the most-clicked racquets from this log, and visits, referring sites, section browsing and beginner-help use from the aggregate counts in `direct-data/baseline-analytics.json` (`scripts/analytics.mjs`): a visit is counted once per browser tab session with the referring site's name only, and every count is a daily total kept for 90 days.

Affiliate links are set per retailer in `config/affiliates/ca.json` (and `us.json` for a U.S. deployment); the relay reads only the file for its own market, at startup, so a change needs a release. Both files ship with no retailers, so every click goes to the plain retailer link. An entry looks like this:

```json
{ "retailer": "Amazon.ca", "market": "CA", "network": "amazon-associates", "enabled": false,
  "hosts": ["www.amazon.ca"], "addParams": { "tag": "your-tag-20" } }
```

`retailer` must match the store name shown on offers, and `hosts` lists the retailer link hostnames the entry applies to. Use `addParams` to add query parameters to the retailer's own link, or `linkTemplate` (an https link containing `{url}`, which becomes the encoded retailer link) for networks that send clicks through their own address. A disabled, invalid or non-matching entry falls back to the plain link; the relay logs a warning for an invalid one, and the tests reject it. Each click row records the entry's `network`, or `null` for a plain link. While at least one entry is enabled, the relay lists those retailers in the dashboard (`affiliateRetailers`) and the site shows a short disclosure line near prices and an "Affiliate disclosure" footer link to `/affiliate-disclosure`; with none enabled, neither appears. Some programmes require their own wording (Amazon Associates, for example), so add it to that page when enabling such an entry.

The release scripts verify the TrueNAS certificate. They connect to `truenas.besada.net`, which resolves to the NAS and is covered by its Let's Encrypt certificate for `*.besada.net`; connecting by IP address fails verification. Set `TRUENAS_HOST` to use another name. Only if the certificate cannot be verified, set `BASELINE_ALLOW_INSECURE_TLS=1` for a single run on a trusted network.

## Project map

- `app/` — application routes, shared UI, data, and server logic.
- `public/` — static assets and product imagery.
- `scripts/` — retailer/catalog maintenance and price-check utilities.
- `tests/` — automated checks.
- `deploy/` — container and TrueNAS deployment configuration.
- `docs/` — project and operations notes.

## Working with AI coding tools

This repository is the shared source of truth. Ask an AI coding tool to connect to GitHub and open `dbesada/baseline-racquet-tracker`, or clone the repository with an authenticated GitHub account. Keep changes on a feature branch and open a pull request for review before merging.

Never commit API keys, browser profiles, personal data, local databases, or deployment secrets. Review `git status` and the diff before pushing.

## Deployment boundary

This repo contains deployment configuration for the owner's TrueNAS environment. Repository access does not authorize deploying, changing live services, or publishing a release; make those changes only when the owner explicitly requests them.

## Price alerts (browser notifications)

A racquet's pop-up has a **Price alert** block: a visitor chooses "when it reaches my target" (with a price) or "on any price drop", and the browser asks for permission to show notifications. The relay handles `/api/push/key` (GET, the public signing key), `/api/push/alert`, `/api/push/remove` and `/api/push/alerts` (POST) in `scripts/price-alerts.mjs`, and after each full price check sends Web Push notifications with the free `web-push` package through the browser makers' push services (no third-party account).

- `direct-data/baseline-price-alerts.json` holds each browser's push endpoint and keys with its alerts (mode, target, last price). Only Google, Mozilla, Apple and Microsoft push endpoints are accepted. No name, email, IP address or user agent is stored. Alerts are deleted when turned off; a subscription is deleted when its push service answers 404/410.
- `direct-data/baseline-push-keys.json` holds the relay's VAPID key pair, created on first use (mode 600). Keep it: replacing it silently breaks existing subscriptions.
- A target alert fires once when the best in-stock price reaches the target and again only after the price has gone back above it. An any-drop alert fires on each drop of the best price.
- iPhone and iPad need Baseline added to the Home Screen first; the Android app's WebView cannot receive web push, so visitors there are told to use their browser.
- `BASELINE_PUSH_SUBJECT` (default `https://baseline-beta.besada.net`) is the contact URL sent to push services.

## Running on Cloudflare (free plans) instead of the NAS

Being built alongside the NAS; the NAS stays the live site until the switch.

- **Site:** `npm run build:static` exports the pages as plain files (`dist/client`). `cloudflare/worker.js` serves them as Workers static assets and answers only `/api/tracker` (the dashboard, streamed from KV), `/api/analytics`, `/go/<offer id>` and `/api/push/*` (D1). Config: `cloudflare/wrangler.jsonc`; tables: `cloudflare/schema.sql`.
- **Price check:** `.github/workflows/cloudflare.yml` runs every 3 hours on GitHub Actions. It restores the last state and the owner's settings from KV, runs `scripts/check-prices.mjs`, builds the dashboard with `scripts/dashboard-build.mjs` (the same code the NAS relay uses) via `scripts/publish-cloudflare.mjs`, uploads it, refreshes the buy links and racquet prices in D1, and sends price alerts (`scripts/send-alerts-cloudflare.mjs`).
- **Deploy:** the same workflow deploys the site on every merge to `main`.
- **Switches:** both jobs stay off until the repository variable `CLOUDFLARE_ACCOUNT_ID` is set. They need the secrets `CLOUDFLARE_API_TOKEN` (Workers Scripts, Workers KV Storage and D1: Edit) and `BASELINE_VAPID_KEYS` (`{"publicKey","privateKey"}` for price alerts). Optional secrets for used listings: `APIFY_TOKEN`, `BROWSERLESS_TOKEN`, `MARKETPLACE_BROWSER_URL`, `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`.
- **Store warning:** `scripts/store-watch.mjs` compares every store's listings with its usual count. When a store has given none (or under 30%) for a day, the job `store-warning` fails once under the store's name, and GitHub emails the owner (Settings → Notifications → Actions must allow failed-workflow emails). It is not repeated until the store has recovered. The admin Analytics panel lists every store without listings.
- **Settings:** the owner's settings are the KV key `settings.json` (same format as `direct-data/baseline-settings.json`). Admin editing on Cloudflare is not built yet.

### Racquet pages and price history (Cloudflare)

- **Racquet pages:** every price check also builds `/tennis-racquets/<name>` for each racquet (`scripts/racquet-pages.mjs`), plus the `/tennis-racquets/` list and `/sitemap.xml`. They use the site's own spec and offer code, bundled with rolldown (`cloudflare/page-data.ts`, `scripts/bundle-page-data.mjs`). Pages are stored in D1 `racquet_pages`; the list and sitemap are stored in KV.
- **Structured data:** a page gets Google Product data only when a store has the racquet. Freshly checked prices come first.
- **Price history:** D1 `price_history` keeps each racquet's lowest freshly checked price per day (Toronto time) for 400 days. It drives the cards' trend bars (`dashboard.history`), the page charts and the pop-up chart (`GET /api/history?model=<key>`).
- **Badges:** "Lowest price in 30 days" appears only once there are 30 days of history. Before that, after a week, it says "lowest since".
- **Photos:** racquet photos stay static files under `/racquets/`. The Worker only runs first for `/tennis-racquets*` and `/sitemap.xml`.
