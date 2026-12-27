# Agent Gameplay Testing (Localhost)

Status: maintained runbook

## Scope

How an agent can play/exercise the real rewrite stack on localhost to verify
a fix — both headless (scripted commands) and visually (the real client in a
browser). Covers login, sending commands, getting a world with real
structures to test against, and visual verification. Does not cover the
prod-shape performance gate (`docs/agents/testing-and-debugging.md`) or
deploys (`docs/agents/deploys.md`).

## Entry Points

- `apps/realtime-gateway/src/auth-identity/auth-identity.ts` (`resolveGatewayAuthIdentity`): accepts a raw player-id string as the AUTH token when `allowDirectPlayerIdToken` is set.
- `apps/realtime-gateway/src/runtime-env/runtime-env.ts:105-117`: in non-managed runtime (plain `pnpm dev`, no `GATEWAY_DEFAULT_HUMAN_PLAYER_ID` set), `defaultHumanPlayerId` already defaults to `"player-1"` — the direct-player-id-token bypass is on by default locally, no gateway config needed.
- `packages/client/src/client-app-runtime-env/client-dev-auth-bypass.ts` (`resolveDevAuthPlayerId`): client-side counterpart — `?devPlayerId=<id>` on a localhost hostname.
- `packages/client/src/client-auth-flow/client-authenticate-socket.ts`: sends the raw dev token instead of a Firebase ID token when a dev player id is resolved.
- `scripts/rewrite-local-soak.mjs`: existing non-browser WS bot — auth, build EXPAND/ATTACK candidates from world state, send, track acceptance. The best base to copy/extend for new scripted command flows.
- `scripts/ops/clone-prod-sqlite-snapshot.mjs` (`pnpm ops:prod-shape:clone-snapshot`): pulls a real prod/staging SQLite snapshot into an isolated local file via server-side `VACUUM INTO` — the way to get a world with real player structures (including yours) to test against instead of a fresh seed.
- `scripts/restart-rewrite-stack-20ai-seed.sh` (`pnpm rewrite:restart:20ai:seed`): fastest path to *some* world (fresh 20-AI seed, no real structures) when you don't need real prod state.

## Common Commands

Fresh seeded world (fast, no real structures):

```bash
pnpm rewrite:restart:20ai:seed
```

Regiments test world (fresh, regiments on; player-1 starts with a City, an
active AFC, a muster flag and manpower, and a rival human House, player-2, next
door to fight from a second tab; stops nothing, so free ports
5173/3101/50051 first):

```bash
pnpm dev:regiments-test
```

To defend against an AI House next door instead, with a Fort on that border
(`REGIMENTS_TEST_PORT_OFFSET=100` runs it beside another world):

```bash
REGIMENTS_TEST_AI_RIVAL=1 pnpm dev:regiments-test
```

Real prod-shaped world (carries real players' structures, including yours):

```bash
pnpm ops:prod-shape:clone-snapshot --ssh deploy@188.245.240.42   # prints the SIMULATION_SQLITE_PATH to export
SIMULATION_SQLITE_PATH=<path from output> pnpm dev
```

Headless scripted play (no browser) against either world above:

```bash
WS_URL=ws://127.0.0.1:3101/ws AUTH_TOKEN=player-1 node scripts/rewrite-local-soak.mjs
```

`AUTH_TOKEN` is any player id present in the world's DB — not necessarily
`player-1`. Useful envs: `SOAK_ITERATIONS`, `SOAK_ALLOW_ATTACKS=1`,
`SOAK_LOG_EACH_ITERATION`. See the script header for the full list.

Visual verification (real client, agent-driven browser):

1. `preview_start` with the client dev server config (port 5173).
2. `navigate` to `http://localhost:5173/?devPlayerId=<same player id>`.
3. `computer` screenshot / `read_page` / `read_console_messages` / `resize_window` as normal.

## First-day manpower simulation (headless, virtual clock)

`apps/simulation/src/first-day-sim/first-day-sim.sim.ts` runs the real
`SimulationRuntime` on a virtual clock (injected `now` / `scheduleSoon` /
`scheduleAfter`) with the real `season-20ai` world and AI planner, plus
`SIM_HUMANS` freshly-joined humans driven by the same planner during
`SIM_SESSIONS` online windows, and writes a per-empire time series (manpower,
cap, regen, towns, territory, spend) to JSON. Use it to check manpower
pacing changes (e.g. the landing reserve, `landing-manpower-reserve.ts`) with
real numbers instead of hand math. Never runs in CI.

```bash
SIM_HOURS=24 SIM_LABEL=baseline SIM_OUT=/tmp/sim-baseline.json \
  pnpm --filter @border-empires/simulation sim:first-day
# variants: SIM_LANDING_RESERVE=0 (compare without the landing reserve)
#           SIM_HUMANS=3 SIM_SESSIONS='[[0,60],[240,20]]' (start min, length min)
```

A 24h run takes 1-3 hours of wall time (AIs tick at the production 250ms
for the first 2h, then 2s). The sim humans play like novices -- the planner
can't garrison a plain border tile and beacon off it once reach runs out --
so treat the AI empires as the engaged-player reference.

## Photo mode and clean captures

`?photo=1` (`packages/client/src/client-photo-mode/client-photo-mode.ts`) hides the
HUD, minimap, panels and tip popups so only the map remains, in both the 3D and
2D (`?renderer=2d`) renderers. `&photoX=<tile>&photoY=<tile>&photoZoom=<zoom>`
pins the camera until the first pointer/wheel/key input. The fog-admin "Reveal
Full Map" toggle (Settings > Admin, needs `ADMIN_EMAIL` to match the
session's email) resets on every login, so reveal first, then either click
"Enter Photo Mode" in Settings > Gameplay or press Ctrl+P (available to every
player; Esc, Ctrl+P or the floating "Exit Photo Mode" control brings the HUD
back — no x/y/zoom pin from this path) or call `borderEmpiresPhoto.enter({ x, y, zoom })` from the console
(`.exit()` restores the HUD) when you do want a pinned camera for a scripted
capture. Ownership of other empires is masked outside your own vision
(`VISION_RADIUS = 1`) unless reveal is on, so a clash between two other empires
is invisible without it. Allow ~20s after toggling reveal for the full-world
fan-out to arrive before screenshotting.

Local admin session without Firebase (NOTE: the unsigned-JWT route below did not authenticate when last tried on the rewrite gateway — `AUTH_FAIL`; plain `?devPlayerId=player-1` works but is not an admin, so Settings > Admin is hidden. To see the Admin page locally, temporarily force `settingsAdminAvailable` in `client-hud-settings-panel.ts` to return true, and revert it): start the gateway with
`ADMIN_EMAIL=admin@local.test` and pass an unsigned JWT as `devPlayerId`
(`{"sub":"fixture-admin","email":"admin@local.test"}` base64url-encoded as the
payload); `resolveGatewayAuthIdentity` decodes it, maps it to `player-1` in
non-managed runtime, and marks the session as a fog admin.

## Invariants

- The dev auth bypass only ever activates when the hostname is
  `localhost`/`127.0.0.1`/`0.0.0.0` **and** the gateway's
  `allowDirectPlayerIdToken` is set — both client and server gates must hold.
  Never wire `?devPlayerId=` handling to run against a non-local hostname.
- `clone-prod-sqlite-snapshot.mjs` only ever reads from the live app (VACUUM
  INTO on a server-side temp file, then SFTP pull) — it never writes back.
  Treat the resulting local `.db` file as disposable and never point a real
  deploy at it.
- Per [AGENTS.md](../../../AGENTS.md), a graphical/UI fix must be checked
  against **both** the 2D canvas and true-3D renderers before calling it
  verified — the visual-verification step above only exercises whichever
  renderer the browser negotiates by default; explicitly force the other one
  too (see `client-renderer-mode.ts` / `isTrue3DRendererActive()`) if the fix
  touches map rendering.

## Recent Decisions

- 2026-09-02 (PR #1749): added the `?devPlayerId=` client bypass so an agent
  can log into the real client UI on localhost without a real Firebase
  account. No gateway change was needed — the raw-player-id-token accept
  path already existed server-side and is on by default in non-managed
  (local) runtime.

## Known Pitfalls

- The 20-AI restart scripts set `SIMULATION_REQUIRE_DURABLE_STARTUP_STATE=0`:
  with a SQLite path the simulation otherwise refuses to start on an empty DB
  ("requires durable state"). If you boot the stack by hand against a new
  SQLite file with a seed profile, pass that flag too.

- `pnpm ops:prod-shape:clone-snapshot` needs SSH access (the `snapshot`
  forced command) to the source server; it is a real (if read-only) network operation against prod/staging,
  not purely local — don't run it reflexively for every small fix.
- The dev-auth-bypassed session still goes through the same INIT/tile-sync
  path as a real login — a world with a very large tile count can still be
  slow to open in a fresh browser tab, same as any real player.
- `AUTH_TOKEN`/`?devPlayerId=` must exactly match an existing player id in
  the loaded DB (or, for a brand-new id, the gateway will register a new
  empire under it) — a typo silently creates an extra empty player instead
  of erroring.

## Lighting tuner

Settings > Admin > Lighting Tuner (fog-admin accounts only) live-edits the 3D
map's sun / sky fill / back fill / shadow / metal-reflection / exposure values
so a lighting change can be judged on the real map before it becomes the new
default. Overrides live in this browser's localStorage (`be-lighting-tuner`);
"Copy Values" prints them as source to paste into `DEFAULT_LIGHTING` in
`packages/client/src/client-lighting-tuner/client-lighting-tuner-settings.ts`.
3D renderer only (the 2D canvas path has no lighting). Photo Mode (Settings >
Gameplay, or Ctrl+P) hides the panel for a clean screenshot.
