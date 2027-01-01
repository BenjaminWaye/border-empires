# AI Planner

Status: maintained runbook

## Scope

How the AI decision pipeline is structured, how to profile its per-plan CPU
cost, what it actually emits vs. computes, and how to find dead/wasteful work in
it. The planner's steady-state CPU is the AI's baseline load on the single
shared vCPU — it's a direct contributor to login starvation, so keep it lean.
See `staging-login-cpu-contention.md` for the login-vs-CPU story.

## Architecture

- **`ai-planner-worker.ts`** runs in a `worker_threads` Worker (spawned by the
  bridge). Actual planning (`planAutomationCommand`) happens here, off the main
  sim thread. State is kept in-memory and updated via `sync_players` / `tile_deltas`.
- **`ai-command-producer-worker.ts`** is the *bridge* on the main sim thread:
  it owns the tick loop, posts `plan` requests to the worker, and submits the
  returned command. `request_plan_round_trip` (main-thread wrapper) ≈
  `planner_total` (worker-side) — the postMessage transport is cheap.
- **One worker serves all AI players.** The tick loop processes **one player
  per tick**, round-robin with a starvation guard (`ai-tick-fairness.ts`,
  `buildAiTickIterationOrder`). So AI is already staggered — do not "spread the
  AIs out" further; that's done.
- The decision itself is a small utility policy (`ai/utility/decisions.ts`):
  classes are **EXPAND, ATTACK, MUSTER, BUILD_DEFENSE, BUILD_ECONOMY,
  BUILD_BEACON, CHOOSE_TECH, WAIT**. There is **no SETTLE class** (see below).

## AI turns

Owner decision 2026-12-14 (`docs/gdd.md` §4, "AI Houses are rivals"). An AI
plans only during a turn (`ai-turn-schedule.ts`, wired through the worker
producer's `playerBudgetCheck` / `onCommand` / `onNoCommand` hooks in
`ai-turn-producer-options.ts`):

- A turn starts at the AI's own manpower refill (`nextManpowerRefillAtMs`)
  plus 30 s grace.
- It ends (`idle`) when 3 plans in a row return no command and at least 2 min
  have passed since its last command. Idleness is measured on plans, so time
  the producer spends not reaching the AI (human backlog, checkpoint, CPU
  budget) never ends a turn. An idle end is also held off until one full
  periodic player-sync cycle (`playerSyncIntervalMs` x AI count / batch size,
  plus 15 s) after the turn starts: manpower reaches the planner only when the
  player view is re-exported.
- `turn_cap` ends a turn after 2 h, a backstop for an AI whose submitted
  commands keep being rejected. Rejected commands still count as activity.
- Log line `simulation ai turn ended`: reason, turn length, command count,
  wake time, AIs asleep. Counter: `sim_ai_tick_throttled_total{reason="turn_ended"}`,
  once per turn end.
- While asleep the AI does not plan at all, so it does not counter-attack,
  build defences, or use a truce-expiry reserve until its next refill. Being
  attacked does not wake it: by owner decision it reacts through diplomacy.
- Turn state is in memory only: after a restart every AI starts a fresh turn.
- Not paused: gateway diplomacy (offer answers; `proactive-ai-diplomacy.ts`
  every 15 s), the system producer (barbarians, upkeep) and server-side
  territory automation.
- Only the worker producer (`SIMULATION_AI_WORKER=1`, staging and production)
  has turns; the in-process producer still plans continuously.
- `SIMULATION_AI_TURNS=0` switches turns off.

Why: an AI that had spent its refill re-planned every ~4 s for hours, every
plan a WAIT (House Kettleford, production 2026-12-14).

## AI defence

Owner decision 2026-12-14, after House Kettleford (production `ai-7`) spent
every refill on economy and lost garrisons to a stronger human neighbour:

- **Threat** (`ai-defence-threat.ts`): an AI House is threatened when a hostile
  neighbour (not an ally, truce partner or barbarian) has more available
  manpower (pool + staged muster) than it does, or took a tile from it in a
  won ATTACK within the last manpower-refill window (4 h).
  - Bordering owners: `ai-defence-threat-view.ts`, called from the planner
    player-view export for AI Houses only. It scans the whole territory edge
    (hot frontier first, then garrisoned and frontier tiles), capped at
    20,000 tiles (`sim_ai_border_scan_truncated_total` counts cut scans),
    cached per AI for 2 min plus a per-AI jitter (time only: its own
    topology changes too often to key on). The 8 strongest hostiles are kept.
  - Recent attacks: `ai-defence-threat-runtime.ts`, a wrapper inside
    `createAiProducerRuntime` that reads `COMBAT_RESOLVED` events into a
    TTL- and size-bounded tracker and attaches `defenceThreat` to every
    exported AI player view.
  - A rival's pool is read as stored: one not yet credited with its refill
    reads low until that player acts; the recent-attack half still fires.
  - Metrics: `sim_ai_defence_threatened{playerId}` (0/1),
    `sim_ai_recent_attack_tracker_size`,
    `sim_ai_recent_attack_tracker_evicted_total`.
- **Reserve**: while threatened, defence builds (Fort tiers and Palisades) may
  spend the whole pool, war reserve included
  (`spendableDefenceManpowerForPlanner`). Economy, Relay Beacons, Aether and
  EXPAND keep their reserved figures.
- **Palisades** (`build/defence-build-planner.ts`): `BUILD_DEFENSE` picks the
  best Fort tier when the AI has the tech, TITANIUM slots and manpower for it;
  otherwise, only while threatened, a Palisade (30 manpower, 1 FOOD slot, no
  tech), sent as `BUILD_ECONOMIC_STRUCTURE {structureType:"PALISADE"}`. While
  threatened, both go only on garrisons bordering a threatening House (any
  build candidate, not just the focus front), which bounds how much of the
  opened reserve and how many FOOD slots defence can take. A Palisade may
  share a tile with an economic structure, as the runtime allows. Its
  rejection cools `BUILD_DEFENSE`. A calm AI never builds Palisades and keeps
  attacking first. A Palisade tile is not upgraded to a Fort by the AI yet.
  The last free FOOD slot only goes to a Palisade on a town or dock.
- **Cover** (`build/defence-site-score.ts`): a site already inside another own
  fortification's perimeter scores 48 less (Palisade) or 96 less (Fort tiers),
  so a straight border gets a Palisade every other tile and ground a Fort
  covers gets none. One under construction counts. Palisade cover doesn't
  lower a Fort's score. Towns and docks are exempt.
- **Stale Palisades** (`build/palisade-removal.ts`): when FOOD is full, food
  relief removes a Palisade with no other owner within 2 tiles (the planner's
  view)
  (`REMOVE_STRUCTURE`, one at a time) before it switches off a working
  building, unless FOOD is short and
  every development slot is busy. It goes on at one
  free slot while a switched-off building needs a second to come back. Never on a town, dock or AFC tile, or where
  a surrounding tile is missing from the planner view. Count them with
  `sim_ai_command_total{type="REMOVE_STRUCTURE"}`.
- **Scoring** (`utility/decisions.ts`): a threat satisfies `BUILD_DEFENSE`'s
  enemy gate even when the frontier scan saw no enemy, floors its pressure
  term, adds the WAR boost, and, only while a defence build exists,
  suppresses `BUILD_ECONOMY` as WAR posture does (economic and food
  emergencies stay exempt).
- The recent-attack tracker is in memory: a restart forgets the last 4 h of
  attacks. Only the worker producer attaches the threat.
- The AI still plans only during its turn (above), so it fortifies at its
  next refill, not the moment it is hit.

- **Regiments** (2026-12-26, only while `REGIMENTS_ENABLED`):
  `ai-regiment-train-planner.ts` (since 2026-12-31 also a home guard: one regiment
  per home, two more beside a rival) runs in the preplan step and orders one
  TRAIN_REGIMENT at a time at the town or AFC nearest a hostile border (a
  hostile tile within 4), from manpower above the build floor plus the unmet
  war reserve. View: `ai-regiment-defence-view.ts`; counter
  `sim_ai_regiment_train_total{outcome}`. Worn regiments refill at home but keep
  the build floor (`regiment-refill.ts`). `ai-regiment-send-planner.ts` runs
  just before it: a flag with fewer than 2 regiments, or short of what a battle against regiments takes
  (`regimentWait` on its muster) gets one full regiment at a time
  (SEND_REGIMENT), any home may train for it, and a home always keeps one; counter
  `sim_ai_regiment_send_total{outcome}`.
- **Attacks on land regiments guard** (2026-12-27): AI flags
  (`muster-regiment-sizing.ts`, `aiBattleCost`) and planner attacks
  (`regiment-manual-attack.ts`) bring 2:1 manpower there instead of the tile's
  own cost, up to 80% of the manpower cap. A flag's odds score the battle, not
  the single roll. The planner's own odds (`ai-attack-odds-planner.ts`) don't
  see regiments: an attack it can't fund is refused with
  `INSUFFICIENT_REGIMENTS` and cools down like any other. Counters
  `sim_ai_battle_too_strong_total`, `sim_ai_battle_refused_total`.
- **Flags stand behind the border** (owner 2026-12-27, only while
  `REGIMENTS_ENABLED`): `ai-flag-site.ts` raises a flag up to 3 steps back from
  the launch tile through the House's own land: garrisoned land first, then the
  farthest from anyone else's land. It stood on the launch tile, so one beaten
  attack took the flag and all its regiments. The launch tile is used only when
  every tile behind it also touches someone else's land. An ADVANCE flag within
  those 3 steps serves the front, so no second one goes up beside it. Counter
  `sim_ai_flag_site_total{site}`.

## Arms and attack odds

Added 2026-12-26. AI Houses had no code path to a Weapons Factory and never
looked at the odds, so against a House with factories they fought at half
strength both ways, lost the staged manpower and usually the launch tile, and
stopped being a challenge. Same rules as humans, no hidden bonus.

- **Tech** (`tech-domain-bridge/ai-tech-priorities.ts`): `masonry` and
  `leatherworking` (the two factory modules) score 45, +30 with an own
  Titanium / Umbrite deposit. They used to score 0 and came last.
- **Factories** (`build/arms-build-planner.ts`): one of each type, Titanium
  first. Later copies add a few percent, so the AI builds none. `BUILD_DEFENSE`
  emits it as `BUILD_ECONOMIC_STRUCTURE` ahead of a Fort, on the same terms
  (rival House in reach or threatened; threatened spends the war reserve).
  Missing either type a rival owns costs the full penalty, so a threatened House
  that can't field the rival's other type builds the Fort first
  (`armsBuildCanCloseGap`). It needs a
  free Titanium / Umbrite slot, which `build/refinery-build-planner.ts` supplies.
- **Planner odds** (`ai-attack-odds-planner.ts`): each hostile neighbour in the
  player view, dock-linked ones included (`overseas`, never a border threat),
  carries `attackModifiers` (tech, factories, relics), and the shared
  combat preview gives the odds. Below 25% (`ai-attack-odds-policy.ts`) a rival
  tile is `poorOdds`: `enemyAttack` picks it only when nothing better is in
  reach, and then neither ATTACK nor MUSTER acts (veto reason `poor_odds`).
  `attack`, which feeds pressure and posture, is unchanged.
- **Flag odds** (`../ai-attack-odds/ai-attack-odds-runtime.ts`): an AI flag
  passes over rival tiles below 20%, using the same terms as the real roll
  (`runtime-attack-combat.ts`). After 10 minutes with nothing better in reach it
  is struck and its manpower refunded.
- **Memory** (`../ai-attack-odds/poor-odds-memory.ts`): the planner's worker can't
  see hills, rivers, shields, dormant forts, AFC sites or relic cover, so it can
  like a tile the flag won't touch. The tiles a struck flag turned down go back to
  the planner as `poorOddsTargetKeys` and count as poor for an hour, or until they
  change hands. Without it the same flag is raised and struck in a loop. In memory
  only, at most 256 tiles per House.
- Never weighed: undefended frontier (it falls without a fight), Insurgents,
  Planetary Defense camps, and flags owned by humans.
- Metrics: `sim_ai_poor_odds_target_total`, `sim_ai_arms_build_no_site_total`,
  `sim_ai_flag_poor_odds_target_skipped_total`,
  `sim_ai_flag_poor_odds_disbanded_total`, `sim_ai_poor_odds_remembered_total`,
  `sim_ai_poor_odds_memory_evicted_total`. Diagnostic: `armsBuildCandidate`,
  `poorOddsTargetCount`.
- Known limit: an AI without the Titanium and Umbrite access to match a rival's
  factory types stays at half strength against it, so it leaves
  the garrisons of a factory-armed House alone and only takes its frontier. It
  also never commits extra manpower to improve its odds.

## Profiling per-plan cost

`sim_ai_planner_phase_ms{phase=...}` (p50/p95/p99) breaks a plan into phases.
Scrape it through an SSH tunnel to the server's loopback metrics port:

```bash
ssh -L 50052:127.0.0.1:50052 deploy@178.105.133.33   # staging; leave open
curl -s http://127.0.0.1:50052/metrics | grep sim_ai_planner_phase_ms
```

Load-bearing phases (do NOT cut — each produces real commands):
- `planner_choose_frontier` + `analyze_iter_total` / `analyze_per_candidate` —
  the EXPAND/ATTACK target scan in `frontier-command-planner.ts`. This is the
  AI's primary action selection. Already bounded (`NARROW_ANALYZE_MAX_CANDIDATES`,
  spatial-focus restriction).
- `planner_total` = sum of the worker-side phases.

Note: `sim_tick_duration_ms{source=ai}` p99 can be much larger than
`request_plan_round_trip` p99 under load — the gap is **CPU-starvation
wall-clock inflation** on the oversubscribed vCPU, not planner code cost.

## What the AI actually emits (grep this to spot dead work)

Emitters: `EXPAND`, `ATTACK`, `SET_MUSTER`/`ADVANCE`, `CHOOSE_TECH`,
`CHOOSE_DOMAIN`, `BUILD_FORT`, `BUILD_ECONOMIC_STRUCTURE`,
`BUILD_SIEGE_BATTERY`, `SETTLE`, `ASSIGN_REFINERY_FIELD`; the main-thread AFC recovery
ticker (15s) emits `BUILD_AFC` (`ai-afc-recovery.ts`) and `CALL_DOWN_AFC`
(`ai-afc-call-down.ts`, Orbital Drop Clearance, bounded cursor scan); barbarian planner:
`EXPAND`, `ATTACK`, `UNCAPTURE_TILE`.

The bounded tactical interrupt (`ai-aether-planner.ts`) also emits
`BUILD_OBSERVATORY`, `AETHER_LANCE`, `AETHER_EMP`, `SIPHON_TILE`, `CANCEL_SIPHON`,
`CAST_AETHER_BRIDGE`, `CAST_AETHER_WALL`, `CREATE_MOUNTAIN`, and `REMOVE_MOUNTAIN`.
Worker mode emits `SURVEY_SWEEP` only with a result consumer; the direct fallback
keeps that cast disabled. `REVEAL_EMPIRE` and `REVEAL_EMPIRE_STATS` remain disabled
until their intelligence changes decisions. Tower builds require an installed
AFC module, CRYSTAL capacity, development capacity and a useful visible front.

`ai-tactical-view.ts` projects existing per-player visibility around at most 16
sampled focus origins (at most 1,936 visibility reads), without selecting concrete
targets in snapshot builders. The worker's shared tile cache is filtered through
that player's visibility mask before tactical selection. Tactical scope changes
backfill incrementally without rebuilding territory relevance. Diagnostics include
`tacticalAction`, `tacticalVisibleTileCount`, and `tacticalOmittedOriginCount`.
Known shields are avoided; unseen shields remain authoritative runtime rejections.
Concrete rejected actions expire after 10 seconds or a world revision, and do not
suppress unrelated FOOD producers or free relays.

The gateway owns proactive diplomacy (`proactive-ai-diplomacy.ts`): one AI per
15-second evaluation, at most one offer, existing durable SocialState and responder.
No diplomacy request store is added to the simulation. See
[AI progression review and implementation](../../ai-progression-improvements-plan.md).

Town refineries (territory-development-plan.md Phase 2): `build/refinery-build-planner.ts`
adds refinery and booster candidates to `chooseBestEconomicBuild` (a refinery
build carries `fieldX`/`fieldY`, re-checked with the shared
`chooseRefineryField`), and `refinery-reassign-planner.ts` runs beside the
aether interrupt to emit `ASSIGN_REFINERY_FIELD` for an idle refinery. Both
read only the AI's towns (town-economy keys or build-candidate towns, at most
64) and their support rings, never the whole territory; the reassign pass is
skipped when the cached structure counts show no refinery. Planner tiles carry
the record's `refineryField` (`toPlannerTileView`, `parseEconomicStructure`).
A refinery is never built if its new slots would lift free slots to
`SURPLUS_PRODUCER_MIN_HEADROOM`, the point where FOOD relief switches
refineries off again. Scores: `docs/game-mechanics.md` §11.

`evaluateSettlementCandidate` still classifies frontier tiles; it remains live.

**`SETTLE` is no longer human-client-only** (fixed-borders-via-reach plan):
`BUILD_BEACON`'s `executeClass` branch (`ai/utility/utility-dispatch.ts`)
emits `SETTLE` on a FRONTIER `RELAY_BEACON` site before the build itself can
land — `RELAY_BEACON_SPEC`'s placement rule requires `SETTLED`. There is
still no standalone SETTLE *decision class* (deliberately — see below); this
is the one narrow, purpose-built exception, not a general garrison-everything
policy.

## Already-removed dead work (don't re-flag)

- **Settlement-candidate selection** (#953): `choose_settlement` scanned ~1,500
  frontier tiles twice (~453ms p99) purely to feed scoring nudges for a SETTLE
  command the AI never emits. Removed.
- **Discarded training records** (#956): `buildAiTrainingRecord` (sorts full
  owned/frontier arrays) ran every plan even when
  `SIMULATION_AI_TRAINING_RECORD_PATH` is unset (staging/prod). Now gated on
  `aiTrainingRecorder.enabled`.
- **Town-support scans** (#950): the 3×-redundant neighbor scans in
  `chooseBestEconomicBuild` were already optimized into `town-support-lookup.ts`.
  The `townSupportOrigins` filter reads stored `supportMax`/`supportCurrent` and
  is a cheap bounded filter over `buildCandidateTiles` — **not** a removal
  candidate. (Earlier audits wrongly flagged it; verify before re-flagging.)
- **Town-economy view** (`ai/build/town-economy-view.ts`, built by
  `runtime/runtime-town-economy-view.ts`): one support-ring scan per town,
  memoised per cached town-network object and capped at 64 towns. It feeds
  economic synergy scoring (`ai/build/economic-synergy-scoring.ts`,
  `docs/ai-economic-synergy-plan.md`). Keep it on the cached network; don't
  add a map walk.
  Each entry also carries `biotaShortSlots` from the player's cached biota
  allocation (`ManpowerStructureBonus.biotaTownSupply`, passed by the AI
  advisor as `biotaTownSupply`; the memo rebuilds when that allocation object
  changes). The scorer proposes a Vivarium only in a town that is short.

## How to find dead / wasteful AI code

The one habit: **for every non-trivial computation, name the command it
changes. If you can't, it's a suspect.** Concretely:

1. **Trace outputs to a command.** Follow a computed value forward. If it only
   feeds diagnostics/metrics/scoring-nudges and never flips the chosen command,
   it's dead weight (this is exactly how `choose_settlement` was caught).
2. **Grep command emitters vs. types.** `grep -rn 'type: "X"'` per command type;
   if a type is only constructed by the client (or not at all on the AI path),
   AI code computing for it may be dead; check the tactical and utility emitters.
3. **Compute-then-discard when a flag is off.** Check that a feature flag gates
   the *compute*, not just the output. `buildAiTrainingRecord` was passed as the
   argument to a no-op recorder — the build ran regardless (caught #956).
4. **Unused exports.** From `apps/simulation/src/ai/`, list `^export` names and
   grep each repo-wide (`grep -rlw`, include tests); zero external hits +
   `internal-uses=0` = genuinely dead. Beware: "used only in tests" or "used
   internally" is over-exported, not dead — verify before deleting.
5. **Rank `sim_ai_planner_phase_ms` and interrogate the top phases.** Any
   expensive phase you can't tie to a gameplay output is a suspect.

As of 2026-07-16 the recurring-CPU dead code is spent — remaining finds are cold
(unused types/helpers). Further real gains need structural levers (worker-thread
consolidation, planning cadence), not deletion.

## Known pitfalls

- **The planner's gold income is an estimate; keep it on the rescaled rates.**
  `PlayerRuntimeSummary.goldIncomePerMinute` (`player-runtime-summary.ts`)
  feeds the AI planner view and `/admin/players`; the authoritative figure is
  `buildPlayerUpdateEconomySnapshot`. The estimate kept the pre-
  `GOLD_RESCALE_DIVISOR` (288) per-tier rates, so staging AIs saw ~28 gold/min
  while earning ~0.1/min and their GOLD need read 0 (2026-11-01). It now uses
  the same base constants; `player-runtime-summary.test.ts` pins them together.
  Check gold over time (sample `/admin/players`) before trusting
  `incomePerMinute`.
- **Re-enabling a FOOD-relief beacon needs headroom beyond its own slot.** A
  manually-disabled beacon is excluded from FOOD demand, so the headroom after
  disabling it is exactly the slot it takes back. Re-enabling there lands on
  `supply === demand` (exhausted) and loops; staging ai-10/ai-19 toggled
  `SET_CONVERTER_STRUCTURE_ENABLED` every ~5s for hours (`food-slot-relief.ts`).
- **Read WAIT through its reason, not `vetoedClasses`.** See
  `docs/AI_DEBUGGING.md` "Why WAIT won"; when changing a veto in
  `utility/decisions.ts`, change its mirror in `utility/wait-reasons.ts`.

- **Victory progress must come from world standings, not self-relative
  targets.** `victory-path-scoring.ts`'s heuristic fallback compares an AI
  with itself (towns vs settled/5, 6 tiles of a resource, 3 docks), so every
  AI read as already winning, locked onto its path and reported
  `needVector.VICTORY = 0` (prod season-13, 2026-10-27). The worker producer
  now attaches real progress (`ai-victory-standings.ts`); check a decision
  diagnostic's `victoryPath.source` is `"world"` before trusting its
  progress. The direct (non-worker) planner still uses the heuristic.
- **Economic Ascendancy changes what an AI builds (2026-12-20).** While an
  AI's last chosen path is `ECONOMIC_HEGEMONY` and it has world progress for
  it, including while holding the met condition (`economicVictoryProgressFor`
  / `pursuingEconomicVictory`, `ai/build/build-need-vector.ts`): GOLD need is
  at least `1 - progress` (the per-tile gold target is met early, far short
  of the 55% income share); coin-chain synergy scores (Manufactory, Clearing
  House, Trade Nexus) get `ECONOMIC_FOCUS_COIN_BONUS` (+40) up to
  `ECONOMIC_FOCUS_COIN_CEILING` (155). That beats a moderate manpower need
  but not an acute standalone Ancillary Factory need (~117), nor the
  food-crisis Incubation Engine (160). BUILD_ECONOMY's urgency term rises only
  when this tick's path is `ECONOMIC_HEGEMONY` and the chosen build is a
  coin-chain build (`COIN_CHAIN_TYPES`, `utility-dispatch.ts`), so the
  decision and the build focus can't disagree. The heuristic fallback never
  sets the build focus. EXPAND with a real prize still outranks BUILD_ECONOMY.
- **The AI never builds Ancillary Depots (2026-12-20).** A Depot only raises
  the manpower cap. MANPOWER_CEILING need is only > 0 with the pool at cap
  (peace: muster flags drain it in war); a flag grows past its 150 floor only
  above a 1500 cap and the AI never presses Expand Capacity; and the war
  reserve, `max(120, 10% of cap)`, grows with the cap. Each Depot would still
  take a FOOD slot. Reserve Lattice is still proposed to lift Depots it
  already holds.
- **AIs gang up on a season-victory threat (`ai-victory-focus.ts`).** From
  the same objectives, each leader holding a condition gets focus weight 1
  and one at >=70% progress up to 0.6; every other AI's planner view gets
  that map (never itself) as `victoryFocusTargets`. The frontier scorer adds
  `450 * weight` to that player's tiles for selection only: it is recorded
  as `victoryFocusBonus` and removed by `threatScoreOf` before the score is
  read as pressure (`pressureAttackScore`, path scoring), otherwise a
  leader's lone tile read as a core threat and latched BREAK/WAR. Stalemated
  tiles get no bonus, so they can't pin `enemyAttack`. ATTACK/MUSTER get `+0.35 *
  weight` after the consideration product (never reviving a veto). Weight 1
  also lifts ATTACK's CONTAIN/TRUCE posture veto (mirrored in
  `wait-reasons.ts`). Truce partners and allies are still skipped. Worker
  planner only, like the standings.
- **Food-relief re-enable must target SETTLED tiles.** The runtime refuses
  to enable a structure on any other tile, and the rejection only cools the
  class down for 10s, so a FRONTIER beacon was retried forever (15 of 20 prod
  AIs, 2026-10-27).

- **Relay ocean filtering must retain water inside existing reach.**
  `relay-beacon-command-planner.ts` excludes existing reach from new-coverage
  credit, but must still classify visible water there for
  `markOceanShadowedFog`. Skipping those cells before reading terrain erases
  the ocean barrier and lets nearby coastal relays repeatedly score offshore
  fog as fresh land. Keep coverage eligibility separate from terrain evidence.
  Never use worker `terrainAt` to solve this: the worker lacks the season seed
  and that previously deadlocked exploration. Regression coverage lives in
  `relay-beacon-coastal-reach.test.ts`, including wraparound, inland fog,
  narrow straits, known prizes and bounded lookup work.

- **Own relay beacons keep `MIN_OWN_BEACON_SPACING` apart.** The pending-
  outpost overlap veto only covers beacons still under construction, and a
  build finishes in about a minute; after that a site two tiles along the
  border could win again on fog cells poking past the first beacon's box
  (staging season-40 ai-18: ~25 beacons ringing a 151-tile island). Rules
  live in `relay-beacon-site-rules.ts`. The floor applies only to
  exploration-only sites: one whose new reach holds an unowned prize
  (resource, town, dock, wonder) is exempt, so a relay that only adds a few
  fish tiles still gets built. It counts every own beacon except one being
  demolished or one disabled for any reason other than FOOD relief
  (`inactiveReason: "manual"` on a SETTLED tile — the only place the AI's
  re-enable is accepted), and is set to `OUTPOST_REACH_RADIUS`: a FRONTIER
  site must be inside reach to be garrisoned, so the next beacon in a chain can
  sit at most one radius from the last. There is deliberately no minimum on
  how much new ground a site adds — a chain step along a 3-wide isthmus only
  opens ~15 tiles. Skips show as
  `sim_ai_relay_beacon_site_skipped_total{reason="spacing"}`. Tests that
  need overlapping reach next to a relay use a town as the anchor instead
  (siege batteries hold no reach). Regression coverage: `relay-beacon-spacing.test.ts`.

- **Out-of-reach dock crossings are a planner fallback.** EXPAND is never
  runtime reach-gated (game-domain validation ignores `isInReach`); the
  planner's reach gate in `frontier-command-planner.ts` is AI policy, because
  out-of-reach land can't be garrisoned. Dock tiles are the exception —
  auto-garrison exempts town/dock tiles from reach — so the planner defers
  out-of-reach dock crossings and scores them only when the scan finds no
  in-reach neutral target (deferring keeps healthy AIs from hopping docks
  early). Its >150-origin border prefilter must also keep linked docks.
  Gating them outright left saturated-island AIs on WAIT with
  `BLOCKED_NO_REACHABLE_BEACON_SITE`. That label is the generic "has
  frontier, no action" fallback in `automation-action-admission.ts`, not
  proof a beacon was the missing move. Regression coverage:
  `frontier-command-planner-dock-reach.test.ts`.

- **An isolated House claims a short strip past its reach (2027-01-01).**
  Production ai-4 House Emberwick sat on a full 9,046 manpower for six days:
  all land in reach taken, FOOD full, and House Pellbrook three unclaimed
  tiles past its reach, which the reach gate above kept it from crossing.
  `reach-strip-claim.ts` turns a settled WAIT (not a busy build slot, a
  refused action or a cooldown) into one EXPAND past reach when no other owner
  is in contact (dock links and truced Houses included), the land in reach is
  about used up (unclaimed plots touching the House at most 2% of its frontier,
  never under 5), and its pool is at least half full. A breadth-first search
  over the land just past its reach finds routes to unseen ground, at most
  `REACH_STRIP_MAX_TILES` (5, one beacon's reach) claims out. It takes the
  deepest route, then the one furthest from strips already run, and skips ends
  within `REACH_STRIP_SPACING` (5) of an equally deep one, so strips spread
  round the border. With no rival in range the total is bounded by the border's
  length: 20 claims on Emberwick's map, 192 for a 59x59 House on open land.
  Spacing 10 missed Pellbrook in the replay. Contact ends it and ATTACK/MUSTER
  take over.
  It reads only the terrain of ground it can't see, never its owner: the
  worker's `tilesByKey` is shared by every AI, so it holds tiles the House has
  no sight of. The diagnostic keeps `utilityWinner: WAIT` and adds
  `reachStripClaim` (`/admin/debug/ai/decisions`), counted in
  `sim_ai_reach_strip_claim_total`.
  Regression coverage: `reach-strip-claim.test.ts`.

- **Beacons must be able to bridge the AI's own out-of-reach frontier.** EXPAND
  is never runtime reach-gated, so an AI can hold a wide FRONTIER band outside
  its reach (prod 2026-10-28: ai-9 680 reach / 1,396 owned, ai-5 1,282 / 2,902).
  `estimateNewReachCoverage` only credits unowned land, and legal beacon sites
  are SETTLED or in-reach FRONTIER, so a band deeper than
  `OUTPOST_REACH_RADIUS` left no site and the AI sat on WAIT with
  `BLOCKED_NO_REACHABLE_BEACON_SITE`. `chooseBestRelayBeaconBuild` now falls
  back to a bridge site (most own out-of-reach FRONTIER in its box,
  `BRIDGE_SITE_VALUE`) when no site reaches unowned land. Its in-reach "nested
  site" veto also lets through a band of plain land wider than one box edge
  (`COVERAGE_SLIVER_TILES`); before, an in-reach site needed a prize or fog,
  so an explored map with no resources in range could never be beaconed into.
  Regression coverage: `relay-beacon-frontier-bridge.test.ts`.

- The AI decision-diagnostics buffer (`recordAiDecisionDiagnosticFromPlanner`)
  looks like write-only "record-then-never-read" — but it **is** read via the
  `GetAiDecisionDiagnostics` RPC (`/admin/debug/ai/decisions`). Not dead.
- `frontPosture`/attack-gating thresholds live in
  `automation-strategic-snapshot.ts` and have several branches — read the
  function, don't trust a single restated threshold.
- **Waste-inclusive aggregate counts silently gate unrelated decision classes**
  (staging incident, ai-4/ai-1 permanently on WAIT with gold above cap and a
  ready `economicBuildCandidate`): `expansionOpportunityCount` in
  `utility-dispatch.ts` includes waste-classified plain neutrals (tiles
  `EXPAND` itself refuses via `hasActionableNonWasteExpand`). Any *other*
  decision class that uses it as an "expansion is available, defer to it"
  suppression term (e.g. `scoreBuildEconomy`, at the time) gets suppressed by
  tiles that were never actually available. `expansionOpportunityCount`
  itself is still correct for EXPAND's own linear-signal term, since EXPAND's
  veto already gates the waste-only case first. The lesson generalizes: when
  wiring a new consideration off an existing aggregate field, check whether
  that field's *inclusions* still match the new consumer's definition of
  "available."
  — The original fix was a second field, `nonWasteExpansionOpportunityCount`
  (waste excluded), used only by `scoreBuildEconomy`'s suppression term. That
  field was removed (docs/ai-structure-building-rewrite-plan.md's
  reach-consideration work) once the fixed-borders-via-reach plan made
  `scoreBuildEconomy` stop suppressing on expansion-opportunity at all —
  EXPAND no longer consumes a dev slot and is now reach-capped, so it isn't
  actually competing with a build for the same resource the way it did when
  this incident happened. If a future consideration needs a waste-excluded
  aggregate again, `git log -p -- apps/simulation/src/ai/utility/decisions.ts`
  has the original formula (`Math.max(0, frontierNeutralTargetCount -
  frontierOpportunityWaste) + frontierOpportunityEconomic + ...`).
- **`restrictToFocus`'s unfiltered-fallback silently defeats
  `ai-spatial-focus.ts`'s rotation** (same staging incident): `restrictToFocus`
  (in `automation-command-planner.ts`) widens to the full unfiltered candidate
  list whenever the current focus front has zero overlap with the candidate
  set — by design, so a bad focus never starves the AI entirely. But feeding a
  result found *only* via that widening into `scanFoundActionableCandidate`
  (which drives `ai-spatial-focus.ts`'s unproductive-streak rotation) makes
  every front look "productive" forever, since the widened scan effectively
  re-scans the whole empire regardless of which front is nominally active.
  For a large empire this pins the focus origin on the same dead 256-tile
  window for 10+ minutes (confirmed live: identical `neighborCandidateTotal`
  and `economicBuildCandidate` across 5.5 minutes of polling, well past the
  60-75s soft-expiry). Fixed by tracking whether each `restrictToFocus` call
  relevant to the productivity signal actually had to widen
  (`frontierScanUsedFocusFallback` / `buildScanUsedFocusFallback`) and
  excluding fallback-sourced results from `scanFoundActionableCandidate` —
  command *execution* still uses the widened candidate regardless (finding a
  real, distant candidate and building it is correct), only the "is *this*
  front worth staying on" signal changes.
- **`spatialFocusFront` is never wired into the worker-based AI planning
  path** (`ai-planner-worker.ts` / `PlannerPlayerView`) — it's only computed
  and passed in `runtime.ts`'s direct/non-worker `planAutomationCommand`
  call. Staging runs with `SIMULATION_AI_WORKER=1`, so on staging
  `focusFront` is *always* `undefined` and `restrictToFocus` never actually
  restricts anything — the real EXPAND-stall driver there was origin
  *selection* (see next entry), not focus-front scoping. Check which path is
  active (`SIMULATION_AI_WORKER` env var) before assuming spatial-focus code
  is in effect.
- **`baseFrontierOrigins` is winner-take-all across categories, not a union**
  (`hotFrontierTiles ?? strategicFrontierTiles ?? frontierTiles ?? ownedTiles`,
  `automation-command-planner.ts`): if `hotFrontierTiles` is non-empty
  *anywhere* in the empire (one hostile/strategic-neutral neighbor is
  enough), the narrow scan origin set becomes *only* that hot tile's
  neighbors — every calm/scoutable segment of the frontier is invisible that
  tick, regardless of empire size. Confirmed live: ai-1's narrow scan
  (`neighborCandidateTotal: 8`) evaluated exactly one origin's 8-neighbor
  set, nowhere near a real GEMS resource sitting 4 tiles from its actual
  frontier. The broad-fallback fix (previous entry, this file) recovers this
  *only* when the narrow scan is also unactionable — if the hot origin finds
  *anything* (even a low-value target), the broad fallback's
  `!frontierAnalysisActionable` gate never fires and the rest of the empire
  stays permanently unscanned. Not yet fixed — flagged for follow-up; any
  fix needs CPU-impact analysis per `docs/agents/ai-guardrails.md` before
  broadening how often/far the broad fallback runs.
- **`chooseBestFortBuild`/`chooseBestSiegeBatteryBuild` affordability
  prechecks were tier-unaware** (`structure-command-planner.ts`): they
  hardcoded the base-tier IRON/SUPPLY/gold cost (e.g. 45 iron for FORT)
  regardless of tech, but `runtime-structure-command-handlers.ts` always
  builds the player's *best available* tier via `bestFortTierForTech`/
  `bestSiegeTierForTech` (IRON_BASTION/THUNDER_BASTION, SIEGE_TOWER/
  DREAD_TOWER — up to 4x the base cost). A player with the relevant tech and
  partial resources passed the AI's stale check but was rejected by the
  runtime every time. Confirmed live: ai-5 had 74/74 `BUILD_FORT` commands
  rejected with "insufficient IRON for fort," forever. Fixed by resolving
  the actual tier via the same `bestFortTierForTech`/`bestSiegeTierForTech`
  helpers the runtime uses, before checking affordability. Also: neither
  structure's gold cost actually scales with existing owned count at
  runtime (unlike economic structures) — `ownedStructureCounts`-based gold
  scaling in the AI's old precheck was dead/incorrect for these two types.
- **Staging season-41 expansion stall (2026-11-09)** — 25.5% of land ended
  unclaimed. Evidence came from the staging SQLite snapshot (`commands` +
  `command_results` keep the last ~46h; `world_snapshots` has final tiles).
  Four causes, all fixed in one branch:
  - *Unfundable attacks*: `attackReady` checks the raw manpower pool, but every
    non-barbarian ATTACK is paid from a muster flag within 10 tiles
    (`resolveMusterSource`). ~85k `INSUFFICIENT_MUSTER` rejections; one AI hit
    one tile 1,723 times. `ai-attack-muster-funding.ts` now mirrors the
    runtime rule (floor cost, ignores reservations, fails open when flag data
    is missing) and `utility-dispatch.ts` drops unfunded attack candidates.
  - *Beacon veto*: BUILD_BEACON was vetoed by any enemy tile on the scanned
    frontier, which is empire-wide (hot origins win), so one contested border
    froze beacons everywhere. Now `beaconBlockedByEnemy` = core threat and not
    WAR (`decisions.ts`, also used by `wait-reasons.ts`).
  - *FOOD relief order*: relief switched off a land-holding beacon first, even
    at exactly-full FOOD, and the freed slot went to the next economic build
    (185 AI beacons off, 253 Manufactories on). Free tiers (surplus
    MINE/UMBRITE_RIG, now town refineries, beacons fully covered by other anchors, FOOD-dormant
    consumers) always run; costly tiers (working building, then land-holding
    beacon, then town) only in a real deficit or when a beacon site exists
    with one more FOOD slot (`beaconWaitingOnFood`, a lazy second beacon
    scan). Non-beacon consumers switched off by relief are re-enabled once
    FOOD has a slot to spare (`food-slot-relief-surplus.ts`).
  - *Hydroworks placement*: scored on FOOD need alone; 33/34 AI Hydroworks
    boosted no new Hydrogarden. `build/hydroworks-placement.ts` requires an own
    garden within `HYDROWORKS_RADIUS` − 2 of the town that no existing
    Hydroworks reaches (it goes on town plots since 2026-12-31).
  - *No FOOD buying*: resource supply trades (`resource-supply-trades/`) let
    Houses export spare FOOD, and an AI accepts a fair offer, but no AI ever
    asked. `apps/realtime-gateway/src/proactive-ai-resource-trade/` now runs on
    the 15s proactive diplomacy tick: an AI at or below zero FOOD headroom with
    no pending offer asks up to 4 Houses (other AIs first, then human
    neighbours) for 1-3 FOOD slots, paying a surplus resource of at least equal
    daily value or a day's value in coin; 6h per-target cooldown. The AI ends
    its own FOOD purchase after 24h (the sim ignores `supplyDurationHours`, so
    agreements never expire otherwise) to stay under the 16-agreement cap.
    An AI with no FOOD to buy instead sells up to 3 spare upkeep slots (keeping
    2) to a neighbouring player out of them, for a day's value; it ends those
    sales after 24h too (`ai-surplus-sale.ts`).
    Attacking a House ends every supply agreement between the two (sim:
    `runtime-frontier-command.ts` → `RuntimeResourceSupply.cancelBetween`), so an
    AI that attacks its FOOD supplier loses that FOOD. The attack planner does
    not see supply agreements and does not discount suppliers; the AI simply
    asks another House on a later tick. Feeding agreements into the planner
    view would be needed to score suppliers lower.
  Each beacon past the first five costs a FOOD slot, so FOOD supply is the
  real ceiling on AI expansion.

- **MUSTER funds Insurgent attacks too (2026-12-05).** Attacks on Insurgent
  (`barbarian-1`) tiles are muster-funded since 2026-10-21, but MUSTER only
  planted flags against a rival House (`hasWeakEnemyBorder`), so a House
  bordering only Insurgents could never attack them: staging ai-12 House
  Tinmarch had 737 manpower after a refill, every Insurgent attack
  `attackUnfunded`, MUSTER vetoed `no_weak_enemy_border`, WAIT forever. MUSTER
  now also fires on `insurgentMusterNeeded` (the selected Insurgent attack has
  no own flag in range) and plants a HOLD flag on that attack's launch tile
  (HOLD, so it never auto-fires on a rival House the planner did not choose to
  fight). It never takes the last free flag slot, it is tried when the rival
  front already has its flag, and a stalemated rival target does not veto it.
  Once the flag is in range the attack is funded, ATTACK runs it and MUSTER
  stops scoring; `aiFlagHasTargetInReach` keeps the flag while Insurgents
  remain. `utilityGates.insurgentMusterNeeded` shows the gate. Regression coverage:
  `utility/utility-dispatch-insurgent-muster.test.ts`.

- **EXPAND costs the same everywhere (2026-12-31).** 10 manpower a tile, 5 with
  Expansion Doctrine (`apps/simulation/src/expand-manpower-price/`), so the
  runtime charge, the client and every AI planner agree. Distance no longer
  makes a claim dearer (it did from 2026-12-05). The machinery that weighed the
  surcharge is still in place and reads 0 while `EXPAND_COST_PER_TILE` is 0:
  `ai-expand-pricing.ts` subtracts 4 selection score per manpower above base,
  and `expandPriceFactor` in `decisions.ts` scales EXPAND's utility score by it.
  `canExpand` gates on the base price. Regression coverage:
  `automation-command-planner-expand-distance-price.test.ts`,
  `system-job-worker-core-expand-price.test.ts`.

- **A newcomer's first town and AFC are no target for 48 hours (2026-12-31).**
  `frontier-command-planner.ts` and `system-job-barbarian-planner.ts` skip them
  (`isNewcomerProtected`); the planner tile views carry `newcomerProtection` on
  `town` and `afc`, so an attack the runtime would refuse is never planned.

- **House Charges are a fallback objective, not a decision class.** An AI
  House with no ordinary `expansionObjective` (`selectExpansionObjective`)
  steers toward its first unfinished kept charge's target through that same
  field (`house-charges/house-charge-ai-objective.ts`, wired in
  `runtime-state-export.ts`). Point charges cost O(kept charges); an area charge
  scans only that area's cells (a few hundred at most) for an unheld LAND tile.
  It never overrides a real objective, and AIs keep non-Survey charges first
  (they never send NAME_ISLAND). Regression coverage:
  `house-charge-ai-objective.test.ts`.

- **Scout drones are flown outside the planner** (2026-12-27). The simulation
  launches one `EXPLORE` per AI House per refill window from the scout drone
  tick (`scout-drone/ai-scout-flights.ts`): at most one House per tick, about a
  thousand explored-memory lookups, no worker involvement, no manpower. The
  route is picked only from what that House has explored. Regression coverage:
  `house-scout-drones.runtime.test.ts`, `house-sightings.test.ts`.
