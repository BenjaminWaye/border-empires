# Deploys

Status: canonical runbook

Read this before any deploy, Hetzner or Vercel CLI work. AGENTS.md links here.

<!-- ci-smoke-test: harmless doc touch to exercise the develop PR + staging auto-deploy flow end to end; safe to remove this line in a later edit. -->

## Current client hosting (Hetzner)

The static client runs beside each existing backend, served by Caddy from
`/srv/border-empires/client/current`. This removes Vercel billing and availability
from game access. Both API origins serve the game:

- Production: <https://api.borderempires.com/>
- Staging: <https://api-staging.borderempires.com/>

CI uses the existing restricted Hetzner SSH key to stream a static archive with
`client <sha>` after backend health verification. `deploy/bin/publish-client`
rejects incomplete builds, SHA mismatches, links and unsafe archive paths, then
switches the current symlink atomically. It retains three releases; `ssh deploy@host
client-rollback` restores the previous client. Publishing does not restart the
simulation or read/copy its secrets. Public Firebase settings and the WebSocket
URL are baked into the Vite build. Firebase authorized domains include both API
hostnames; these use the existing firebaseapp.com OAuth handler fallback.

For a client-only release from the environment's intended commit, run
`pnpm deploy:client:hetzner staging` or `pnpm deploy:client:hetzner production`.
Set `BE_CLIENT_SSH_TARGET` for a configured SSH alias (CI uses `hetzner-target`).
Use green CI on `develop`/`main` for full releases (the old Fly-based
`deploy:*:all` scripts were deleted along with the Fly apps on 2026-11-02).

Existing hosts need the updated `/opt/border-empires/bin/deploy` and
`/opt/border-empires/publish-client` installed once, plus a deploy-owned
`/srv/border-empires/client` directory. Copy `compose.yml` and `Caddyfile`, set
`BE_CLIENT_HOSTNAME` in `.env`, validate Caddy, then recreate **only** Caddy with
`docker compose up -d --no-deps caddy` to add the client volume. Both live hosts
were provisioned on 2026-10-20. Do not rerun bootstrap on existing hosts.

On 2026-10-20, Namecheap CNAMEs were changed from Vercel to
`play` → `api.borderempires.com.` and `staging` →
`api-staging.borderempires.com.`. Caddy accepts those hostnames and obtains HTTPS
certificates once DNS points here. During DNS propagation, use the API-origin
links above. No backend DNS changes are required. Existing sessions on the old origin require signing in again on
the new origin; the same registered identity retains its empire.

Hashed `/assets/*` files cache for one year; unversioned audio/models/textures
cache for one hour; HTML revalidates and the build marker is never cached.
`/admin` serves the admin page while `/admin/*` JSON stays on the gateway;
Firebase auth proxies are preserved. `/r/:code` and `/rally/new` load the game,
including rally invite handling, but personalized social preview metadata from
the old Vercel edge function is not yet reproduced on this static host.
Vercel Git auto-deploys are disabled in `vercel.json`; the old project remains
available for historical rollback, and Hetzner workflows skip its deploy steps.

## Branch flow (GitHub Actions)

- `develop` is the default branch and the base for all feature PRs. Every push to `develop` runs `.github/workflows/ci.yml` (lint, `check:file-lines`, build, test); on green, `.github/workflows/deploy-staging.yml` deploys automatically to staging.
- `main` is production-ready code, only moved by PR from `develop` (or a hotfix branch). Every push to `main` runs CI, then `.github/workflows/deploy-prod.yml` runs the prod-shape gate unattended and, on a pass, deploys to production.
- After a production deploy, the `android-internal` job in the same workflow rebuilds the Android app from the deployed commit and publishes it to the Play internal testing track (skipped with a warning until its secrets exist; see `docs/agents/mobile-apps.md` "Automatic Android builds"). iOS is not built by Actions.
- Hetzner Actions publish both the backend and the client. The Vercel commands below describe historical rollback infrastructure only; use the current client-hosting procedure above.
- A push to `develop`/`main` directly (not via PR) is blocked by branch protection; land changes through a PR.

## Stack targets (critical)

- **Staging** (`https://staging.borderempires.com`, backend `api-staging.borderempires.com` on a Hetzner CX23 in Nuremberg) runs the **combined rewrite stack**: `apps/realtime-gateway` + `apps/simulation` in one process, built by `Dockerfile.combined` with env from `deploy/env/staging.env`.
- **Production** (`https://play.borderempires.com`, backend `api.borderempires.com` on a Hetzner CX23 in Nuremberg since 2026-10-02) runs the **combined rewrite stack**: `apps/realtime-gateway` + `apps/simulation` in one process, built by `Dockerfile.combined` with env from `deploy/env/production.env`.
- The old Fly apps (`border-empires-combined`, `border-empires-combined-staging`, `border-empires-log-shipper`) were destroyed on 2026-11-02, volumes included. There is no Fly rollback.
- "Deploy to staging" = deploying the rewrite stack. This now happens automatically on every push to `develop` via `.github/workflows/deploy-staging.yml`. For a manual/ad-hoc run, re-run the `Deploy staging` workflow run for the target commit (`gh run rerun <run-id>`). Piecemeal split gateway/simulation staging deploys are obsolete.
- Staging deploys hold client publication until `scripts/verify-staging-realtime.mjs` has checked `/health` and a WebSocket upgrade for ten minutes, then used a reusable Firebase anonymous probe account to verify AUTH reaches INIT and the gateway remains healthy. CI gets its refresh token from `STAGING_ANON_PROBE_REFRESH_TOKEN`; manual runs without that token create a temporary Firebase account and delete it afterward (a staging game profile may remain). The initial health check can pass before a later watchdog kill; `/healthz` always returns HTTP 200 even if the simulation is disconnected, so deploy health checks use `/health`. If the soak fails, inspect `scripts/ops/backend-logs.sh staging` and the bounded `/data/.death-forensics.json.history.json` before trying a new deployment. The workflow fails without publishing the new client; recover the backend from the last known healthy release after checking database compatibility.
- `auth/admin-restricted-operation` from Play Now means Firebase anonymous sign-in is disabled for the `border-empires` Firebase project; restarting the backend will not fix it. The deployment guest probe catches that configuration drift. A separate AUTH-to-INIT stall can come from the gateway's synchronous SQLite connection contending with simulation writes. Runtime gateway DB connections use 100 ms lock waits and async retries for identity/profile operations; schema setup retains the longer wait before traffic starts. This avoids blocking the gateway event loop without raising server CPU or memory allocations.
- "Deploy to production" = deploying the combined rewrite stack plus the prod client. This now happens automatically on every push to `main` via `.github/workflows/deploy-prod.yml` (which runs the prod-shape gate itself before deploying). For a manual/ad-hoc run, re-run the `Deploy production` workflow run for the target commit (`gh run rerun <run-id>`); it re-runs the gate, tags the release, updates `origin/production`, and publishes the client.
- When a user says "deploy" without naming an environment, treat that as **staging by default**. Do not assume production unless the user explicitly says `production`, `prod`, or otherwise makes it unambiguous.
- For an emergency production rollback, use `ssh deploy@host rollback` (below) rather than skipping the prod-shape gate.

## Per-environment world size

- `WORLD_WIDTH` / `WORLD_HEIGHT` (standard size 640x320, `packages/shared/src/world-size.ts`) are read from env. Staging explicitly sets the standard 640x320 size in `deploy/env/staging.env`; production uses the defaults. (`WATCHTOWERS_ENABLED` is gone: world-generated Watchtower sites were removed on 2026-12-23, and a persisted worldgen baseline or snapshot that still has them drops them on load, see `apps/simulation/src/retired-tile-fields/`.)
- `SIMULATION_MAP_STYLE` is pinned to `continents` in both `deploy/env/*.env` files. Do not also set it in `/etc/border-empires/secrets.env`: that file is loaded after `env/<env>.env` and overrides it. A stale `islands` value copied there from the old Fly staging secret made staging seasons look like sparse archipelagos instead of the continents worldgen.
- The client bundle bakes the size in at build time (`packages/client/vite.config.ts` `define`). `scripts/deploy-client-staging.mjs` builds with 640x320 unless `WORLD_WIDTH`/`WORLD_HEIGHT` are set. Server and client must match or tile coordinates break.
- A size change only shows up after a forced season rollover (below), because a restart reloads the persisted season.
- `GET /admin/world` (read-only admin auth, e.g. `X-Admin-Github-Token: $(gh auth token)`) reports the configured size, the size the current season was generated at, the AI count and `sizeStatus`: `match`, `rollover_pending` (new size deployed, old season still running), or `unknown` (season created before seasons were stamped with their size). `season.victory` lists each win path's leader, 0..1 progress, `conditionMet` and `holdRemainingSeconds` (the 24h hold resets whenever the leader changes or the condition lapses).

## Hosted sector mode (staging only, from 2026-12-07; not in production)

**On staging** (owner decision 2026-12-07: staging only, Stripe test mode, production untouched). The hosting service ships in the same image (`Dockerfile.combined` builds `apps/sector-control`) and runs as the compose service `hosting` (profile `hosting`) only where `/etc/border-empires/host.conf` has `HOSTING_ENABLED=1`. `deploy/bin/deploy` then fetches `deploy/env/<env>-hosting.env`, starts the profile and points Caddy's `/hosting/*` at it; without the flag `/hosting/*` goes to the app (404). The deploy script refuses `HOSTING_ENABLED=1` in production. The staging web client is built with `VITE_HOSTED_SECTORS=1` and `VITE_WEB_SHOP=1` (`scripts/deploy-client-hetzner.mjs`); the production build forces both off. Sector servers are created from the staging release (`HOSTING_SECTOR_RELEASE_URL` in `deploy/env/staging-hosting.env`). The deploy health check still watches only the app; check the hosting service with `curl https://api-staging.borderempires.com/hosting/health`.

One-time owner setup on the staging server (as root, in this order; never paste keys into chat):

1. `deploy/bin/deploy` reads the new flag, so update the installed copy once: `curl -fsSL https://raw.githubusercontent.com/BenjaminWaye/border-empires/develop/deploy/bin/deploy -o /opt/border-empires/bin/deploy && chmod 755 /opt/border-empires/bin/deploy`.
2. Data directory for the hosting database: `install -d -o 10001 -g 10001 -m 750 /srv/border-empires/hosting`.
3. A ticket key and a sector admin secret, generated on the server: `docker run --rm node:22-alpine node -e 'const c=require("crypto");console.log("HOSTING_TICKET_PRIVATE_KEY="+c.generateKeyPairSync("ed25519").privateKey.export({type:"pkcs8",format:"der"}).toString("base64"));console.log("HOSTING_SECTOR_ADMIN_SECRET="+c.randomBytes(32).toString("hex"))' >> /etc/border-empires/hosting-secrets.env`. Only once: a second run appends a second key, the last line wins, and the gateway's public key (next line) no longer matches.
   Then put the key's public half in `deploy/env/staging.env` as `HOSTED_GALAXY_CREDIT_PUBLIC_KEY` (the gateway checks web-shop grants and galaxy credits with it; it is not a secret): `grep '^HOSTING_TICKET_PRIVATE_KEY=' /etc/border-empires/hosting-secrets.env | tail -1 | cut -d= -f2- | base64 -d | openssl pkey -inform DER -pubout -outform DER | base64 -w0`. If the ticket key ever changes, update it in the same deploy: with a mismatch every grant is refused (`hosted_cosmetic_grant_rejected`, `bad_signature` in the gateway log) and paid orders are refunded after 24 hours.
4. In the Stripe dashboard **in test mode**: Developers → API keys → the secret key (`sk_test_...`); Developers → Webhooks → add endpoint `https://api-staging.borderempires.com/hosting/payment-webhook` with the events in `STRIPE_WEBHOOK_EVENTS` (`apps/sector-control/src/providers/stripe/stripe-webhook.ts`), and reveal its signing secret (`whsec_...`).
5. The Hetzner token of the hosted-sectors project (Hetzner console → that project → Security → API tokens, read & write).
6. Add to `/etc/border-empires/hosting-secrets.env` (one per line, `chmod 600`, owned by `deploy`: `docker compose` reads it as that user, and `deploy/bin/deploy` stops if it cannot): `STRIPE_SECRET_KEY=sk_test_...`, `STRIPE_WEBHOOK_SECRET=whsec_...`, `HETZNER_API_TOKEN=...`, and for player emails (the web shop sells only with them) `HOSTING_EMAIL_RESEND_API_KEY=re_...`.
7. Add `HOSTING_ENABLED=1` to `/etc/border-empires/host.conf`, then redeploy the current release: `/opt/border-empires/bin/deploy $(cat /srv/border-empires/client/current/__build_sha.txt)` or re-run the latest `Deploy staging` workflow.

To switch it off: remove `HOSTING_ENABLED=1` from `host.conf` and redeploy; the hosting database stays in `/srv/border-empires/hosting`. Any sector servers still running keep running (and costing) until deleted in the hosting service or the Hetzner console.

### Background

A hosted sector is a private, paid Sector Contest on its own server; the design is in `docs/hosted-sectors-plan.md` (PR #2952 until merged). Nothing creates such a server yet. The game server side exists:

- `HOSTED_SECTOR_ID` turns the mode on. Unset, the server is an ordinary public one. With it set, `HOSTED_SECTOR_TICKET_PUBLIC_KEY` is required (base64 of an Ed25519 SPKI key) and the gateway refuses to boot without it.
- **Members only.** The WebSocket `AUTH` message must carry `sectorTicket`: a token signed by the hosting service for this sector and this account (`apps/realtime-gateway/src/hosted-sector/hosted-sector-ticket.ts`). Anyone else gets `SECTOR_TICKET_REJECTED` (a bad sign-in still gets `AUTH_FAIL`). A ticket must say when it was issued and may be at most 15 minutes old. Signed-in HTTP routes answer 401 until the account has entered through the WebSocket once. Routes without sign-in, such as `/hq/summary`, stay readable by anyone who has the address. The server keeps no member list and makes no call to the hosting service at login. A public key that cannot be read stops the server from starting.
- **One contest.** "Commit to the next contest" is refused, the 15-second start check never fires, and `POST /admin/season/start-next` answers 409, with or without `force`.
- `deploy/env/hosted.env` is the shared non-secret env for these servers (standard sector: 60 AI Houses, 40 human places). `bootstrap-server.sh` and `deploy/bin/deploy` accept `BE_ENV=hosted`: no SSH key is installed, SSH is switched off and port 22 stays closed, and Caddy serves only the sector's own name.
- **Creating sector servers** (`HOSTING_SERVER_PROVIDER=hetzner` in the hosting service): one CX23 per sector in the Hetzner project the token (`HETZNER_API_TOKEN`) belongs to, which must hold hosted sectors only. Its cloud-init (`apps/sector-control/src/providers/hetzner/sector-cloud-init.ts`) fetches the deploy scripts at the release production runs (`HOSTING_SECTOR_RELEASE_URL`, default `https://api.borderempires.com/__build_sha.txt`), bootstraps with `BE_ENV=hosted`, writes the sector's settings (id, ticket public key, admin token, map style and size, AI count, human places, no guest seats) to `/etc/border-empires/secrets.env`, and deploys. The server is named and labelled with the sector id (`be-sector=<id>`), so a repeated request finds it instead of making a second one; `<sector id>.borderempires-sectors.com` (the id already starts with `s-`) is set in the Hetzner DNS zone. `HOSTING_SECTOR_DNS_ZONE` may only be `borderempires-sectors.com` (`HOSTED_SECTOR_DNS_ZONE` in `packages/shared`), the one zone the web client connects to. Each sector's admin token is derived from `HOSTING_SECTOR_ADMIN_SECRET` (32+ characters) and the sector id, and the hosting service uses it for `GET /admin/hosted/status`, which reports the last human visit from the player funnel. Whether the contest has ended comes from the public `/hq/summary`. The hosting service runs in production only with both real providers. The domain `borderempires-sectors.com` is registered at Namecheap with Hetzner's nameservers, and its zone is in the hosted-sectors Hetzner project (done 2026-11-25). Until Let's Encrypt wildcard support lands, each sector server gets its own certificate, so at most 50 sectors can be created a week (plan §11). The first two test servers (2026-11-25 and 2026-11-27, each deleted the same day) never served; on both, CPU and network went quiet a minute or two after boot. A third (2026-11-27) was opened in the Hetzner web console, and its `/var/log/cloud-init-output.log` showed setup stopping at `adduser deploy`: the root password Hetzner sets on a server created without an SSH key (every sector server) is already expired ("You are required to change your password immediately (administrator enforced)"), so PAM account checks for root fail, and `adduser` runs `chfn`, which makes one. The first two servers most likely stopped at the same step, though no log of theirs was read; the SSH reload that was blamed first comes after it. The fix has two parts that reach sector servers differently: the cloud-init (`sector-cloud-init.ts`, live as soon as the hosting service runs it) clears root's password expiry with `chage` before anything else and runs the deploy with `runuser`, not `sudo`; `bootstrap-server.sh` creates the user with `useradd`, not `adduser`, but it is fetched at the release production runs (`HOSTING_SECTOR_RELEASE_URL`), so that part arrives only with a production release. Either part is enough on its own for this failure (`sector-cloud-init.test.ts`, `scripts/ops/bootstrap-server-user.test.mjs`). The SSH change made first (a hosted server switches SSH off and skips fail2ban) is kept. To read a failing sector server's log, log in as root in the Hetzner web console with the password Hetzner emails, and read `/var/log/cloud-init-output.log`. A fourth test server (2026-11-27, deleted the same day), set up by the merged cloud-init on the staging release `1c4aa531`, was the first to come all the way up: healthy about 4 minutes after creation, the simulation connected, `/hq/summary` answering, and `/admin/hosted/status` refusing a request without a token and answering with the sector's admin token. That test went through the hosting service's Hetzner provider directly, not a purchase; the full staging rehearsal is still plan §15 step 6.
- `apps/sector-control` is the hosting service that will sell and run these sectors: orders, members, invite links, membership tickets, and a reconciler that creates servers, retries, refunds and tears down. It runs on staging as above, or locally (`pnpm --filter @border-empires/sector-control dev`, with `HOSTING_SQLITE_PATH` and `HOSTING_TICKET_PRIVATE_KEY` set; `GET /hosting/health` reports its state). It uses fake providers by default, and refuses to start with `NODE_ENV=production` unless both providers are real (Stripe test mode and Hetzner). Payment is the fake by default; `HOSTING_PAYMENT_PROVIDER=stripe-test` uses Stripe Checkout in test mode and needs `STRIPE_SECRET_KEY` (a test key: live keys are refused, and the service asks Stripe at boot and stops on a live-mode key), `STRIPE_WEBHOOK_SECRET` (the endpoint's signing secret) and `HOSTING_RETURN_ORIGIN` (where players return after paying). Subscribe the Stripe webhook endpoint (`POST /hosting/payment-webhook`) to the events in `STRIPE_WEBHOOK_EVENTS` (`apps/sector-control/src/providers/stripe/stripe-webhook.ts`). A withdrawal is made by the player: `GET /hosting/sectors/:id/withdrawal` quotes it (price less one thirtieth per started day open), `POST` with `{ "confirm": true, "purchaseKey" }` (the key the quote returned) records it, closes the purchase at once (the whole sector, or only that share, whose owner leaves the sector) and sends the partial refund; a refund Stripe does not accept is retried by the reconciler, and the Stripe provider finds an earlier withdrawal refund by its metadata and never refunds more than is left. Any other refund is issued by hand in the Stripe dashboard. Its `charge.refunded` event closes the sector only when the whole payment has been refunded; a partial refund (goodwill for an outage) keeps it running and alerts the owner. A payment dispute (`charge.dispute.created`) leaves the sector as it is, alerts the owner, and pauses that account's purchases (`PURCHASES_PAUSED`) until `charge.dispute.closed`. **Split funding:** `POST /hosting/funding-bars` opens a bar (state `funding`, 72-hour deadline) and `POST /hosting/sectors/:id/contributions` pledges a share (at least USD 5, never more than is left). Each share is a Checkout Session with `capture_method=manual`, so the card is only held; the reconciler captures the holds once the bar is full (in the order they were placed; the share that crosses the price is charged only the part still needed, and every other hold and open checkout is released; only holds placed before the deadline count) and moves the sector to `creating`, or releases every hold and refunds anything captured at the deadline. A refund of one share (`charge.refunded` on a payment whose metadata names a `contributionId`) leaves the sector running and alerts the owner. Node's built-in fetch ignores `HTTPS_PROXY` unless `NODE_USE_ENV_PROXY=1` is set, which matters behind an outbound proxy. Sales are off unless `HOSTING_SALES_ENABLED=1`. A hosted sector has no time limit; one that no human has visited for 7 days is closed, no sooner than 2 days after its members' warning was delivered (it waits up to 7 days while the email provider fails; with emails off it closes 2 days after the warning was written, and the owner is told it closed unwarned). A sector's results are read from `/hq/summary` and saved (`hosted_results`, `hosted_result_players`) when its contest is crowned, and again before a sector that opened loses its server if no crowned copy exists (an unfinished copy is replaced, a crowned one never; score history is not kept). A server whose results cannot be read is kept for up to 3 days (`results_export_failed` when this starts), then deleted without them (`results_export_abandoned`). **Galaxy credit** (with `HOSTING_GALAXY_CREDIT_URL` set): after each reconciler pass the crowning of every open sector that ended (or was refunded after it ended) is read from its server's `GET /admin/hosted/crowning`, signed with the ticket key and posted to the main gateway until it is accepted (`galaxy_credit_failed` once when this starts failing). While a credit is outstanding the server is kept for up to 3 days past the look-around (`GALAXY_CREDIT_GRACE_MS`), then deleted without it (`galaxy_credit_abandoned`); a server whose build has no crowning route (a bare 404) is given up at once with the same alert and deleted on the normal schedule. **Player emails** (order confirmation with the Terms of Sale attached, sector ready, idle warning, withdrawal acknowledgement; `apps/sector-control/src/hosting-email/`) are written to an outbox in the hosting database and sent by the reconciler through Resend. Without `HOSTING_EMAIL_RESEND_API_KEY` they wait in the outbox; with it, `HOSTING_EMAIL_REPLY_TO` (a monitored inbox: the emails invite replies, including withdrawals) and `HOSTING_APP_URL` (or `HOSTING_RETURN_ORIGIN`) are required. `HOSTING_EMAIL_FROM` defaults to `Border Empires <hosting@borderempires.com>`. The Terms attached are read at start from `HOSTING_TERMS_HTML_PATH`, by default `docs/legal-drafts/purchase-terms.html` found above the service, and must name `HOSTED_SECTOR_TERMS_VERSION` in their `terms-version` meta tag; with a Resend key, a missing or mismatched file stops the start. `HOSTING_EMAIL_REPLY_TO` should be the address the Terms give for withdrawals. An email that cannot be sent is retried for about a day (a refusal such as an invalid address at once), then given up with an `email_failed` alert. The ticket format and the map sizes on offer are shared in `packages/shared/src/hosted-sector/hosted-sector-contract.ts`.
- **Web shop for cosmetics** (plan step 8e, `apps/sector-control/src/cosmetic-shop/`): `GET /hosting/shop` (sales state and the account's orders) and `POST /hosting/shop/orders` (`{ productId, consent }`, answers with the Stripe Checkout URL). It sells only when `HOSTING_SALES_ENABLED=1`, `HOSTING_GATEWAY_URL` (the main game gateway's origin, https or a local http address) is set, and confirmation emails can be sent with the current Terms attached: the reconciler hands a paid bundle over through the gateway's `POST /cosmetic-grants`, and only after the order's confirmation email has been sent (Terms of Sale 7a). Grants and take-backs are signed with the ticket key, so the main gateway must have `HOSTED_GALAXY_CREDIT_PUBLIC_KEY` set; the hosting service holds no gateway admin token (`HOSTING_GATEWAY_ADMIN_TOKEN` is refused). The gateway gives the bundle to the player id the buyer's uid is bound to, and a refund takes back only what that order granted. Before every new order the hosting service asks the gateway's `POST /cosmetic-ownership` (a read-only question signed with the same key) what the account already owns: an owned look is refused, a set charges only its missing pieces, and if the gateway cannot answer the order is refused with nothing charged (alert `cosmetic_ownership_unknown`). An order still not handed over 24 hours after payment is refunded (`cosmetic_refunded_undelivered`). For a local run without Resend, `HOSTING_EMAIL_LOG=1` writes emails to the log and counts them as sent; it is refused with `NODE_ENV=production` or alongside a Resend key. Payments carry `cosmeticOrderId` in their metadata, so the shared webhook needs no new events. Alerts: `cosmetic_payment_unknown`, `cosmetic_ownership_unknown`, `cosmetic_delivery_failing`, `cosmetic_refunded_undelivered`, `cosmetic_revoke_failing`, `cosmetic_status_failing`. The client shop (Settings → Account → Shop) is off unless the client is built with `VITE_WEB_SHOP=1` (staging web builds are), and never on in the apps.
- The web client can list an account's sectors, enter one and accept an invite link (`/h/<code>`), in `packages/client/src/client-hosted-sectors/`. It is off unless the client is built with `VITE_HOSTED_SECTORS=1`, which only the staging build sets, and it is never on in the apps. Entering a sector reloads the page as `/?sector=<id>`: only the game socket goes to the sector's server (which must be under `.borderempires-sectors.com`), and every HTTP call stays on the main API. This build can play only sectors of its own map size.
- Final results need no new endpoint: the public `GET /hq/summary` of an ended contest already carries the winner, the full standings, House Charges and records.

## Season rollover (new map, map size, AI count, worldgen)

Worldgen code, `SIMULATION_MAP_STYLE`, `WORLD_WIDTH`/`WORLD_HEIGHT` and `SIMULATION_AI_PLAYER_COUNT` only take effect for a **new** season. A deploy or restart reloads the persisted season unchanged. Learned on 2026-10-02 (PR #2208, staging 320x160 / 20 AI):

1. **Merge, then wait for the whole `Deploy staging` run**, not just CI. Check that the `Deploy client to Hetzner` step ran. If the soak/verify step fails, the server is deployed but the client publish is **skipped**; for a world-size change that leaves the server and client on different sizes. Publish it with `pnpm deploy:client:hetzner staging`. Check the live client with `curl https://staging.borderempires.com/__build_sha.txt` (and, for size, the `WORLD_WIDTH` value in the `shared-game-*.js` chunk).
2. **Check `/admin/world`**: `configured` shows the new values and `sizeStatus` is `rollover_pending`. Watch for older develop CI runs. `deploy-staging` runs serialize (they are not cancelled), so confirm the deployed SHA contains your merge.
3. **Roll over promptly.** Between the client publish and the rollover, a size-changing client is talking to the old-size season.
4. **Run the rollover as one command.** `start-next` only accepts the static `ADMIN_API_TOKEN` (not the GitHub-token or Google paths). On Hetzner it lives in `/etc/border-empires/secrets.env` (root ssh). An `export` in one `!` command did not carry into the next, so load the token and call the endpoint in a single line:

   ```bash
   ADMIN_API_TOKEN="$(ssh root@178.105.133.33 "grep '^ADMIN_API_TOKEN=' /etc/border-empires/secrets.env | cut -d= -f2-")"; echo "token length: ${#ADMIN_API_TOKEN}"; curl -X POST "https://api-staging.borderempires.com/admin/season/start-next?force=true" -H "Authorization: Bearer $ADMIN_API_TOKEN"
   ```

   `{"ok":false,"error":"unauthorized"}` with token length 0 means the token never loaded. Claude Code's auto-mode classifier blocks agents from reading this secret, so the human runs this step. It wipes the current season on that environment.
5. **Verify:** `/admin/world` shows `sizeStatus: "match"`, the new `season.seasonId`, and the expected `aiPlayers`. `/admin/players` shows fresh AIs with 1 tile each.
6. **Open clients reconnect on their own.** The simulation announces a rollover as a `PLAYER_MESSAGE` with no player id; the gateway answers by closing every connected player's sockets with code `4009` / reason `season_rollover` (`apps/realtime-gateway/src/season-rollover-resync/`), and the client reconnects in place and clears last season's leaderboard, tiles and queues when the new INIT carries a different season id. A player's sockets all close together (the gateway keeps a player's cached snapshot until the last one closes), and different players are spread over `max(8s, 1s x connected players)`, capped at 60s, after a 1.5s floor. Tunables: `GATEWAY_SEASON_ROLLOVER_SPREAD_MS`, `GATEWAY_SEASON_ROLLOVER_MIN_DELAY_MS` (0 closes immediately). Each client costs one full login (the gate admits 4 at once, 50 queued, the rest get `SERVER_BUSY`), so expect a login burst; the counter is `gateway_season_rollover_resync_sockets_total` and the log line is `gateway_season_rollover_resync_scheduled`. Clients on an older cached build are closed and reconnect but keep the old season's map until reloaded.

## Production shape gate

Production deploys must prove the candidate can handle a live-shaped world before any remote prod mutation happens. The gate must run against an isolated local clone of the prod SQLite database, not live production.

```bash
# 1. Pull a consistent snapshot of the live prod SQLite db.
#    The server's `snapshot` forced command runs VACUUM INTO (atomic,
#    single-file, ~30-60s read lock) and streams it into a timestamped dir
#    under ./.prod-shape-clones/. Use deploy@178.105.133.33 for staging.
pnpm ops:prod-shape:clone-snapshot --ssh deploy@188.245.240.42

# 2. In one shell, boot the candidate combined stack against the cloned db
#    (replace <CLONE_DIR> with the path the previous step printed). The
#    schema-apply flags are required on a fresh clone the first time any
#    given SQLite schema version boots against it -- without them the
#    gateway/simulation crash on startup with "no such table: ..." for any
#    table added since the snapshot's own last boot.
GATEWAY_SQLITE_PATH="<CLONE_DIR>/border-empires.db" \
SIMULATION_SQLITE_PATH="<CLONE_DIR>/border-empires.db" \
GATEWAY_DB_APPLY_SCHEMA=1 \
SIMULATION_DB_APPLY_SCHEMA=1 \
  pnpm dev

# 3. In another shell, once /health returns 200 on 127.0.0.1:3101, run the gate.
PROD_SHAPE_TARGET_SHA="$(git rev-parse HEAD)" \
PROD_SHAPE_OUTPUT_PATH="docs/load-results/prod-shape-$(git rev-parse --short HEAD).json" \
WS_URL="ws://127.0.0.1:3101/ws" \
GATEWAY_HEALTH_URL="http://127.0.0.1:3101/health" \
GATEWAY_METRICS_URL="http://127.0.0.1:3101/metrics" \
SIMULATION_METRICS_URL="http://127.0.0.1:50052/metrics" \
  pnpm ops:prod-shape:gate

PROD_SHAPE_GATE_RESULT_JSON="docs/load-results/prod-shape-$(git rev-parse --short HEAD).json" \
  pnpm ops:prod-shape:verify --target-sha "$(git rev-parse HEAD)"
```

The gate auto-discovers a real, territory-holding player to probe with (via
the read-only `/admin/players` endpoint, authenticated with `gh auth token`
-- see `scripts/rewrite-find-probe-player.mjs`) instead of defaulting to the
fixed `player-1` test identity, which is frequently a brand-new, zero-tile
account in a real cloned prod snapshot and would otherwise make the whole
gate pass vacuously (`acceptedSamples: 0`, `acceptedP95Ms`/`acceptedP99Ms`
silently `skipped: true`). Check the result JSON's `probe` field and confirm
`soak.acceptedSamples > 0` -- an `ok: true` with `skipped: true` latency
gates is not a real pass (see `reference_prod_shape_gate_can_pass_vacuously`
project memory). Pin `AUTH_TOKEN` explicitly to disable auto-discovery.

The clone runs `VACUUM INTO` on the remote server to produce a single consistent, defragmented SQLite file — no WAL/SHM coordination needed. The `VACUUM INTO` holds a read lock for ~30-60s on a ~1GB database; the simulation's writes queue during that window and resume after (no user-visible impact). Cloned snapshots are git-ignored under `.prod-shape-clones/`.

`deploy-prod.yml` runs the same verification. The result must be `ok: true`, recent by default within 6 hours, and stamped with the exact deploy SHA.

## Hetzner backend (live for staging and production)

Status: staging and production run here. Production was cut over manually from Fly on 2026-10-02 (Fly frozen → DB copy → `deploy <sha>` → probe → client alias); the Fly apps were destroyed on 2026-11-02.

Plan, phases and rationale: [`../hetzner-migration-plan.md`](../hetzner-migration-plan.md). The repo-side pieces live in `deploy/` and `.github/actions/hetzner-deploy/`.

- **Target:** the deploy workflows always deploy to Hetzner; the old `STAGING_BACKEND` / `PROD_BACKEND` repo variables are no longer read. Image builds use `DEPLOY_PLATFORM` (default `linux/amd64`; `linux/arm64` for CAX11).
- **Build cache:** GitHub Actions cache export is best effort (`ignore-error=true`). A denied cache write must not block an otherwise successful image build/push or skip deployment.
- **Deploy:** the workflow builds `Dockerfile.combined`, pushes `ghcr.io/<owner>/border-empires-combined:<sha>`, then runs `ssh deploy@host <sha>`. The CI key is a forced command (`deploy/bin/deploy`), so it can only `<sha>`, `rollback`, `snapshot` or `logs [<since>]`. The server fetches `deploy/compose.yml`, `Caddyfile`, `env/<env>.env`, `bin/backup` and the backup/restore helpers (`bin/backup-snapshot.mjs`, `bin/restore-backup`, `bin/restore-prepare.mjs`; optional, so older shas still deploy) at that sha from GitHub, switches, and polls `127.0.0.1:8080/health` for `ok:true` (15 min), then waits for the app to *settle* (container up ≥120s and 8 consecutive fast `/health` checks; tunable via `SETTLE_*`) because staging measured a ~15–20s window of hung requests about 15s after boot that made the CI soak fail; an unhealthy deploy auto-rolls back. Updating `deploy/bin/deploy` itself on an existing server: as root, `curl -fsSL https://raw.githubusercontent.com/BenjaminWaye/border-empires/<sha>/deploy/bin/deploy -o /opt/border-empires/bin/deploy && chmod 755 /opt/border-empires/bin/deploy`. Do not re-run `bootstrap-server.sh` for this: it rewrites `authorized_keys` (it no longer switches the backup timer on unless run with `BACKUP_TIMER=on`).
- **Env:** `deploy/env/*.env` hold the non-secret container env and are edited directly; `scripts/ops/hetzner-env-files.test.mjs` checks that keys are sorted and unique, values need no quoting, and `SIMULATION_METRICS_HOST=0.0.0.0`. Secrets live only in `/etc/border-empires/secrets.env` on the server (never in the repo).
- **Restart countdown:** just before `docker compose up` (in `switch_to`, so also for `rollback` and auto-rollback), `deploy/bin/deploy` atomically writes `/srv/border-empires/client/current/__deploy_status.json` = `{"state":"deploying","startedAt":<unix ms>,"expectedSeconds":<n>}`. Caddy's `@static` route serves it from the live client release while the app is down. `expectedSeconds` is the median of the last 5 lines in `/srv/border-empires/restart-durations` (seconds from compose up to `/health` ok; last 20 kept), clamped to 60–600, 120 with no history. The file is deleted once `/health` is ok, on failure, and on script exit; `publish-client` also drops a leftover one when it activates a release. All of this is best effort and never fails a deploy. While the realtime socket is down the client fetches it every 15s (`packages/client/src/client-deploy-countdown/`) and shows "Server update · back in ~m:ss", then "Almost ready…"; a missing file or one older than 15 minutes falls back to "Reconnecting…". Tests: `deploy/tests/test_deploy_status.py`. Because the script lives at `/opt/border-empires/bin/deploy` and is not fetched per deploy, a change to it only applies after the root `curl` update described under **Deploy** above.
- **Logs:** `scripts/ops/backend-logs.sh <staging|production> [--since 6h] [--lines N]`. It uses the read-only logs key (`~/.ssh/be_logs_ed25519`, override with `BE_LOGS_SSH_KEY`), whose `authorized_keys` entry is `command="/opt/border-empires/bin/deploy --logs-only",restrict <pubkey>` (or `LOGS_PUBKEY` at bootstrap), so it can only run `logs <since>`. Host keys are pinned in `deploy/known_hosts` with strict checking; update that file (after checking the fingerprint in the Hetzner console) if a server is rebuilt. Hosts default to the servers below; override with `BE_STAGING_HOST`/`BE_PRODUCTION_HOST`. With the admin key: `ssh deploy@host "cd /opt/border-empires && docker compose logs -f app"`.
- **Rollback:** `ssh deploy@host rollback` (admin key) restores the previous release. There is no Fly fallback any more.
- **Servers:** staging `178.105.133.33`, production `188.245.240.42` (Nuremberg, Ubuntu 26.04). Production has Hetzner daily server backups (7 kept). The hourly off-site B2 backup is **on in production and on staging since 2026-12-02**; see **Backups** below.
- **Metrics/debug port:** `ssh -L 50052:127.0.0.1:50052 deploy@host`, then `curl 127.0.0.1:50052/metrics`.
- **Prod-shape clone:** `pnpm ops:prod-shape:clone-snapshot --ssh deploy@host` (uses the `snapshot` forced command).
- **Backups:** see the **Backups** section below.

## Backups

Status: owner decision 2026-11-27 — production keeps an hourly off-site
database backup in Backblaze B2 beside Hetzner's daily server backups (at most
about an hour of play lost; a copy survives the loss of the Hetzner account).
**On in production since 2026-12-02** (owner go-ahead with the 2026-12-01
release); **on staging since 2026-12-02** too (owner go-ahead the same day). Switching it on, creating buckets and
entering credentials need the owner's explicit go-ahead.

**What runs.** `border-empires-backup.timer` (hourly, up to 5 min random delay)
runs `/opt/border-empires/backup` as `deploy`:

1. `backup-snapshot.mjs`, piped into `node` inside the app container (`nice 19`):
   one read transaction on `/data/border-empires.db`, rows copied into a scratch
   file a few MB at a time with a sleep after each chunk (`BACKUP_RATE_MB` in
   `host.conf`, default 16 MB/s, about 2 min per GB), then streamed through zstd
   (with checksum) at the same rate. The scratch file is deleted.
2. The `.zst` is copied to `/srv/border-empires/backups` (newest 3 kept) and checked with `zstd -t`.
3. With `BACKUP_BUCKET` set: upload to `b2:<bucket>/hourly/`, and at 00 UTC also
   `daily/`; `/data/account-deletion-ledger.json` (hashes only) goes to
   `ledger/`. Retention: hourly 48 h, daily 14 d, deleted with `--b2-hard-delete`
   so nothing lingers as a hidden version. The bucket's own lifecycle rules (owner
   step 1) expire the same prefixes even if the job stops or keeps failing, so
   no copy outlives 3 days (hourly) or 15 days (daily) either way.

Before the snapshot it checks that `/data` has room for a scratch copy the size
of the live database (plus 512 MB) and refuses otherwise.

A `flock` keeps it to one run at a time.

**Why paced (measured).** The old single `VACUUM INTO` did not stall the game
through locks (WAL readers never block writers). It read and wrote the whole
~1 GB database in one burst, so on a memory-tight server the game's
synchronous SQLite reads waited on disk. In a local reproduction (100 Houses,
1 GB world, production-like disk) that meant 0.9-2.5 s gateway stalls per run;
paced at 16 MB/s, nothing beyond the baseline. Numbers:
[`../load-results/backup-snapshot-2026-11-27.md`](../load-results/backup-snapshot-2026-11-27.md).
To measure again, start the probe stack and run
`node scripts/sector-memory-probe/backup-stall-probe.mjs <run-dir> [paced|vacuum-into]`
(exit 1 if a snapshot window stalls past `BACKUP_PROBE_MAX_STALL_MS`, default 1 s).
`scripts/ops/backup-snapshot.test.mjs` (in `pnpm test:scripts`) fails if the
snapshot stops being paced, stops yielding to writers or stops being consistent.

**Restore** (tested end to end locally, including booting the real game from a
restored 1 GB world). On the server, as `deploy`:

1. Check only (the game keeps running): `/opt/border-empires/restore-backup latest`
   (or `hourly/<file>.db.zst`, `daily/<file>.db.zst`, or `/abs/path.db.zst`). It
   downloads, runs `zstd -t`, decompresses into `/data/restore-<stamp>/`, runs a
   full `integrity_check` and `foreign_key_check`, prints the latest snapshot and
   event ids, and dry-runs the account-deletion ledger (the server's own, else the
   copy in `b2:<bucket>/ledger/`). It takes the backup lock, refuses if `/data`
   lacks room for the copy (two copies with `--apply`), and deletes its download
   from `/srv/border-empires/restore/` on exit. The unpack and check are a 1 GB burst, so
   rehearse on a spare machine or at a quiet time, not routinely on a busy server.
2. Swap in: rerun with `--apply`. It stops the app (final checkpoint), moves
   `border-empires.db` and `-wal`/`-shm` to `/data/pre-restore-<stamp>/`, copies
   the checked file in, reapplies the deletion ledger offline
   ([`account-deletion.md`](account-deletion.md) "Backups and restoration"), starts the app and waits up to 15 min
   for `/health`. On any failure after the stop it prints the command that puts
   the previous database back (stop the app, remove the restored files and their
   `-wal`/`-shm`, copy the old set back, start). `--no-ledger` is needed only if no ledger exists anywhere.
3. Afterwards check the game, then delete `/data/restore-<stamp>/` and, once
   satisfied, `/data/pre-restore-<stamp>/` (both hold player data).

On a laptop: `rclone copy b2:<bucket>/hourly/<file>.db.zst .` then
`node deploy/bin/restore-prepare.mjs <file>.db.zst restored.db` (Node 22.15+).

**Switching it on — owner steps (staging first, then production).**

In the Backblaze console (the account whose buckets `border-empires-staging`
and `border-empires-prod` are in `eu-central-003`, Amsterdam; a B2 account's region is fixed when the
account is created, so new buckets there are also in the EU):

1. Production: **done 2026-11-28** — bucket `border-empires-prod` (private,
   encryption on, Object Lock off, endpoint `s3.eu-central-003.backblazeb2.com`,
   EU). **Lifecycle done 2026-11-30**, set and checked in the console. It was
   created with "Keep all versions", which must not stay: every hourly overwrite
   of `ledger/account-deletion-ledger.json` then keeps an old version forever,
   and nothing expires copies if the job stops. (`deploy/bin/backup`
   hard-deletes its own prunes.) In the bucket's Lifecycle Settings, **custom rules**:
   prefix `hourly/`: hide after 2 days, delete 1 day after hiding; prefix
   `daily/`: hide after 14 days, delete 1 day after hiding; prefix `ledger/`:
   delete 1 day after hiding. The age-based rules expire copies even if the job
   stops, which the privacy page's "within 15 days" relies on. The minimum
   acceptable alternative is "Keep prior versions for this number of days: 1",
   which removes hidden and overwritten versions but has no age backstop: the
   privacy wording then holds only while the job runs.
2. Staging: **done 2026-11-30** — bucket `border-empires-staging` (created
   2026-10-01) has the same three lifecycle rules. It held only stale
   `hourly/` files from 2026-10-02 (127.7 MB, the old job), which those rules
   hide and delete within about two days; the owner chose to keep the bucket
   for staging. The `be-backups-staging` and `be-backups-prod` buckets named
   in `docs/hetzner-migration-plan.md` do not exist in the account (checked
   2026-11-30); there is nothing else to empty or delete.
3. For each bucket create an **application key restricted to that bucket**,
   read and write. Production: **done 2026-11-30**, key `prod-backup`
   (`border-empires-prod` only); staging already has a bucket-scoped key. The key is shown once; it goes only into the server file below,
   never into chat, the repository or logs.

On each server, as root:

4. `/etc/border-empires/rclone.conf` (owner `deploy`, mode 600):
   `[b2]` / `type = b2` / `account = <keyID>` / `key = <applicationKey>` / `hard_delete = true`.
5. In `/etc/border-empires/host.conf` set `BACKUP_BUCKET=<bucket>` (production:
   `BACKUP_BUCKET=border-empires-prod`; optionally `BACKUP_RATE_MB`).
6. Update `/opt/border-empires/bin/deploy` with the root `curl` from **Deploy**
   above (so deploys fetch `backup-snapshot.mjs` and the restore helpers), then
   deploy the current sha (or wait for the next CI deploy) and check that
   `/opt/border-empires/backup-snapshot.mjs` exists.
7. Install the units if they are missing (`install -m 644` from `deploy/systemd/`,
   `systemctl daemon-reload`) — without enabling yet.
8. Run once by hand while watching the game: `sudo -u deploy /opt/border-empires/backup`,
   then `rclone --config /etc/border-empires/rclone.conf lsf b2:<bucket>/hourly/`.
   Watch `scripts/ops/backend-logs.sh <env> --since 10m` for `event_loop_blocked`
   or watchdog lines during the run.
9. Rehearse a restore check from a laptop (above).
10. `systemctl enable --now border-empires-backup.timer`; review
    `journalctl -u border-empires-backup` and the logs around :00-:05 for the first day.

Staging: run steps 2-10 there. (In 2026 production was switched on first and
staging the same day; see below.)

**Production, done 2026-12-02:** the release of `040bc15` put the privacy page
(`/privacy.html`) and `backup-snapshot.mjs` on the server. A hand run (step 8)
copied the 200 MB database to 13.5 MB in 32 s and uploaded it; no
`event_loop_blocked` or watchdog lines in the app logs during it (largest
snapshot step 3.8 s, in the backup process, not the game). The timer was
then enabled (step 10); its first run uploaded at 07:18 UTC. Restore check
(step 9) passed the same day: that upload, fetched from B2 through the server
(the key never left it), was prepared on a laptop by `restore-prepare.mjs`:
`ok:true`, 200 MB, 60 tables, latest snapshot at event 42,843,018 of
42,843,996. The laptop copy was deleted afterwards.

**Staging, done 2026-12-02** (switched on second, the same day as
production, not as a rehearsal before it): its `/opt/border-empires/bin/deploy`
was an older copy that did not fetch the backup helpers, so it was replaced as
root with `deploy/bin/deploy` at `ded8d7163` (old copy kept as
`bin/deploy.bak-20261202`), and `backup-snapshot.mjs`, `restore-prepare.mjs`
and `restore-backup` were installed by hand at the then-deployed sha
(`6b9d918`); every later deploy refreshes them. Staging's privacy page also
names Backblaze. A hand run copied the 462 MB database to 28.6 MB in 60 s and
uploaded it to `border-empires-staging`; the app logs showed no
`event_loop_blocked` or watchdog lines during it (largest snapshot step 1.5 s,
in the backup process). The timer was then enabled and uploads hourly.
Not done on staging: the restore check (step 9). **Differs from step 4:**
staging's `rclone.conf` (from 2026-10-02) is an S3-type remote
(`type = s3`, `provider = Other`, Backblaze S3 endpoint), not `type = b2`, so
neither `hard_delete` nor `--b2-hard-delete` applies there: the 48 h / 14 d
prunes only *hide* old files, and they are removed for good only by the
bucket's lifecycle rule. Production uses `type = b2` with `hard_delete = true`.

**Owner checklist for production (as of 2026-11-30):** (a) set the lifecycle of
`border-empires-prod` (step 1) — done; (b) create its bucket-scoped application key
(step 3) — done, and on the production server with `BACKUP_BUCKET=border-empires-prod` (steps 4-5, done 2026-11-30, the key checked against the bucket); it goes onto the server, or to an agent only through the secure
credential form, never in chat; (c) steps 4-9 on the production server; (d)
publish the privacy page naming Backblaze; (e) only then switch the timer on
(step 10). Steps (b) and (e) need the owner; agents prepare the rest.
Production: only after the privacy page naming Backblaze
(`docs/legal-drafts/privacy.html`) is published.

**After an account erasure** (done offline, [`account-deletion.md`](account-deletion.md)),
run `/opt/border-empires/backup` once the app is back up: until the next hourly
run, the newest backup still holds the account and the off-site ledger does not
list it yet, so a restore from B2 after losing the server could bring it back.

**Open points for the owner.** Nothing alerts when a backup fails: the job
only logs to the journal. An `OnFailure=` unit or a check of the newest object's age
would catch it. Hosted sector servers (not deployed yet) run the same timer by
default but keep only local copies on the sector server itself (no
`BACKUP_BUCKET`), so a lost server loses its world. Whether they should get the
same hourly off-site backup is undecided. The privacy draft promises a hosted
world's backup copy for up to 30 days after closing, which needs an off-site
store either way. Not built.

## Vercel (historical rollback only)

The active Hetzner client does not use this project. The commands and edge-function details below describe the previous hosting path.

- Use exactly one Vercel project: `border-empires-client` (`projectId` `prj_QczQjhdpgV6Mu8Q03r4Ot6KWD1va`, `orgId` `team_GdmtYDKeSISxfvppIgLt4Rma`).
- `pnpm vercel:link:client` from the repo root rewrites the current worktree's `.vercel/project.json` to that pinned project before any manual Vercel CLI work.
- Reserve the `staging` branch for `https://staging.borderempires.com`; `pnpm deploy:client:staging` must run from `staging` unless an explicit one-off override env var is set.
- For production client deploys: `pnpm deploy:client:prod` from the repo root. Must run from `main` and verifies the public Vercel aliases serve the new bundle without capturing the staging alias.
- `/admin` on `play.borderempires.com` / `staging.borderempires.com` is a separate static page (`packages/client/admin.html` + `packages/client/admin-app/`). You sign in with Google, and it calls that deployment's gateway `/admin/*` JSON endpoints directly with the Firebase ID token. The gateway only accepts the token for the verified `ADMIN_EMAIL` (`apps/realtime-gateway/src/admin-auth/admin-firebase-auth.ts`). It replaces the old `api/admin` edge proxy, which never served anything.
- `/r/:code` (rally invite links) is served by the edge function `api/rally/[code].ts`, which returns the normal app shell with link-preview (Open Graph/Twitter) tags injected. It reads the inviter name from the gateway's cached `GET /rally/preview/:code` via the `BACKEND_URL` Vercel env var, and fails open to generic tags if that is unset or slow. The share image is `packages/client/public/og/rally-preview.jpg` (1200x630 JPEG, kept under ~300 KB for WhatsApp). After a client deploy, check a link with the platform debuggers (Facebook Sharing Debugger, X Card Validator) or `curl -A "facebookexternalhit/1.1" <play origin>/r/<code>`.
- Do not create or link additional Vercel projects for this repo. Reuse `border-empires-client` and prefer the stable production domain `https://border-empires-client.vercel.app/` when reporting deploy results.

## Firebase sign-in providers

- Google, email link, email/password and anonymous (Play now) are built-in Firebase Auth providers for the `border-empires` project.
- **Twitch** ("Continue with Twitch" on the login screen and the guest "Save your empire" panel) is a custom OpenID Connect provider, so the project must be on Identity Platform (Firebase console → Authentication → Settings → upgrade; needs the Blaze plan, one-way). Without the provider enabled the button fails with `auth/operation-not-allowed`.
  - Twitch app (dev.twitch.tv/console) OAuth redirect URLs: `https://play.borderempires.com/__/auth/handler`, `https://staging.borderempires.com/__/auth/handler`, `https://border-empires.firebaseapp.com/__/auth/handler` (the first two go through the `vercel.json` `/__/auth/*` proxy; the last is the localhost/preview fallback authDomain).
  - Firebase provider: Sign-in method → Add new provider → OpenID Connect, code flow, name `twitch` (provider id `oidc.twitch`, `TWITCH_PROVIDER_ID` in `packages/client/src/client-auth-flow/client-auth-flow-sso.ts`), issuer `https://id.twitch.tv/oauth2`, Twitch client ID and secret.
  - The client requests the `email` claim; the gateway drops an `oidc.*` email Firebase doesn't mark verified (`firebase-token-verifier.ts`), so an unverified Twitch email never email-matches an existing player.
- **Discord** ("Continue with Discord", login screen and guest panel) is set up the same way, as a second OpenID Connect provider (Discord publishes `https://discord.com/.well-known/openid-configuration`).
  - Discord app (discord.com/developers/applications → OAuth2): add the same three `/__/auth/handler` redirect URLs as Twitch, and copy the client ID and secret.
  - Firebase provider: OpenID Connect, code flow, name `discord` (provider id `oidc.discord`, `DISCORD_PROVIDER_ID` in `client-auth-flow-sso.ts`), issuer `https://discord.com`. The client requests scopes `openid identify email`.
- **Discord daily Sector Contest summary** (`apps/realtime-gateway/src/discord-sector-summary/`): each sector's server posts its own contest's daily story and top 5 to its own channel in the community Discord at 07:00 Stockholm, on the same timer as the Slack digest. It uses a bot over REST (a webhook can't create channels): `DISCORD_BOT_TOKEN` in `/etc/border-empires/secrets.env`; `DISCORD_GUILD_ID` and the optional `DISCORD_SECTOR_CATEGORY_ID` are ids, not secrets. The channel is found by name each day and created if missing (for the Imperial Sector one channel per contest named from its Sector number, `sector-043-imperial`, so one contest's reports never mix with the next one's; `sector-<id>` for an open hosted sector; or `DISCORD_SECTOR_CHANNEL_NAME`, a fixed channel). The old `free-sector` channel is left as it is. When the board gives no Sector number, nothing is posted that day and `discord sector summary failed` is logged. Each post is titled with the Sector number and name, e.g. "Sector #043 · Imperial Sector · Day 3". Nothing posts when the contest is pending or ended, when the variables are unset, or on a private hosted sector. Staging (`NODE_ENV=staging`) posts only when `DISCORD_SECTOR_CHANNEL_NAME` is set, so it can never share the Imperial Sector's channels. A malformed value turns the summary off and logs `discord sector summary off: misconfigured`; it never stops the boot. Boot logs `discord sector summary on` with the channel when it is on. Bot permissions: View Channels, Send Messages and Embed Links in the guild, and Manage Channels only as a permission overwrite on the sector category (set `DISCORD_SECTOR_CATEGORY_ID`), so a leaked token can't rearrange the rest of the server. The hosting service does not pass the token to hosted sector servers.

## Deploy safety

- Treat the following as serialized — only one agent at a time: `git push origin main`, `vercel deploy --prod`, `vercel env rm`/`add`, `vercel alias set`, `ssh deploy@host <sha|rollback>`, edits to `/etc/border-empires/secrets.env`, any database migration. If you cannot guarantee you are the only agent running these, surface the deploy to the user.
- Production env vars are global mutable state. Prefer `printf '<value>' | vercel env add` over interactive prompts (avoids stray newlines), and re-read with `vercel env pull && cat .vercel/.env.production.local` to verify it round-trips clean.
- After any prod deploy, verify by hitting the live URL: confirm `wss://api.borderempires.com/ws` round-trips a valid handshake (`wsReadyState` reaches `1`) within 5s. A successful build is not a successful deploy.
- If a deploy fails or smoke check is red, do not roll forward by re-running. Roll back to the previous release (`ssh deploy@host rollback`, `client-rollback` for the client), then investigate.
