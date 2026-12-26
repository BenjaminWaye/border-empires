# Border Empires

Live at **[play.borderempires.com](https://play.borderempires.com)**.  
Staging: [staging.borderempires.com](https://staging.borderempires.com).

## Short Description

Border Empires is a browser-based multiplayer territory strategy game where you expand tile-by-tile, fight border wars, develop your economy, level through tech branches, and race to one of five victory conditions each season.

## Lore and documentation

The [world bible](docs/lore/galactic-lore.md) is the authoritative home for
the game's fiction. Start with the [lore index and maintenance policy](docs/lore/README.md)
before gameplay or narrative changes; update affected lore in the same branch.
The [documentation map](docs/README.md) points to current rules and runbooks.
For agent work, [context discipline](docs/agents/codex-token-budget.md) keeps
read-only questions lightweight; edits still require isolated worktrees and
the [implementation gates](docs/agents/implementation-rules.md). Gameplay
proposals must still be grounded in the rules and verified source contracts;
context targets never cap the evidence needed for correctness.

## Game Overview

Border Empires is a persistent-world 2D tile conquest game built around territorial positioning and economic pressure rather than unit micromanagement.

Each player controls a civilization that starts from a single land tile, expands into adjacent neutral land, and attacks neighboring enemy tiles. Combat resolves through ownership transitions, not unit battles.

Losing your last Automated Fabrication Complex suspends new construction.
Commission a replacement on owned land, keep fighting with surviving holdings,
or withdraw and redeploy. See [AFC recovery](docs/afc-recovery-plan.md).

### World and Terrain

- The world is a toroidal grid (wrap-around edges) seeded fresh each season with a unique world seed.
- **Terrain types**: `LAND` (claimable), `SEA` / `COASTAL_SEA` (barrier, crossable only via docks or aether bridges), `MOUNTAIN` (barrier, mutable via aether abilities).
- The map style in production is island-heavy, making docks and maritime control strategically critical.
- Tiles can carry resource tags (farms, titanium hills, crystal deposits, etc.) that drive economic specialization.

### Economy

- **Manpower** is the empire's primary resource, funding every physical action: expanding, garrisoning (internally SETTLE), building structures, and attacking. It regenerates from an empire-wide pool sized by town population tier, paid out in one refill every four hours; a depleted empire cannot afford sustained expansion or warfare.
- **Forced Ancillarification** at an active Ancillary Factory converts residents from its supporting town for 100 immediate manpower, once per town every four hours, while retaining at least 10,000 residents.
- **Coin** funds Manifest commissions, the actions that carry a coin cost, and *rush-buys* of in-progress builds or garrisons. Its fictional meaning is defined in the [world bible](docs/lore/galactic-lore.md#11-houses-and-the-planetary-economy); current income, costs and town-support rules are in the [economy reference](docs/product/resource-and-manpower-economy.md).
- **Strategic resources** — Food, Titanium, Crystal, Umbrite — are permanent slot allocations, not stockpiles: a structure or town either has a free slot backed by an owned resource tile (or a synthesizer) or it goes **dormant** (loses its effect, but isn't destroyed) until a slot frees up. A floating badge and detail-panel line flag dormant tiles and which resource they're missing.
- **Developed deposits** — Sedative biota keeps Cities and larger towns giving their full manpower; precursor salvage adds attack and defense and can be shipped to the Court. See the [economy reference](docs/product/resource-and-manpower-economy.md#frontier-resource-networks).
- **Crystal-costing player abilities** (Reveal Empire, Survey Sweep, Aether Purge/Bridge/Wall, Siphon, Aegis Lock, Astral Dock Launch, Sovereign Siege Engine Strike, Sky Dock Bombard, Create/Remove Mountain) are free of any Crystal cost — gated on cooldown only; a few still carry a coin cost.
- **Synthesizers** (Umbrite/Titanium Works/Crystal) are the one exception that keeps a coin upkeep and a hard 1-slot cap with no upgrade path — the deliberate trade-off that keeps "tall" play (few tiles, deep development) viable against "wide" (raw tile count).
- **Towns** are the economic backbone. Each town has a population tier (Town → Monumental City), a terrain identity, and a support system: if a town goes unfed, coin income pauses until support recovers. Coastal Town is a separate stackable modifier that improves coin and manpower while coastal geography constrains its support space.

### Territory and Combat

- **Expand**: claim an adjacent neutral tile after a short frontier lock (`FRONTIER_CLAIM_MS`), spending manpower. An ungarrisoned frontier claim has zero defense until garrisoned (the player-facing name for the SETTLE action).
- **Attack**: target an adjacent enemy tile; combat resolves after a 15-second lock (`COMBAT_LOCK_MS`), spending manpower. The origin tile risks counter-capture on a failed assault.
- **Defense** scales with exposure — how surrounded a tile is by friendly tiles. Forts multiply the manpower cost to crack a tile by 5×–20×.
- **Mustering** (combat advance): stage manpower on a frontier, then execute a coordinated multi-tile push rather than a single-tile click.
- Frontier actions can originate from dock-linked tiles and aether-bridged tiles, extending geographic reach beyond adjacency.

### Structures

- One structure per tile, placed on garrisoned (SETTLED) owned land, paid for in manpower plus a resource-slot requirement (not a resource stockpile). The siege ladder (Siege Battery/Siege Tower/Dread Tower) is the one exception: it builds directly on ungarrisoned (FRONTIER) owned land too, including a tile currently sitting inside another player's reach, and its attack bonus applies there immediately.
- New buildings, including forts, must go outside the nine tiles reserved by an AFC or relic. See the [construction rules](docs/game-mechanics.md).
- **Economic**: Hydrogarden, town refineries (Titanium/Umbrite/Crystal) and their boosters, Incubation Engine, Market, Bank, Synthesizers, Fuel Plant, Trade Nexus, Governance structures.
- **Military**: Fort, Siege Battery, Observatory (extends vision and provides protection against aether abilities).
- **Monuments** (late-game, four-stage builds costing manpower and a Crystal slot): Imperial Exchange, Sovereign Siege Engine, Aegis Dome, Astral Dock. Each monument type is globally unique — only one can ever be active, world-wide, at a time. If two players finish a race for the same monument within moments of each other, the loser's investment is refunded rather than silently wasted.
- Structure unlocks are tech-gated. Costs scale with how many of that type you already own.
- A structure that loses its resource-slot backing (e.g. a captured Fort with no Titanium access) goes dormant rather than being destroyed, and resumes automatically once a slot frees up.

### Tech and Research

- One active research at a time, costing coin + strategic resources + time.
- The tech tree is a DAG; contents can vary per season (seasonal tech config).
- Techs unlock structures, grant stat multipliers (attack, defense, income, vision), or grant ability access.

### Barbarians

- Barbarians ("Planetary Defense") hold **camps** (`docs/planetary-defense-camps-plan.md`). Worldgen seeds them far from player spawns; each seeded tile is a one-tile camp. A camp never moves: it spreads frontier around itself, and a town or dock it takes becomes a new camp (up to 100). Camps destroyed by players never come back.
- A camp acts only while an AI player, or a human with the game open, can see one of its tiles; it takes one action at a time, rests 15s after it finishes, and may attack a given House's garrisoned tiles at most 10 times per manpower window. Taking a camp collapses its land.
- Barbarians project no reach (a captured town or dock keeps its structure but anchors nothing), and a new player's AFC landing releases any barbarian tiles inside its reach back to neutral.

### Strategic Layers

[AFC Specializations](docs/afc-specializations-catalog.md) offer thirty upgrades across six play styles. In new campaigns, each commissioned Manifest tier unlocks one free permanent choice at that tier. Install at an active owned AFC; installed effects survive its loss. AFC Upgrades shows installed choices above current options, active commands, and ready badges above owned AFCs in both renderers. Existing campaigns retain their paid domain rules. [Implementation and verification](docs/afc-specializations-execution.md) records the delivery scope.

- **Forts**: build-timed defensive structures; captured with their tile, but give no defense until the capture hold ends and the tile is garrisoned. Relay Beacons and Siege Batteries are destroyed on capture.
- **Docks**: paired sea-crossing gateways with cooldown and defensive value. Maritime Supremacy victory path scores from dock control.
- **Clusters**: regional resource concentrations that grant threshold-based bonuses.
- **Alliances**: mutual relationships that block friendly-fire and affect diplomatic victory scoring.
- **Truces**: non-aggression pacts (12h or 24h). Breaking a truce early locks the breaker out of requesting or accepting any new truce for 24h; the other party is unaffected. A rejected or cancelled truce/alliance offer can't be re-sent to the same player for 30 minutes. AI empires answer offers based on their stance toward you and their fixed temperament, and explain why. Independent resource trades and treaty offers can carry Coin and spare resource supply until either House cancels through the trade screen, which previews an AI's answer; AIs counter-offer within what you can pay. They can also propose a 12h truce when threatened or an alliance against a shared enemy.
- **AI aether**: AI empires build Aether Towers and use Purge, EMP, Siphon, bridges, walls and terrain shaping against useful visible targets. Worker-mode AIs consume survey clues as expansion objectives. Builds check installed AFC modules and resource-slot capacity.
- **Concordance relics**: newly seeded worlds select seven surviving installation families. Garrison their shared ziggurats to operate the machinery; finite reserves persist through recapture, and depleted ruins remain marked in both renderers. See [relic rules and compatibility](docs/relics.md).

### Victory Conditions

Five concurrent paths, all requiring a 24-hour hold:

| Path | Condition |
|---|---|
| Town Control | Own ≥50% of all towns |
| Economic Ascendancy | Own ≥55% of all coin income on the map and produce at least 1,000 coin/day |
| Resource Monopoly | Own ≥80% of tiles of one resource type |
| Maritime Supremacy | Own ≥55% of world docks (min 3) |
| Diplomatic Dominance | Your alliance bloc owns ≥66% of claimable land; you are its largest member |

### Seasons

- Seasons are time-bounded instances. Account identity, cosmetics, and history persist across resets; territory and progression do not.
- Each season rotates world seed, active tech tree config, cluster placement, and dock positions.
- Seasonal leaderboards track territory, points, and victory outcomes.

### Client

- Real-time Canvas map with pan/zoom, fog of war, and chunk streaming.
- HUD panels for missions, tech, alliances, leaderboard, identity settings, and an Activity dashboard. The dashboard combines a persistent 24-hour personal timeline, a player-safe World Pulse, and release updates.
- Town resource surveys found while you play open a popup that stays until dismissed; surveys and waystation activations from while you were away do not pop up on login (they are in the Chronicle). Dismissals are remembered across reloads in the same browser for each player and season; new survey reports can still appear. Chronicle → Yours lists unresolved survey clues under Resource surveys, beyond the 24-hour timeline, with View actions to locate them.
- Each muster flag has a Recent combat tab with unread counts, red manpower losses, and green plunder gains. Automatic flag battles keep up to 40 reports per flag in the current browser and season instead of opening result popups; the map shows each win or loss. A MARCH step onto unclaimed land reads "Claiming (x, y)", not "Fighting".
- Mobile-first: touch pan/pinch-zoom and drawer navigation wired to live game state.
- Established sessions reconnect in place through server updates without an automatic page refresh. A reconnect restarts after a minute without login or initial-session download progress; active queue and download updates extend that deadline.
- The existing town-first checklist highlights town and food objectives directly in both map renderers. New worlds require 50 food-and-town-qualified starter sites; see [the opening contract](docs/product/new-player-opening.md) for distances and late-join limits.

---

## Run

```bash
pnpm install
pnpm test
pnpm build
pnpm dev
```

`pnpm dev` builds the workspace packages the apps import (`shared`, `game-domain`, `sim-protocol`, `client-protocol`) then starts `apps/realtime-gateway`, `apps/simulation`, and `packages/client` in parallel.

- Client: http://localhost:5173
- Gateway health: http://localhost:3101/health

### Godot client (in development)

`apps/godot-client` is a native Godot 4.7 client for desktop, Android and iOS,
being ported from the web client. It is not a pnpm workspace package and has
not shipped. It connects to the real gateways: release builds always use
production, development builds can pick production, staging or the local
server. It signs in with Firebase (email, guest, and on desktop Google, Twitch
or Discord through `packages/client/native-signin.html`) and loads the season
map from the gateway's public `GET /world-layers` route. Builds run against
production with real accounts, so treat any exported build as a real client.
See its [README](apps/godot-client/README.md).

`apps/terraform` is a local prototype of a separate terraforming game that reuses
the client's 3D models. It is not deployed. See its [README](apps/terraform/README.md).

### Android and iOS apps

`apps/mobile` packages the client with Capacitor 8 and checked-in Android Studio
and Xcode projects. Node 22+, Xcode 26+, or Android Studio 2025.2.1+ are required
for the respective native build. Run `pnpm mobile:sync`, then `pnpm mobile:ios`
or `pnpm mobile:android`. To test against staging, use
`MOBILE_ENV=staging pnpm mobile:sync`. See the [mobile release runbook](docs/agents/mobile-apps.md)
for signing, device verification, and the remaining store submission blockers.
With the configured Apple developer team signed into Xcode, use
`pnpm --filter @border-empires/mobile archive:ios` and then
`pnpm --filter @border-empires/mobile export:ios` to create a signed App Store IPA.
These commands do not upload or submit the app. The
[App Store Connect record](https://appstoreconnect.apple.com/apps/6825524099)
contains the first uploaded iOS build; store submission remains pending.

A player can share a public, read-only House profile page
(`/house.html?h=<public id>`, made from Share profile on their own in-game
profile); see [game mechanics](docs/game-mechanics.md#public-house-profile).

Settings → Account includes permanent account deletion; the public
`/delete-account.html` page offers the same request outside the game. Support is
at `/support.html`. See the [account-deletion runbook](docs/agents/account-deletion.md)
for the required operator erasure and backup-restoration procedures. Requests
remove the submitting Firebase login immediately; associated-data completion is
an operator task with a 30-day deadline, not an automatic background job.

For a durable SQLite-backed local world with 20 AI players:

```bash
pnpm rewrite:restart:20ai
```

The helper writes to `./.local-data/border-empires-20ai.db` by default. Override with `SQLITE_PATH=...`. For a fresh seed instead of recovery:

```bash
pnpm rewrite:restart:20ai:seed
```

---

## Worldgen Lab

A browser-based tool for inspecting and iterating on the world generation engine without running the full game stack.

```bash
pnpm dev:lab
```

Opens at **http://localhost:5174**. The shared package is built first automatically.

**Controls**

| Panel | What it does |
|---|---|
| Map Type | Switch between `Continents` (tectonic-plate landmasses, mountain ranges follow plate boundaries) and `Islands` (55 small blobs) |
| Seed | Enter a specific seed, randomise, or enable auto-generate on every change |
| View → Scroll Y | Pan the toroidal world vertically |
| Layers | Toggle visual overlays (see below) |
| Stats | Live tile counts, island stats, estimated towns/docks, eligible resource tile counts |
| Settlements | Estimated town and dock counts after worldgen placement passes |
| Resources | Eligible tile count per resource type |

**Layer overlays**

| Toggle | Description |
|---|---|
| Biome colors | Shows sand / coastal-sand biomes distinct from grass |
| Region tint | Tints land by region (Fertile Plains, Deep Forest, Broken Highlands, Ancient Heartland, Crystal Wastes) |
| Grass shade | Light/dark grass variation |
| Resources | 55% colour tint on each eligible resource tile: cyan = Fish, gray = Titanium, purple = Gems, bright green = Farm, dark violet = Umbrite |
| Towns | Yellow marker at each estimated town position |
| Docks | Cyan marker at one tile per significant island |

Generation runs in a Web Worker so the UI stays responsive even while the seed-refinement loop runs (up to 16 attempts for Continents mode).

---

## 3D Structure Art

> **Status: a generic structure-model pipeline is not wired up yet.** The client
> does load a few bespoke `.glb` assets, but 3D structures remain procedural
> Three.js geometry (see `packages/client/src/client-map-3d-structure-*.ts`) and
> 2D art is SVG in `packages/client/public/overlays/`. Dropping a `.glb` into the
> repo today will not make it a buildable structure. The historical proposal is
> retained at `docs/archive/design-history-2026/gltf-model-pipeline-plan.md`.

Town support structures use the shared procedural district kit in
`packages/client/src/client-town-district/`, including matching foundations,
service connections and generated 2D SVG artwork. See
[the district renderer reference](docs/town-support-districts.md) for coverage,
model entrypoints and icon regeneration. The six completed Great Projects use
`packages/client/src/client-monuments/`; see [the monument model reference](docs/monument-models.md)
for their component identities, renderer routing and artwork generation. Storybook’s **Map / Structures / All
Structures** reviews all current buildable structures using their production 3D
models, canonical names and shared gameplay descriptions; superseded studies
are labelled Legacy. Mine, harbor, relay, aether and Umbrite platform art is covered
in the [infrastructure model reference](docs/infrastructure-models.md).

Farm and fishing resource art uses authored GLB assets with matching 2D SVG
fallbacks. Fishing sites use a smaller shore-facing assembly on a clean gray
apron. Authoring commands, material layers and Storybook comparisons are in
[the food tile art reference](docs/agents/topics/food-tile-art.md).

### Format

| | |
|---|---|
| Format | **glTF 2.0 binary (`.glb`)** — one self-contained file per structure |
| Up axis | **+Y up** (glTF native; matches the scene, no conversion needed) |
| Origin | Base centre at `(0, 0, 0)`; the model sits **on** `Y = 0` (ground plane) |
| Facing | Author facing **+Z** (toward the default camera) |
| Scale | **1 world unit = 1 map tile** |
| Animation | None in v1 — motion is driven by the engine's per-instance matrix hooks |
| Contents | Meshes only. Strip cameras, lights, empties, and unused nodes on export |

### Size budget

Numbers are derived from the existing procedural structures (a tile is `1.0`; the
widest current piece is the sky dock runway at `0.40`, the tallest point is the
control tower cab at `~0.36`).

| Budget | Target | Hard cap |
|---|---|---|
| Footprint (X × Z) | 0.7 × 0.7 units | 0.8 × 0.8 |
| Height (Y) | 0.45 units | 0.6 |
| Triangles | ≤ 1,500 | 3,000 |
| Materials / primitives | ≤ 4 | 6 |
| File size (`.glb`) | ≤ 150 KB | 512 KB |

**Material count is the most important number here.** Each material becomes one
`InstancedMesh` draw call that is submitted every frame regardless of visibility
(slots set `frustumCulled = false`), so materials cost far more than triangles do.
Merge anything you can into a shared material; reuse a colour rather than adding a
fifth material for one small part.

These budgets target ordinary buildable structures. Concordance relic landmarks
use the accepted larger shared ziggurat (about two tiles wide and one tile high),
while retaining one logical claim tile. Their House banner makes ownership
readable above the overhanging base; see [the relic footprint rules](docs/relics.md).
For ordinary structures, staying inside the caps avoids collisions with neighbors.

### Style

Ordinary structure meshes use a **flat-shaded, low-poly, solid-colour** style:
`MeshStandardMaterial` with `flatShading: true` and hand-picked hex colours.
Relic shaders add procedural weathering; their capture illustrations use bitmap
artwork. Keep new assets consistent with their surrounding structure family.

- Prefer **untextured** models using per-material colour.
- If a texture is genuinely needed: a **single 256×256 power-of-two atlas** shared
  across the whole model, base colour only. No normal/roughness/metalness/AO maps.
- No smooth-shading passes or subdivision — faceted geometry is the intended style.

The AFC is a bespoke multi-tile industrial landmark. Its procedural reactor
and articulated legs use beveled surfaces, shared metal finishes and a small
64×64 roughness/bump texture; the additional machining detail is merged into
four instanced material batches. Start at
`packages/client/src/client-map-3d-fabrication-complex.ts` and its
`client-map-3d-afc-*` helpers. Its eight module attachment points are shared by
all docked module models, while `client-map-2d-afc-overlay.ts` supplies the
simpler Canvas fallback.

---

## CI and branch flow

`develop` is the default branch and the base for feature PRs; `main` holds production-ready code promoted from `develop` via PR. `.github/workflows/ci.yml` runs lint, the file-line gate, build, and test on every PR and on pushes to `develop`/`main`. On green, `.github/workflows/deploy-staging.yml` deploys `develop` to staging, checks the gateway and WebSocket for ten minutes, verifies a real anonymous guest reaches INIT, then publishes the client; `.github/workflows/deploy-prod.yml` deploys `main` to production (running the prod-shape gate first). See `docs/agents/deploys.md` for details and manual deploy fallbacks.

Run the same gate locally from a clean worktree before opening a PR:

```bash
pnpm ci:local
```

This runs `pnpm check:file-lines`, builds `@border-empires/shared`, lints, tests, and builds each workspace package in a fixed order.

**File-line gate**: new source files must be 500 lines or fewer; files at or below 500 lines may not cross 500; files already over 500 may not grow. Split before adding logic to an oversized file.

Install the pre-push git hook:

```bash
./scripts/setup-git-hooks.sh
```

---

## Worktrees

Keep repo-managed worktrees inside the checkout at `.codex-worktrees/`:

```bash
pnpm worktree:new fix-some-issue
```

Creates `agent/fix-some-issue` from `origin/develop` at `.codex-worktrees/fix-some-issue`, installs dependencies, and builds the workspace dependency packages.

After a PR merges, remove the worktree and branch before marking the task done. See `AGENTS.md` for the full cleanup checklist and branch discipline rules.

---

## Sync-delay debug logs

Download the debug log soon after a sync warning. It includes actual command
send/accept timings, recent warning windows, browser stalls and disconnect
history. Signed-in players also get their own server command traces; server
collection failures are explicit. See the [diagnostic runbook](docs/agents/topics/sync-delay-diagnostics.md)
for timing interpretation, privacy boundaries and retention limits.

## Client Release Notes

When shipping a user-facing client update, add a new entry to `packages/client/src/client-changelog/client-changelog-data.ts` (`CLIENT_CHANGELOG_ENTRIES`) in the same branch:

- Each entry: `createdAt` (a frozen numeric timestamp captured once from `Date.now()`), `introducedIn`, `title`, `why`, `changes`.
- Entries are unordered in the source — append yours anywhere; `client-changelog.ts` sorts by `createdAt` before rendering. There's no shared `version` field, so parallel branches adding entries don't conflict.
- Write both why the change was made and what changed.
- `pnpm check:client-changelog` fails when product code changes on a branch without a new changelog entry (a new `createdAt` timestamp).

---

## Deploy

Production (`play.borderempires.com`) and staging (`staging.borderempires.com`) both run the **combined rewrite stack**: `apps/realtime-gateway` + `apps/simulation` in one process, built by `Dockerfile.combined`.

- Production backend: Hetzner Cloud server behind `api.borderempires.com` (`deploy/`)
- Staging backend: Hetzner Cloud server behind `api-staging.borderempires.com`
- Client: static Vite builds served by Caddy on the same Hetzner servers, including `https://api.borderempires.com/` and `https://api-staging.borderempires.com/`; Vercel is no longer required
- Hetzner backend details: `deploy/`, plan in `docs/hetzner-migration-plan.md`, operations in `docs/agents/deploys.md`

Backend and client releases deploy automatically after green CI on `develop` (staging) and `main` (production). Production retains the prod-shape gate.

**Publish just the matching client** from the intended environment's commit:
```bash
pnpm deploy:client:hetzner staging
# or: pnpm deploy:client:hetzner production
```

Full deploy procedures, first-time client provisioning and DNS cutover are documented in `docs/agents/deploys.md`. Non-secret container env lives in `deploy/env/*.env` (edit directly).

### Environment Variables (key runtime knobs)

| Variable | Default | Purpose |
|---|---|---|
| `VITE_GATEWAY_WS_URL` | `ws://localhost:3101/ws` | Client WebSocket target |
| `VITE_ADMIN_EMAIL` | *(unset)* | Auth email that unlocks client-side debug tooling (per-tile debug download, verbose tile logs, map-reveal UI). Set it to the same address as the gateway's `ADMIN_EMAIL` below. Unset disables the tooling entirely. |
| `ADMIN_EMAIL` (gateway) | *(unset)* | The one admin identity for gateway-side admin gates: fog-toggle permission (`canToggleFog`), and the fallback destination for bug/suggestion report emails when `GATEWAY_BUG_REPORT_EMAIL_TO` isn't set. |
| `GATEWAY_BUG_REPORT_EMAIL_TO` | falls back to `ADMIN_EMAIL` | Destination inbox for player bug reports and suggestions (Resend). Separate from `ADMIN_EMAIL` because it's a mailbox, not an identity check — set it explicitly if reports should go somewhere other than the admin's own inbox. |
| `GATEWAY_GITHUB_ISSUES_TOKEN` / `GATEWAY_GITHUB_ISSUES_REPO` | *(unset)* | When both are set, every player bug report / suggestion is also filed as a GitHub issue in `owner/name` (labels `player-report` + `bug`/`enhancement`). Use a fine-grained token scoped to that one repo with Issues: read & write. The issue holds only triage context (description, build, season, renderer, user agent, the reporter's own client warning/error event names, server events as counts only, and for bugs the slowest sim stalls) — no player name/id or page URL, since the repo is public; the full report JSON stays in the admin email. Production sets the repo in `deploy/env/production.env`; the token goes in `/etc/border-empires/secrets.env`. A bug issue starts `.github/workflows/player-report-agent.yml`: Claude triages it read-only (no commands, no edits — reports are unauthenticated, so the issue is untrusted) and comments its findings; adding the `claude-fix` label (owner only) starts a run that opens a fix PR into develop (never merges). It needs the `CLAUDE_CODE_OAUTH_TOKEN` repo secret and the Claude GitHub App. |
| `SIMULATION_SQLITE_PATH` | `/data/border-empires.db` | Simulation DB path |
| `SIMULATION_AI_PLAYER_COUNT` | `5` | AI player count per season |
| `SIMULATION_CHECKPOINT_MAX_RSS_MB` | `2300` | Defer a regular checkpoint while whole-process memory (RSS) is above this |
| `SIMULATION_CHECKPOINT_MAX_HEAP_USED_MB` | `1300` | Defer a regular checkpoint while the simulation heap in use is above this (the deploy env files set `--max-old-space-size=1536` in `NODE_OPTIONS`, a limit for every thread without its own cap; `scripts/ops/hetzner-env-files.test.mjs` keeps this watermark at least 128 MB below it) |
| `ADMIN_API_TOKEN` (gateway) | *(unset)* | Bearer token (or `?token=`) required on `/admin/*` HTTP routes. `/admin?token=…` indexes every admin page, including `/admin/players/insights` (sign-up funnel, new-player milestones, sessions). Also the signing key for read-only agent tokens minted from the Google-signed-in `/admin` page (see `docs/AI_DEBUGGING.md`); rotating it revokes them all. |
| `GATEWAY_FIREBASE_PROJECT_ID` (gateway) | `border-empires` | Firebase project whose ID tokens the gateway accepts. Tokens are verified (RS256 signature against Google's securetoken JWKS, `iss`, `aud`, `exp`, `iat`) on both the WebSocket `AUTH` message and HTTP bearer routes; unsigned or wrongly signed tokens get `AUTH_FAIL` / `401` and bump `gateway_auth_verification_rejected_total` |
| `GATEWAY_EMAIL_ALERTS_RESEND_API_KEY` | *(unset)* | Resend API key for outbound email alerts; alert sends no-op without it |
| `GATEWAY_EMAIL_UNSUBSCRIBE_SECRET` | *(derived from the Resend key)* | Signs the login-free unsubscribe links (`/email/unsubscribe`) and `List-Unsubscribe` headers in gameplay emails. Set it so rotating the Resend key does not invalidate links in already-sent emails |

See `.env.example` for a copyable local-dev template of these.

---

## Staging Ops

**Login latency SLO probe** (AUTH → INIT, target ≤5s p95):

```bash
STAGING_LOGIN_PROBE_AUTH_TOKEN="<firebase-id-token>" pnpm ops:staging:login-probe
```

Runs 12 real WebSocket auth attempts against `wss://api-staging.borderempires.com/ws`. Prints per-attempt outcomes plus p50/p95/p99. Exits non-zero when success rate < 100% or p95 > 5000ms.

**Login experience probe** (what the player sees from sign-in to map-ready, in real Chromium):

```bash
# 1. Local rewrite stack with a grown world and the localhost dev-auth bypass:
SIMULATION_REQUIRE_DURABLE_STARTUP_STATE=0 SIMULATION_SEED_PROFILE=season-20ai \
SIMULATION_ENABLE_AI_AUTOPILOT=1 SIMULATION_AI_TICK_MS=25 \
GATEWAY_DEFAULT_HUMAN_PLAYER_ID=probe-human pnpm dev
# 2. Once the AIs have expanded for a few minutes, log in as one (phone-like 4x CPU throttle):
pnpm probe:login-experience --player ai-1 --cpu-throttle 4 --out .local-data/login-probe
```

Prints every change of the login overlay (step, text, progress bar) and the client's own login timeline (download, INIT handler, each 3D map-build stage, map ready), and fails on `--max-freeze-ms` / `--max-init-to-ready-ms`. Headless Chromium renders WebGL in software (SwiftShader), so GPU-bound steps (shader linking, buffer uploads, the first frame) are much slower than on a real phone; JS-side timings are representative once CPU-throttled.

**HUD v2 phone screenshots** (same local stack and dev-auth bypass as the login probe):

```bash
pnpm shots:hud-v2-mobile --out .local-data/hud-v2-mobile
```

Saves one screenshot per phone viewport (390×844, 360×780, 932×430 landscape), plus `result.json` with the `hud-v2*` body classes each one ended on. See `docs/hud-v2-mobile-plan.md`.

**Marketing clips** (daily 9:16 videos for TikTok, Reels and Shorts, from the live game):

```bash
pnpm clips:record --url https://play.borderempires.com/ --profile-dir ~/.be-clip-profile --out ~/be-clips
pnpm clips:build --day ~/be-clips/2026-12-06
pnpm clips:auth meta     # once; also: pnpm clips:auth tiktok
pnpm clips:daily --out ~/be-clips --at 09:00
```

Records a wide map frame every 10 minutes and a zoomed-in push-in at each new battle in `/api/activity`, then builds `clip.mp4` and `caption.txt`. `clips:daily` posts each day's clip as a Reel to the Facebook Page and Instagram and sends it to TikTok drafts. Needs Google Chrome and ffmpeg; run it off the game server. See `docs/marketing-clips.md`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, PR requirements, and
the changelog/file-size/testing gates your change needs to pass. Security
issues should be reported per [SECURITY.md](SECURITY.md), not as a public
issue.

## License

Licensed under the [GNU Affero General Public License v3.0](LICENSE).
