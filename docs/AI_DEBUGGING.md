# AI Player Debugging Guide

Status: canonical runbook

## Quick Overview

Use these endpoints to inspect AI player state, commands, and metrics during development and production debugging.

Start at `GET /admin?token=<ADMIN_API_TOKEN>` on the gateway: it links every
admin page and endpoint (forwarding the token), shows curl/ssh snippets for
ops actions and simulation loopback endpoints, and is kept complete by a test
against the registered routes. New `/admin/*` routes must be added to
`apps/realtime-gateway/src/admin-pages/admin-page-catalog.ts`.

## Authentication

The read-only diagnostic endpoints (`/admin/players`, `/admin/debug/ai`,
`/admin/debug/ai/decisions`, `/admin/debug/ai/recording-status`,
`/admin/runtime/metrics`, `/admin/runtime/dashboard`, `/admin`) accept any of
these credentials — pick whichever you actually have:

### Option A — your GitHub identity (works for any dev/agent with repo access, no provisioning needed)

Pass a GitHub token (a personal access token, or whatever token your dev/agent
tooling already uses to clone/push this repo) in the `X-Admin-Github-Token`
header. The gateway calls the GitHub API to confirm that token's user has at
least read access to `BenjaminWaye/border-empires`, and if so, authorizes the
request — no `ADMIN_API_TOKEN` involved at all.

```bash
curl -H "X-Admin-Github-Token: $GITHUB_TOKEN" \
  https://api-staging.borderempires.com/admin/debug/ai
```

This is the recommended path for the common case in this project: most
developers and agents run inside fresh, ephemeral sandboxed containers with
no persistent login and nothing carried over between sessions, but they
already have a GitHub token to work with the repo at all — so it doubles as
proof of identity here with nothing extra to distribute, sync, or rotate.
Access follows GitHub repo/org permissions directly: add or remove someone's
repo access and their ability to hit these endpoints changes with it,
automatically. See `apps/realtime-gateway/src/admin-auth/admin-auth.ts` for
the implementation (result is cached 5 minutes per token to avoid hammering
the GitHub API).

Destructive endpoints (`/admin/season/start-next`, `/admin/barbarians/seed`)
deliberately do **not** accept this path — they still require the static
token below, so a leaked/misused GitHub token can only read diagnostics,
never mutate game state. To check what map an environment is on (configured
size, the current season's generated size, AI count, rollover pending?), use
the read-only `/admin/world`. The rollover procedure is in
`docs/agents/deploys.md` ("Season rollover").

### Option A2 — an agent token minted from the /admin page (easiest from a phone)

Sign in with Google (the `ADMIN_EMAIL` account) at
`https://play.borderempires.com/admin` (or `staging.borderempires.com/admin`),
open **Agent token** (minting needs a sign-in from the last 10 minutes), pick a lifetime (1h, 24h, 7d or 30d) and copy the token.
Hand it to the agent as a network secret for that environment's gateway host
(`api.borderempires.com` / `api-staging.borderempires.com`), type Bearer, on a
personal agent environment (every session there gets the access) — never paste
it into chat or commit it. The agent then just calls:

```bash
curl -H "Authorization: Bearer $AGENT_TOKEN" https://api.borderempires.com/admin/world
```

Agent tokens reach every read-only endpoint (the same set as Option A,
including player insights), cannot mint more tokens, and are signed with a key
derived from `ADMIN_API_TOKEN`: rotating it revokes every token ever minted
(there is no per-token revocation), and staging tokens fail on production as
long as the two environments keep different `ADMIN_API_TOKEN` values. Minting
(`POST /admin/agent-token?ttlHours=24`) accepts only a recent Google sign-in or
the static token, and logs each token's nonce and expiry. Implementation:
`apps/realtime-gateway/src/admin-auth/admin-agent-token.ts`.

### Inspecting tiles: `GET /admin/tile`

`/admin/tile?x=524&y=298&radius=3&playerId=<id>` (read auth, so an agent token
works) returns the server's authoritative tiles around a coordinate: a
character grid (`T` town, `A` AFC, `F` fort, `O` observatory, `S` siege battery,
`B` relay beacon, `E` other economic structure, `*` other overlay, `~` sea,
`c` coastal sea, `^` mountain, `.` land, `x` no terrain sent) plus each tile's
terrain, owner and parsed structure overlays. With `playerId` it also runs the
sim's live-vision filter for that player (block by block, right after the full
view of the same block) and marks every tile `full`, `redacted` (returned but
some field differs from the full view, e.g. a lock-target stub; see
`hiddenFromPlayer`), `none`, or `unknown` (that block's player call failed),
with a matching `visibilityGrid`. `yieldRate` is only filled in for tiles owned
by whoever owns each 3x3 block's centre (sim behaviour), so don't read its
absence as zero income. That is the server's current vision, not the client's
fog memory; after a season ends the sim forces full visibility. Radius is 0-6;
it issues up to 50 sequential `FetchTileDetail` calls, so the gateway serves one
inspection at a time (429 otherwise). Failed or timed-out blocks show as `?`
with an `errors` entry. Implementation:
`apps/realtime-gateway/src/http-routes/register-admin-tile-route.ts`.

### Option B — the static `ADMIN_API_TOKEN` (needed for destructive endpoints, or as a fallback)

Source of truth is `/etc/border-empires/secrets.env` on each Hetzner server
(staging `178.105.133.33`, production `188.245.240.42`). Since most sessions
here have no root SSH access to fetch it live, the practical way to make
it available to a sandboxed dev/agent session is for whichever platform
provisions the sandbox to inject it as an environment variable at container
boot (e.g. Claude Code on the web: set it once in the environment's
configuration — every session spawned against that environment picks it up
automatically). A human with root SSH access can also read it directly:
`ssh root@<host> "grep '^ADMIN_API_TOKEN=' /etc/border-empires/secrets.env"`.

Rotation: update the server secret (and restart the app), then update the value stored in each
platform's environment config — there is no automatic propagation between
the two, so treat it as a manual (if infrequent) two-step rotation.

Use it as a Bearer token:
```bash
curl -H "Authorization: Bearer $ADMIN_API_TOKEN" \
  https://api-staging.borderempires.com/admin/debug/ai
```

---

## Endpoints

### `/admin/players` – Player State Snapshot
**GET** `/admin/players`  
**Auth**: Requires admin token

Returns basic resource state for all players:
- `gold` – Current gold in storage
- `incomePerMinute` – Economy generation rate
- `settledTiles` / `ownedTiles` – Territory control
- `techs` – Tech count
- `manpower`, `food`, `iron`, `crystal`, `supply` – Resource reserves
- `isAi` – Boolean flag

**Use when**: Checking resource levels, economy health, territory distribution.

```json
{
  "ok": true,
  "players": [
    {
      "id": "ai-1",
      "name": "Alden Vale",
      "isAi": true,
      "gold": 15760.80,
      "incomePerMinute": 125,
      "settledTiles": 42,
      "ownedTiles": 87,
      "techs": 5,
      "manpower": 500,
      "food": 200,
      "iron": 150,
      "crystal": 100,
      "supply": 300
    }
  ]
}
```

---

### `/admin/debug/ai` – AI Command History + Resources
**GET** `/admin/debug/ai`  
**Auth**: Requires admin token

Returns AI players with their last 5 commands and current state:
- `recentCommands` – Last 5 commands with type, ID, and timestamp
- Combined with resource state from `/admin/players`

**Use when**: Debugging AI decision-making, checking for stuck/silent AIs, verifying command execution.

---

### `/admin/debug/ai/decisions` – Decision-Making Diagnostics
**GET** `/admin/debug/ai/decisions?playerId=ai-1`  
**Auth**: Requires admin token

Returns detailed decision-scoring history for debugging wait_and_recover loops:
- `scores` – Score for each decision class (EXPAND, ATTACK, MUSTER, BUILD_DEFENSE, BUILD_ECONOMY, CHOOSE_TECH, WAIT)
- `winner` – Which decision won and its score
- `frontierState` – Counts of frontier opportunities: neutral, economic, town-support, scout, enemy, barbarian
- Resource state: gold, manpower, dev slot availability
- `canExpand` / `canAttack` flags
- `economicBuildCandidate` – The economic structure type (MINTWORKS/BANK/INCUBATION_ENGINE/etc.) the
  planner most recently proposed for this player, if any
- `economicBuildScore` – score of `economicBuildCandidate`. Coin buildings score 54–150,
  so a Manufactory near 54 means "first copy, nothing amplifying it".
- `economicSynergy` – fixed-size empire summary of the stacking/amplifier state the pick was
  scored against: `towns`, `manufactories`, `ancillaryDepots`, `ancillaryFactories`,
  `connectedTowns`, and `townsWith{TradeNexus,ClearingHouse,NeuralWorks,ReserveLattice}InReach`.
  Absent when the player has no TOWN-tier towns. See `docs/ai-economic-synergy-plan.md`.
- `lastRejection` – `{ commandType, code, message, at }` for the most recent runtime-rejected
  command from this player (e.g. `BUILD_ECONOMIC_STRUCTURE` rejected with "town already has
  incubation engine"). Use this to catch propose-then-reject loops that burn planner cycles without
  producing accepted commands.
- `needVector` – **Diagnostic-only, Phase 1 of `docs/ai-structure-building-rewrite-plan.md`.**
  Ten measured deficits in `[0, 1]` (`MANPOWER_THROUGHPUT`, `MANPOWER_CEILING`, `FOOD_SLOTS`,
  `TITANIUM_SLOTS`, `UMBRITE_SLOTS`, `CRYSTAL_SLOTS`, `GOLD`, `DEFENSE`, `OFFENSE`, `VICTORY`).
  Nothing in the planner scores or acts on these yet — this is purely "how starved is this AI
  on each axis right now," for validating the need model against live data before it's wired
  into build selection. `undefined` on any `planAutomationCommand` call that doesn't supply the
  four inputs it needs (manpower cap/regen, slot supply/demand) — the real `ai-runtime` path
  populates them, so only an isolated unit-test planner call omitting them will show `undefined`
  rather than real numbers. `system-runtime` (barbarian) players never show up in this endpoint
  at all: they run through a separate, simpler frontier-only planner
  (`system-job-barbarian-planner.ts`) that never calls `planAutomationCommand`, so no diagnostic
  entry — with or without `needVector` — is ever recorded for them.

**Use when**: AI is stuck in wait_and_recover with no commands. Shows exactly which decision classes scored 0 and why. Use `needVector` to see which axis (manpower throughput, a specific resource slot, gold, defense, offense, or victory-path progress) is actually starving the AI, independent of what it's currently doing about it.

Example: If `canExpand: false` and all EXPAND-related conditions zero, you'll see why expansion is blocked.

```json
{
  "ok": true,
  "aiPlayers": [
    {
      "playerId": "ai-1",
      "name": "Alden Vale",
      "gold": 15760.80,
      "incomePerMinute": 125,
      "settledTiles": 42,
      "ownedTiles": 87,
      "techs": 5,
      "recentCommands": [
        {
          "type": "BUILD_FORT",
          "commandId": "cmd-abc123",
          "issuedAt": 1720863456123
        },
        {
          "type": "SET_MUSTER",
          "commandId": "cmd-def456",
          "issuedAt": 1720863450000
        }
      ]
    }
  ]
}
```

---

### `/admin/runtime/metrics` – Prometheus Metrics
**GET** `/admin/runtime/metrics`  
**Auth**: Public (proxied from sim loopback)

Prometheus-format metrics including AI diagnostics:
- `sim_ai_autopilot_player_count` – Number of active AI players
- `sim_ai_noop_total` – AI commands by type (WAIT, SET_MUSTER, BUILD_FORT, ATTACK, etc.)
  - Grouped by player and action; high WAIT count = idle/waiting AI
- `sim_ai_player_gold{player_id}` – Current gold for each AI player (gauge, 1s cadence)
- `sim_ai_player_gold_capacity{player_id}` – Gold storage cap for each AI player (gauge)
  - `max(EMPIRE_STORAGE_FLOOR.GOLD, goldIncomePerMinute * STORAGE_MINUTES)`, `STORAGE_MINUTES = 720` (12h)
- `sim_ai_player_settled_tiles{player_id}` – Garrisoned tile count for each AI player (gauge)
- `sim_ai_player_owned_tiles{player_id}` – Owned tile count for each AI player (gauge)
- `sim_ai_expand_total{player_id}` – Cumulative accepted `EXPAND` commands per AI player (counter)
- `sim_ai_player_manpower{player_id}` / `sim_ai_player_manpower_cap{player_id}` / `sim_ai_player_manpower_regen_per_minute{player_id}` – Pool manpower (as last applied), its cap, and regen rate per AI player (gauges)
- `sim_ai_player_muster_flags{player_id}` / `sim_ai_player_muster_staged_manpower{player_id}` / `sim_ai_player_muster_flag_capacity{player_id}` – Active muster flags, manpower already staged inside them, and the sum of their caps (gauges). `capacity - staged` is the headroom the muster tick can still pull out of the pool
- `sim_ai_player_synergy{player_id,kind}` – Stacking/amplifier counts per AI player (gauges): `kind` is each `economicSynergy` field above (`manufactories`, `townsWithClearingHouseInReach`, …). Flat `manufactories` with zero `townsWithClearingHouseInReach` means the coin engine never got its amplifier
- `sim_event_loop_blocked_total` – Main thread blocking events
- `sim_snapshot_export_ms` – Snapshot export duration

**Use when**: Checking AI health, event loop pressure, command type distribution, or
whether an AI is actually growing (gaining tiles / spending gold) vs. just idling
with a rising gold balance.

Example grep for AI metrics:
```bash
curl -s http://localhost:8080/admin/runtime/metrics | grep sim_ai
```

Output:
```
sim_ai_autopilot_player_count 5
sim_ai_noop_total{player="ai-1",type="WAIT"} 45000
sim_ai_noop_total{player="ai-1",type="SET_MUSTER"} 1200
sim_ai_noop_total{player="ai-1",type="BUILD_FORT"} 1100
sim_ai_noop_total{player="ai-1",type="ATTACK"} 300
sim_ai_player_gold{player_id="ai-1"} 27856.4
sim_ai_player_gold_capacity{player_id="ai-1"} 45000
sim_ai_player_settled_tiles{player_id="ai-1"} 12
sim_ai_player_owned_tiles{player_id="ai-1"} 87
sim_ai_expand_total{player_id="ai-1"} 5
```

**Checking growth/spend velocity**: these are gauges/counters sampled once per
second, so use `rate()`/`increase()` in PromQL (or diff two curl snapshots
locally) rather than reading a single point:
- `increase(sim_ai_expand_total{player_id="ai-1"}[10m])` – EXPAND commands accepted in the last 10 minutes (zero = not growing).
- `sim_ai_player_gold{player_id="ai-1"} / sim_ai_player_gold_capacity{player_id="ai-1"}` – how close to the storage cap (sitting near 1.0 with no EXPAND growth suggests the AI isn't spending).
- A gold gauge that only ever rises (never dips) between planner ticks with no matching `BUILD_ECONOMIC_STRUCTURE`/`EXPAND` activity indicates the AI isn't spending its income.

---

## Debugging Workflow

### AI is idle / not taking actions
1. Check `/admin/players` → `gold`, `incomePerMinute` (resource starvation?)
2. Check `/admin/debug/ai` → `recentCommands` (last action timestamp)
3. Check `/admin/runtime/metrics` → `sim_ai_noop_total{type="WAIT"}` (% WAIT commands)

**Common causes**:
- Blocked waiting for resources (low income)
- Blocked in planner (waiting for next planning window)
- Stuck in wait_and_recover loop (see `sim_ai_noop_total`)

### AI commands not applying
1. Check `/admin/debug/ai` → `recentCommands` (were commands issued?)
2. Check command type in metrics → compare issued vs. accepted counts
3. Check logs for rejection reasons

### AI resource economy broken
1. Check `/admin/players` → `incomePerMinute`, resource reserves
2. Check whether garrisoned/owned tiles are reasonable for that AI
3. Check `/admin/runtime/metrics` → main thread lag (can starve economic calculations)

### AI gold is growing but the empire isn't (no tile/structure growth)
1. Poll `/admin/debug/ai` twice, ~60-90s apart → compare `settledTiles`/`ownedTiles`
   for each AI player; zero change over that window despite positive
   `incomePerMinute` is a real problem, not just "waiting for the next tick".
2. Check `sim_ai_expand_total{player_id}` via `increase(...[10m])` — zero means
   the AI hasn't had an EXPAND command accepted recently.
3. Check `sim_ai_player_gold` vs `sim_ai_player_gold_capacity` — gold sitting
   near the cap with no EXPAND/BUILD growth means the AI is accumulating but
   not spending.
4. Check `/admin/debug/ai/decisions?playerId=<id>` → `lastRejection` and
   `economicBuildCandidate` for why EXPAND/BUILD_ECONOMIC_STRUCTURE keeps
   getting proposed-and-rejected instead of accepted.

### Why WAIT won (`WAIT_*` reasons and `vetoReasons`)
When WAIT wins, `apps/simulation/src/ai/utility/wait-reasons.ts` names the blocker on
`sim_ai_noop_total{reason}` and on each decision diagnostic. A reach-capped AI's only way to grow
is a Relay Beacon, so the reason is the beacon's blocker:

| reason | meaning |
| --- | --- |
| `WAIT_BEACON_UNAFFORDABLE` | the next beacon's manpower (50 for the first 5, then 100) can't be paid |
| `WAIT_NO_BEACON_SITE` | affordable, but no site reaches new land |
| `WAIT_BOXED_IN_AT_PEACE` | no site, and the only neighbours are truce partners or allies |
| `WAIT_BEACON_ENEMY_AT_GATE` | a site exists but a hostile borders the frontier (outside WAR) |
| `WAIT_BEACON_LOW_VALUE` | the best site only reaches about one plain tile |

`/admin/debug/ai/decisions` also carries `vetoReasons` (first failing gate per vetoed class, e.g.
`ATTACK: "neighbors_at_peace"`, `BUILD_BEACON: "unaffordable"`) and
`frontierState.nonHostileCount` (bordering tiles held by truce partners or allies).
`BLOCKED_NO_REACHABLE_BEACON_SITE` is now only the fallback for a WAIT nothing above explains.

### AI has manpower-costly builds available but never builds (`BLOCKED_NO_REACHABLE_BEACON_SITE` / `WAIT`)
`BLOCKED_NO_REACHABLE_BEACON_SITE` is the fallback label for a `wait_and_recover`
tick with frontier tiles that the `WAIT_*` reasons above don't explain — it does not prove a
beacon-specific check failed.
Rule out manpower first: planner builds see `manpower - max(0, aiWarReserveManpower(cap) -
musterStagedManpower)` (reserve is at least `2 * ATTACK_MANPOWER_MIN` = 120; manpower already
staged in the AI's own muster flags counts toward it). Structure builds may additionally spend
pool manpower up to `aiBuildManpowerFloor()` (~50, 80 with regiments on, `ai-build-manpower-floor.ts`) even while the
reserve is unmet, and AI muster flags never draw the pool below that floor — so a 30-manpower
beacon should become affordable as soon as the pool reaches 30, regardless of the flag.
1. `sim_ai_player_manpower{player_id}` near zero and flat/sawtoothing, with
   `sim_ai_player_manpower_regen_per_minute` > 0, means something is draining
   the pool as fast as it regenerates.
2. `sim_ai_player_muster_flags` ≥ 1 with `sim_ai_player_muster_flag_capacity -
   sim_ai_player_muster_staged_manpower` > 0 means the muster tick
   (`runtime-muster-tick.ts`) is still pulling from the pool. For AIs this should now stop at
   the pool floor; a pool pinned near zero with headroom left means the floor is not applying
   (check `isAi` on the player).
3. `sim_ai_player_manpower` climbing toward `cap` with no flag headroom means manpower
   is not the blocker — look at dev slots and the decisions diagnostics instead.

---

## Notes

- **Planner internals / CPU profiling / dead-code hunting**: for the AI decision
  pipeline architecture, how to profile per-plan cost (`sim_ai_planner_phase_ms`),
  what the AI emits vs. computes, and how to find dead/wasteful AI work, see
  `docs/agents/topics/ai-planner.md`.
- **Known AI capability gaps** (not wired up, tracked intentionally — low priority):
  - The AI never builds **observatories**. `structure-command-planner.ts` only
    has economic/fort/siege builders; there is no observatory builder, so
    `BUILD_OBSERVATORY` is never emitted (it appears only in command-classifier
    lists). Wiring it up means adding a `chooseBestObservatoryBuild` and a
    `BUILD_OBSERVATORY` path in the planner/utility policy.
  - The AI never uses **crystal abilities** (`SKY_DOCK_BOMBARD` / Sky Dock
    Bombard, `AETHER_CONDENSER`, `HIGH_YIELD_AETHER_CONDENSER`). No AI code
    references them — the AI accumulates crystal but never spends it on abilities.
- **Busy Dev Slots**: Not exported via Prometheus; only visible in logs or if instrumented separately
- **Command latency**: `recentCommands` timestamps are issue time, not acceptance time
- **Metrics delay**: Prometheus metrics may lag 30–60 seconds in practice
- **Admin token**: Required for every read-only `/admin/*` endpoint, including `/admin/runtime/debug-bundle`
