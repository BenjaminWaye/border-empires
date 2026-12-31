# The Replenishment Update — Plan

Status: active proposal

> **Status:** Plan agreed 2026-09-23, scope trimmed 2026-09-24, gap review
> against the code 2026-09-24. **Phase 1 and Phase 1b are implemented**
> (2026-09-25, `claude/replenishment-update-plan-lhhar5`) with two
> deliberate, documented deviations from this doc: D23's beacon count is
> keyed off owned count, not a season-lifetime-built counter (see B2's Relay
> Beacons entry), and D10 (charge-on-start) plus the early-ramp exception are
> not implemented at all (see their own entries in B2 below) — the dev queue
> still charges manpower at enqueue. **Phase 2 (commit rule, D6) and Phase 3a
> (shield flags, D20 + E) are both implemented** (2026-09-25/26) — a flag
> has no cap of its own, a HOLD-mode flag shields an area and matches
> attacker commitment, and any flag self-shields its own tile. **The
> reactive shield reveal shipped 2026-09-27/28**: a resolved battle a
> shield fired in names the shield tile in its combat broadcast
> (coordinates only), force-reveals that tile to the attacker, and (3D
> only) marches the shielding flag's company to the fight so the player
> sees why the result went worse than expected — a deliberate substitute
> for correcting the win-chance preview, not a stopgap for it (see E
> below). **Phase 3b (arrow-gesture UX, F) is implemented** (2026-09-29,
> `agent/replenishment-plan-next`), in both renderers, with several
> deliberate deviations from this doc's original D8/F wording — see F's
> own section below for the full list (straight-line arrow instead of the
> real MARCH route; no "Defend here" tap gesture; no front highlight; no
> persistent post-confirm order arrow). **F was then revised 2026-09-30**
> (`agent/arrow-click-targeting`): the hold-drag/long-press gesture was
> replaced by ordinary click-to-target (flag → "March To" → target tile,
> free panning in between) after review found the drag gesture made any
> off-screen target unreachable. The win-chance labels are now slider-live
> (recomputed on every confirm-sheet slider/preset change), closing that
> deviation — see F's own section for the full revision. The client
> win-chance preview still doesn't subtract a shield's effect from its
> *base* number (by design, the reveal substitutes for that — see E),
> though F3 does now show a lower number specifically for tiles within a
> *known* shield's coverage (a narrower, client-safe version of the same
> idea). The AI planner doesn't yet account for shields or the arrow
> gesture at all; "auto-commit to match the defense" is still plan only.
> **Phase 4 (visit loop UI, G) is implemented** (2026-11-23, PRs #2943,
> #2944, #2945): the report in the Chronicle's Yours tab, and the agenda
> and end-of-visit forecast in a new Ahead tab. Notifications (G item 4),
> the map playback and "abilities off cooldown" in the agenda are not
> built. See G below.
> Phase 5 is plan only, not started.
> **Checked against the code 2026-11-23:** manpower is paid out in one refill
> every 4 hours (`MANPOWER_REFILL_WINDOW_MS`), and build time does not follow
> manpower cost (`docs/game-mechanics.md` §5). Where this plan says otherwise,
> the code and `docs/core-loop.md` §1.1 are right.
> Goal: make each visit feel like a turn, without calling it a turn.
> Background: `docs/core-loop.md` §0, `docs/visit-as-a-turn.md`,
> `docs/muster-fronts-proposal.md`.

## 1. Decisions so far

| # | Decision |
|---|---|
| D1 | No "turns", "day N" or turn counter. Players join at different times, so the clock is personal: **"Manpower full in 3h 42min"**. |
| ~~D2~~ | ~~Manpower in 6h chunks~~. **Dropped 2026-09-24:** manpower keeps regenerating continuously. |
| ~~D3~~ | ~~Chunks stack for 24h~~. **Dropped with D2.** |
| D4 | **Remove the gold cap.** |
| D5 | **Nothing resolves at a shared global tick.** Combat stays continuous and tile by tile. |
| D6 | **Commit rule:** committed MP is always lost; the odds ratio is scaled by `commit / base` (superseding the original `(commit / base)²`); no cap on commitment. |
| D7 | **Shield flags:** a Defend-mode flag matches the attacker's commitment in its area. Chosen after simulating four designs. |
| D8 | **Attack gesture:** drag an arrow (desktop right-drag, mobile long-press + drag), then one confirm sheet. |
| D9 | **Build time follows manpower cost:** **100 MP = 100 seconds** for structures (was 100 MP = 1 hour until 2026-10-10; cut so a 15–30 minute session can spend a full refill). Growth over the season comes from the existing cost scaling, so there's no separate time table. |
| D10 | **Manpower is charged when a build starts**, not when it's queued. A queued build waits for manpower if the pool is empty. |
| D11 | **Alert the player when manpower is full** (the pool has reached its cap). No alert per finished building. |
| D12 | **Relay Beacons:** the **first 5 are instant**. They came down with the landing party, so they only need to be put in place. From the 6th, beacons cost **100 MP flat** (growth removed 2026-09-25) and follow the time-follows-cost rule (100 s since 2026-10-10). |
| D13 | **Siege tiers scale their MP** (60 / 120 / 240), so their times scale too. |
| D14 | **Town tier-ups stay instant.** They cost gold, and the time rule only covers manpower. |
| D15 | **Cooldowns stay as they are.** The cooldowns-to-charges idea is dropped. |
| D16 | **No decision yet on mid-season vs next-season rollout.** Parked. |
| D17 | **Every cost lives in one place.** The Palisade keeps the 30 MP players pay today (18 min under D9); the unused 150 in `FORT_TIER_LADDER` goes. |
| D18 | **Combat base costs are the ones we already have:** the attack-muster ladder (garrisoned 60, Palisade 150, Fort 300, Titanium Bastion 480, Thunder Bastion 960). |
| D19 | **Enemy arrows are never revealed.** Defenders see the battles on their tiles, not the order behind them. No new warning: the existing attack alerts already cover it. |
| D20 | ~~**Muster flags have no cap.**~~ **Reversed (2026-10-01):** flags are capped again and "Expand Capacity" is back. A fresh flag's cap is `max(150, 10% of the manpower cap)` (was `min(…)`), plus another 10% share per "Expand Capacity" press, never above the manpower cap. An ADVANCE flag saves up for its nearest target only if the flag can hold that target's cost; otherwise it skips it, attacks what it can afford and tells the player to expand the flag. |
| D21 | **Garrisoning and structures keep sharing the development slots** (`DEVELOPMENT_PROCESS_LIMIT` = 3, plus `developmentProcessCapacityAdd`). While three long builds run, no tile is garrisoned, auto-garrison included. That's a deliberate build-or-grow trade-off. |
| D22 | **Manpower priority:** the next queued build sets aside its cost first. Server auto-garrison only spends manpower above that. A muster flag fills up to the size the player set on the slider, which is the player's own choice. |
| D23 | **The 5 instant beacons count beacons built this season**, not beacons owned. Lose one and the replacement costs 100 MP (tough luck). The FOOD-slot waiver (`RELAY_BEACON_FREE_FOOD_SLOT_COUNT` = 5) is a separate rule and stays as it is: it covers the 5 oldest beacons you still own. **Implemented as owned count instead** (2026-09-25) — see B2's Relay Beacons entry for why. |
| D24 | **Builds already queued at rollout count as paid** (today the queue takes manpower at enqueue). They start as normal, with no refunds and no deploy-time check. |

**Out of scope** (dropped 2026-09-24): manpower chunks and the reserve
(former workstream A), and cooldowns becoming charges (former workstream C).
They are kept at the end of this doc for reference.

## 2. Workstreams

### A. Manpower countdown and "Manpower full" alert (D1, D11)

Manpower keeps regenerating continuously, as today (`applyManpowerRegen`).
- **UI:** the manpower bar shows "Manpower full in 3h 42min", computed from
  the cap, current value and regen per minute. No "turn" or "day" wording.
  - Regen 0 during the Titanium Levy freeze (`TITANIUM_LEVY_REGEN_FREEZE_KEY`,
    `runtime-economy.ts`): show "Regen paused · resumes in 1h 12min".
  - A muster flag that is still filling takes manpower out of the pool, so the
    pool may never reach full while it fills. Show "Flag filling · full in …"
    counting the flag's remaining fill.
- **Alert:** "Manpower full" when the pool reaches its cap (see B2,
  Notifications). Schedule it as a per-player deadline, never a per-tick scan
  of all players. Recompute the deadline whenever any of its inputs change:
  manpower spent (builds, garrisons, attacks, flag fill), cap changes (town
  growth, town lost or captured, Ancillary Depot built or lost, neural-works
  networks) and regen changes (towns, Titanium Levy freeze start and end).

### B. Gold (D4)

- **Remove the gold storage cap** (`computeEmpireStorageCap` GOLD, currently
  income × 24h). Shards are already uncapped, so there's precedent. The cap is
  read in three simulation paths (`runtime-economy.ts`,
  `runtime-player-state-update.ts`, `runtime-passive-income.ts`) and shown on
  the client's gold bar ("x / cap"). All four change together; the bar shows
  the amount and the income only. Strategic resource caps stay.
- **Keep an accrual window, extended to 24h:** `OFFLINE_YIELD_ACCUM_MAX_MS` (12h
  → 24h) and the passive-gold inactivity cutoff in `simulation-service.ts` (12h
  → 24h). Otherwise abandoned accounts accrue gold forever.
- **Give four domains a new effect:** Provincial Governors, Treasury State,
  Enduring Realm and Golden Hegemony all carry `townGoldCapMult`, which has
  nothing to act on once the cap is gone.
- Gold keeps flowing continuously, like manpower.

### B2. Build times: time follows cost (D9–D12)

**Why build times grow** (the reasoning, so it isn't re-argued later):
- **They keep pace with a growing economy.** Flat times let a big empire finish
  things faster than the player can come back and decide, which turns the game
  into clicks. Growing times keep the number of meaningful events per visit
  roughly constant all season.
- **They shift the rhythm from active play to checking in.** Fast at first
  teaches and hooks; slow later fits visits around a normal life (Clash of Clans,
  Travian).
- **They help latecomers catch up.** Early steps are quick and a veteran's next
  step is slow, so a player who joins on day 5 closes much of the gap.
- **They make the choice matter.** A slot busy for hours makes "what do I build?"
  a real decision.
- **They give the opponent time to react.** Strong things (top forts, monument
  stages) are visible while they're being built (Travian's World Wonder).
- **Not for selling speed-ups.** Rush-buy spends earned gold, so it's a gold sink,
  not a shop.

**The rule** (OGame-style: time is derived from cost, with no separate table):

> build time = manpower cost × 1 s ÷ build-speed multiplier  (100 MP = 100 seconds; was × 36 s until 2026-10-10)
>
> **Superseded 2026-11-01:** every structure that costs manpower now builds in a flat 60 s and is removed in a flat 30 s (`STRUCTURE_BUILD_MS` / `STRUCTURE_REMOVAL_MS`). The AFC build-speed upgrades became manpower discounts. See `docs/game-mechanics.md` §5.

- Growth comes from cost scaling that already exists (e.g. +10–15% per copy of
  a type, and Sky Dock doubling), so times grow the same way automatically.
- Existing speed effects become the "construction speed" lever:
  `economicStructureBuildSpeedMult` (Cogwork Foundries), fort build speed
  (Titanium Bastions), `settlementSpeedMult`.
- **Scope:** applies to **structures only**. Expand (7.5s), garrison (60s), attacks
  and muster keep their current timers. Reach grows through Relay Beacons, which
  follow the rule (D12, D23).
- **Slots are shared (D21):** garrisons and structures draw from the same
  development slots, so starting three long builds pauses garrisoning. The build
  sheet should say so when the last free slot is taken ("Garrisoning pauses until a
  slot frees up"). `developmentProcessCapacityAdd` effects become much more
  valuable; review them in Phase 5 tuning.
- **Timers show hours:** build progress labels and rings on the map must format
  hours ("2 h 24 min"), in **both renderers** (2D canvas and true-3D).

**Resulting times at today's costs** (before per-copy scaling and speed
effects):

| Structure | MP | Time | Today |
|---|---|---|---|
| Relay Beacon, 1st–5th | **50 flat** (landing party, pre-fab) | **instant** (time decoupled from cost, 2026-10-02) | 60 s |
| Relay Beacon, 6th+ | **100 flat** | 1 h | 60 s |
| Hydrogarden, Mine, Incubation Engine, Hydroworks, Umbrite Rig, Census Hall | 80 | 48 min | 5 min |
| Harbor Exchange, Weapons Workshop / Factories, Seed Incubation Engine | 100 | 1 h | 5 min |
| Mintworks, Synthesizers, Ancillary Depot, Ministry Hall, Ancillary Factory, Trade Nexus | 150 | 1 h 30 min | 5 min |
| Sky Dock | 150 (doubling per copy) | 1 h 30 → 3 h → 6 h… | 10 min |
| Ore Refinery, Neural Works, Radar, Reserve Lattice, Observatory, Advanced Synthesizers | 300 | 3 h | 5–10 min |
| Aether Tower | 400 | 4 h | 10 min |
| Palisade / Fort / Titanium Bastion / Thunder Bastion | 30 / 300 / 480 / 960 | 18 min / 3 h / 4 h 48 / 9 h 36 | 10 min |
| Siege Battery / Tower / Dread Tower | **60 / 120 / 240** | 36 min / 1 h 12 / 2 h 24 | 1 min |
| Monument stages 1–3, final stage | 1,000 ×3, 1,600 | 10 h ×3, 16 h (46 h total) | — |

**Cost changes that come with it:**
- **Relay Beacons (D12, D23):** the first 5 owned cost a discounted flat 50
  MP and build instantly (2026-10-02: time decoupled from cost; was 30 min
  for a few days after 2026-09-25); they came down with the landing party, pre-fab, not
  free. From the 6th, a flat 100 MP.
  **Growth per beacon removed 2026-09-25** (design discussion): compounding
  per-copy cost was judged the wrong lever for "a large manpower pool should
  matter for building" — that's already covered by manpower-cost/build-time
  scaling elsewhere (this table's tier ladders, D9) without needing every
  new structure to also compound. The same call was made for Titanium/
  Umbrite Weapons Factory, which previously escalated 15% per existing copy
  and is now flat 100 MP per copy too (see this table's Harbor Exchange row).
  **First-tier cost changed from free/instant to 50 MP/30 min, 2026-09-25**
  (design discussion): a manpower pool should feel like it buys something
  even for the "starter" tier, not just the paid tier.
  **Implemented 2026-09-25 as owned count, not built-this-season** (a
  deviation from D23 as agreed): the count is beacons the player currently
  owns, so a destroyed beacon *does* hand back its free slot and the cheaper
  cost — not the "tough luck" rule agreed in discussion. The season-lifetime
  version needs a new persisted, per-player, per-season counter
  (`docs/agents/state-and-persistence-discipline.md`), and that field's real
  cost turned out to be much higher than the change itself: a single new
  DomainPlayer field touches roughly a dozen files across snapshot export,
  hydration, event recovery, and legacy-snapshot bootstrap
  (`manpowerCapSnapshot`'s own footprint is the reference point). Left as a
  follow-up rather than risking that surface under this phase's test budget.
  Manpower becomes the expansion brake, like Travian's culture points slowing
  new villages, and time follows automatically. Onboarding copy should tell
  the landing-party story when the 6th beacon costs more.
- **Siege ladder (D13):** 60 / 120 / 240 MP instead of 60 at every tier.
- **One place for every cost (D17).** Today the fort and siege ladders
  (`FORT_TIER_LADDER`, `SIEGE_TIER_LADDER`) repeat the manpower costs already in
  `STRUCTURE_COST_DEFINITIONS` (Fort 300, Siege 60), and they disagree for the
  Palisade: 30 in the definitions, 150 in the ladder.
  - **What players actually pay is 30.** `STRUCTURE_REGISTRY` spreads
    `ECONOMIC_SPECS` after `FORT_SPECS`, so the Palisade resolves to the economic
    spec. Building, cancel refunds, rush-buy and the client's cost text all read
    30 from there. The ladder's 150 is never charged.
  - **Fix:** the ladders keep only what's unique to them (defense and attack
    multipliers, tech gating) and read manpower from
    `STRUCTURE_COST_DEFINITIONS`. Drop the unused `FORT_SPECS.PALISADE`.
    Build time is then derived from that single number too. Add a test that
    every structure's cost comes from the one table.
  - **Result:** the Palisade is the cheap early fort (30 MP, 18 min). Attacking
    it still needs 150 muster, which is combat, not build cost (see D).
- **Town tier-ups (D14)** cost gold and stay instant.

**Early ramp — NOT IMPLEMENTED** (2026-09-25; Phase 1b shipped D9/D12/D13/D17/D23
build-time/cost but not this exception; it needs its own persisted per-player
per-season counter, same shape as the deferred D23 lifetime-beacon counter
below). (the first session must not wait an hour for a Hydrogarden): the
first 5 beacons are instant (landing party). Separately, other structures take
at most 5 minutes while **either** holds: the player has started fewer than 3
structures this season, **or** they joined the season less than 2 hours ago.
Whichever lasts longer wins. Beacons don't count toward the 3. Store the count
per player per season, the same way as the beacon counter.

**Charging and queueing (D10) — NOT IMPLEMENTED** (2026-09-25; Phase 1b left
the dev queue's reservation model untouched — this is a queue-semantics
change, not a cost/build-time change, so it's separate follow-up work, not a
Phase 1b gap):
- Manpower is charged when a build **starts**. A queued build that can't be
  afforded waits, and the queue shows "waiting for manpower · starts in 40 min"
  (time until regen covers its cost) so it doesn't look stuck.
- **Today the server queue takes manpower at enqueue**
  (`runtime-dev-queue-command-handlers.ts`, `applyManpowerReservation`), so an
  entry only ever waits for a slot. Charge on start changes the entry: it holds
  no manpower until it starts.
- **Start trigger:** the server queue (`tryDrainDevQueue`) only drains on
  enqueue, when a claim or process finishes, and on connect. Nothing drains it
  when regen covers the next entry's cost. Add one per-player deadline, "the
  head entry becomes affordable at T". Compute it from current manpower, regen
  and the head entry's cost, and recompute it on the same triggers as the
  "Manpower full" deadline (A). It runs whether the player is online or not.
  Use a deadline queue, not a per-tick scan (see Risks).
- **Priority (D22):** the head entry's cost is set aside. Auto-garrison
  (`runAutoSettleForPlayer`) only spends manpower above it, so it can't starve a
  waiting build and the "starts in" estimate stays true. Muster fill is the
  player's own choice (slider size), so it isn't held back, but the estimate
  must include the flag's remaining fill.
- **Rollout (D24):** entries already queued at deploy carry their paid
  manpower. Mark them paid, and they start as normal when a slot frees up.
- **A queue should run for roughly as long as manpower takes to refill.**
  Then "Manpower full" and "your builds are done" arrive at about the same time,
  giving one reason to return, not ten.
- **Rush-buy pricing is unchanged.** It's based on manpower × remaining fraction
  × 0.5 gold, not on time, so longer builds don't make it more expensive. With
  the gold cap gone, it becomes the main gold sink.

**Notifications (D11):**
- **"Manpower full"** when the pool reaches its cap. This is the main
  "come back" signal: after it, regen is wasted.
  - Email: add a `manpowerFull` value to `EmailNotificationCategory`
    (`player-profile-store.ts`), a toggle on the Notifications settings
    page, and handling in `email-alerts.ts`.
  - Send **at most once per absence**: only while the player is offline, and
    not again until they have visited. Auto-garrison and flag fill can spend
    and refill the pool while they're away, which would otherwise send a new
    email for every refill.
- **"Your queue is empty"**, optionally.
- **Never** one notification per finished building.

### D. Combat commit rule (D6)

**Core mechanic implemented (2026-09-25); commitment-choice wire protocol
implemented (2026-09-25); commitment-choice tab UI implemented (2026-09-25,
on the flag's own tile menu, not "Launch Attack" — see note below).**

- Replace the per-target loss range (`ATTACK_MANPOWER_LOSS_RANGE`) with **fixed
  loss = commitment**. ✅ `runtime-combat-support.ts`'s `buildLockedCombatResolution`
  now sets a SETTLED-target attack's manpower loss to `lock.manpowerCost`
  directly, win or lose, instead of drawing from `rollSettledAttackManpowerLoss`'s
  range (removed).
- Win chance: odds ratio `p/(1-p)` scaled by `commit / base` (`applyOddsScale`; Extra 1.5×, Double 2×, never reaches 100%) in `frontier-combat.ts`, on top
  of today's modifiers (exposure, siege, weapons factories, tech). ✅
  `commitOddsMultiplier(commit, base)` in `frontier-combat.ts`, applied to
  `rollFrontierCombat`'s `winChance` (new optional `commitMultiplier` param,
  clamped to `[0, 1]`) from `resolveAttackCombat` in `runtime-combat-support.ts`.
- **Base costs are the existing attack-muster ladder (D18):** garrisoned 60,
  Palisade 150, Fort 300, Titanium Bastion 480, Thunder Bastion 960
  (`requiredMusterForFort`). 1× commitment gives today's win chance; the fort's
  defense multiplier stays as it is. The "garrisoned 30" in earlier examples was
  only illustrative. ✅ unchanged, reused as-is.
- **No cap.** Manual attacks get a commitment choice with a live preview
  ("Commit 30 · 45 · 60 → 40% · 60% · 73%"). ✅ **Implemented, on the flag's
  own tile menu — design correction from the plan's original "confirm sheet
  on Launch Attack" framing.**
  - **Where it actually lives (2026-09-25 design discussion):** a MARCH/
    ADVANCE muster flag already carries a persistent target
    (`MusterState.targetX/targetY`, set via `SET_MUSTER` and the existing
    "March To…" click-to-pick flow, `client-muster-march-targeting.ts`) —
    the same mechanism the future drag-arrow gesture (F) is meant to
    *upgrade*, not something new. So the commitment-choice control belongs
    on the flag's own tile menu, reading/writing that existing target/mode
    state, rather than a one-off dialog bolted onto "Launch Attack" (which
    has no target-picking of its own and would have needed new UI for
    that). `MusterState` gained an optional `commitManpower` field
    (`packages/shared/src/muster-state.ts`) carried by `SET_MUSTER` and
    persisted by `handleSetMusterCommand`; `maybeMarchFire`/`maybeAdvanceFire`
    (`runtime-muster-march.ts`, `runtime-muster-tick.ts`) thread it into the
    `commitManpower` field of whatever ATTACK they auto-fire, reusing all of
    the wire-protocol/validation work below unchanged.
  - ✅ The ATTACK message (manual, and now MARCH/ADVANCE auto-fire) carries
    an optional `commitManpower` field (`ClientMessageSchema` in
    `packages/shared/src/messages/messages.ts`), threaded through the
    gateway (`frontier-submit.ts`, `gateway-app.ts`), `parseFrontierPayload`
    (`runtime-command-parsers.ts`), and `handleFrontierCommandImpl`
    (`runtime-frontier-command.ts`, which also widens `resolveMusterSource`'s
    search to the requested commitment, not just the floor) into
    `validateFrontierCommand`. There, a below-floor request is clamped up to
    the floor, and a request the origin's mustered manpower can't fund is
    rejected `INSUFFICIENT_MUSTER` the same way an unaffordable floor-only
    attack always has.
  - ✅ **The tab UI** (`client-muster-commit-tab.ts`, new "Attack" tab on a
    tile with the player's own muster flag, `TileMenuTab`'s new `"commit"`
    value): a slider from the target's required floor up to the player's
    whole manpower cap ("commit up to your entire pool if you have it" —
    affordability against what's actually mustered is still enforced
    server-side, same `INSUFFICIENT_MUSTER` path), three preset buttons
    (Normal / Extra / Double = 1× / 1.5× / 2× the floor, per this section's
    own wording below), and a live win-% readout that recomputes client-side
    on drag via `commitOddsMultiplier` — reusing `commitPreviewWinChanceForTarget`
    (`client-attack-preview-logic.ts`) for its initial value, no extra round
    trip per tick. "Save" sends `SET_MUSTER` with the flag's existing
    mode/target unchanged plus the new `commitManpower`.
  - ⚠️ **Not visually verified in a running browser** — covered by
    typechecking, 22 unit/render tests for the view builder and HTML
    output, and server-side end-to-end tests proving the wire data reaches
    combat, but no live client/server session was spun up to eyeball it.
    Worth a manual pass before considering this fully done.
  - **Two review-pass fixes (2026-09-26):** (1) the view builder was
    delegating origin resolution to the generic manual-attack
    `pickOriginForTarget` heuristic, which can resolve to a different owned
    tile than the flag itself and silently show no odds (or the wrong
    odds) — now hardcoded to always use the flag's own tile as origin. (2)
    `maybeMarchFire`/`maybeAdvanceFire` were spending a flag's full
    `commitManpower` even against a FRONTIER target, where
    `resolveAttackCombat`'s guaranteed-capture path makes the commit
    multiplier irrelevant — now gated to SETTLED targets only, so an
    over-committed flag doesn't waste manpower capturing free FRONTIER
    land. Both covered by new regression tests.
  - **Known limitation, not yet fixed:** the win% shown is against
    `muster.targetX/targetY` (the point the player aimed the march at), but
    `maybeMarchFire`'s actual fired-at tile is the nearest *attackable*
    enemy tile to that point, which is not always the same tile (e.g. the
    aimed-at point itself isn't directly enemy-held). The preview can
    therefore describe a different fight than the one that actually
    resolves. Fixing this precisely would mean replicating the server's BFS
    routing client-side; flagged rather than fixed this pass.
  - **Resolved (2026-09-26):** `musterFlagCap` is removed (D20, below) — the
    commit tab's slider max (the player's whole manpower cap) is now actually
    reachable, no longer bounded by a flag's own smaller ceiling.
- The flag sheet's slider and effort level (normal / extra / double) show the
  expected win chance against an enemy garrisoned tile. ✅ implemented as above.
  Phase 3b can also paint the win chance on each target tile in view while
  the slider moves (see F) — not yet implemented, depends on the arrow
  gesture.
- Enemy FRONTIER stays an automatic capture. Barbarians keep a flat cost. ✅
  `resolveAttackCombat` excludes both FRONTIER targets and barbarian-origin
  attacks (`lock.playerId === "barbarian-1"`, whose `manpowerCost` is always 0)
  from the commit multiplier, so neither is affected by this change.

### E. Shield flags and flag investment (D7)

See `docs/muster-fronts-proposal.md` for the full rules and simulation.
- **Defend mode (HOLD) shields an area and matches commitments; an attacking
  flag shields only its own tile. ✅ Implemented 2026-09-26 (server side).**
  A HOLD-mode flag shields every tile within `SHIELD_RADIUS_TILES` (3,
  `packages/shared/src/config.ts`) of itself; any flag, in any mode, also
  shields its own tile (so an ADVANCE/MARCH attacking flag isn't a free
  target). When a defender has more than one flag that could shield the same
  tile, only the largest (by staged amount) counts — shields don't stack
  (open question #1 in the proposal doc, resolved this way).
  - `shieldDefenseMultiplier(shieldCommit, base) = 1 + shieldCommit / base`
    (`packages/shared/src/frontier-combat/frontier-combat.ts`, mirrors
    `commitOddsMultiplier`) is divided into the attacker's commit-odds boost
    in `resolveAttackCombat` (`runtime-combat-support.ts`), so a full match
    (shield commit == attacker commit) roughly cancels the attack-side boost
    at that same commitment level — "attacking straight into a full shield is
    poor value" per the proposal's simulation.
  - The shield lookup (`findShieldForDefender`,
    `apps/simulation/src/runtime-shield-flags.ts`) reuses the runtime's
    existing `musterTilesByOwner` index (now threaded into
    `RuntimeCombatSupportContext`) and `chebyshevDistanceToroidal` — no new
    per-tick scan.
  - **Both sides pay what they committed, win or lose:** the matched amount
    is computed at lock-creation time (alongside the rest of the combat roll)
    but only spent from the shield tile's staged `amount` at resolve time
    (`resolveLock` in `runtime-lock-resolution.ts`), reusing the existing
    `consumeOriginMuster` helper — the same "spend mustered manpower from a
    tile you own" primitive already used for the attacker's own origin, just
    called a second time for the defender's shield tile.
  - Gated identically to the commit rule itself: only for a SETTLED target,
    only against a non-barbarian attacker (barbarians/FRONTIER never use the
    commit multiplier, so there's nothing for a shield to counter there).
  - **Review fix (2026-09-27):** the shield lookup read a flag's staged
    `muster.amount` directly, without subtracting `musterReservedByKey` --
    manpower another in-flight lock already has a claim on (an outgoing
    attack this same flag is funding, since `resolveMusterSource` can pull
    from any owned muster tile regardless of mode, or another attack's own
    shield match against it). That could credit the same manpower as defense
    twice over, or credit it as a shield while it was already earmarked for
    an outgoing attack, breaking "committed MP is always lost" for whichever
    consumer's `consumeOriginMuster` call landed second (its deduction is a
    no-op against an already-zeroed tile). Fixed the same way
    `resolveMusterSource` already accounts for reservations on the
    attacker's own origin: `findShieldForDefender` now subtracts
    `musterReservedByKey` before offering a flag's amount as a shield, and
    lock creation now reserves the matched amount against the shield tile
    (released alongside the attacker's own reservation in
    `releaseMusterReservation`), so two concurrent attacks in the same
    shield's radius can no longer both be quoted a full match against the
    same staged manpower. New regression tests cover both the
    reservation-subtraction (`runtime-shield-flags.test.ts`) and the
    concurrent-attack race (`runtime/runtime-shield-flags.test.ts`).
  - **Design decision (2026-09-27): reactive reveal instead of a preview
    correction.** The commit tab (D6) still doesn't subtract a nearby
    shield's effect from its win-% number — deliberately, not as a gap.
    Correcting the preview would mean either showing hidden enemy strength
    ahead of the fight (against D19's spirit) or a probabilistic guess
    (misleading either way). Instead, the fight itself now tells the
    attacker: when a shield actually matches an attack, the target tile's
    combat broadcast (`CombatBroadcastPayload.shield`, coordinates only,
    never the matched amount) names the shield tile, and
    `runtime-lock-resolution.ts` force-reveals that tile to the attacker
    one-shot (`applyShieldConsumptionAndReveal`,
    `runtime-lock-resolution-shield-reveal.ts`) even without their own
    fog-of-war coverage of it. `client-battle-overlay.ts` decodes this into
    `ActiveBattleOverlay.shieldX/shieldY`. ✅ Server, wire protocol, and
    client data model shipped and tested (unit + end-to-end sim coverage,
    client parsing coverage). ✅ **Rendered (2026-09-27, 3D only).**
    `client-map-3d-capture-overlays.ts`'s `syncMusterTransitOverlay` reuses
    the existing muster-transit "company walks and arrives" visual
    (`client-map-3d-muster-transit-overlay.ts`) rather than the firefight
    engine — a bare march, in the defender's colour, from `shieldX/shieldY`
    to the target tile. `battle.startAt`/`clashAt` are both already stamped
    at or before "now" at registration (a resolved battle never replays an
    approach), so `clashAt` is the earliest instant with any real elapsed
    time still ahead of it — the company starts there and arrives quickly,
    well inside `CLASH_MS` (`SHIELD_REINFORCEMENT_MARCH_MS`, 40% of
    `CLASH_MS`), already fighting alongside once the clash is under way
    rather than turning up only as the dust settles, then stands at ease
    (`standUntil: battle.endAt`) until the whole overlay expires and it
    vanishes. Unit-tested (path endpoints, colour, timing,
    multiple concurrent shielded battles) and demoed standalone in Storybook
    (`3D Library/ShieldReinforcementMarch`) — not hands-on browser-verified
    inside the real client, since this session has no browser tool; the
    Storybook demo is the closest available visual check. **2D canvas: not
    implemented** — the attacker's own march-in FX has no 2D equivalent
    either, so this doesn't introduce a new renderer asymmetry, it just
    doesn't close the pre-existing one.
  - ⚠️ **AI planner awareness** (open question #5 in the proposal doc — the
    planner doesn't yet factor shields into its attack/defense decisions) is
    explicitly out of scope for this pass.
  - Not yet built: the arrow-gesture UI's shield-area visualization (workstream F),
    and the "attacking flag auto-commits to match the defense" convenience
    (Efficient ≈ 55% / Fast) — the attacker still picks `commitManpower`
    manually via the D6 commit tab.
- **Flag cap restored (2026-10-01) -- D20 reversed.** The 2026-09-26 removal below was undone: `musterFlagCap`, `capLevel`, the `UPGRADE_MUSTER_CAP` command, the "Expand Capacity" button and the AI flag-capacity metrics are back (lives in `packages/shared/src/muster-config.ts`), with the default now `max(150, 10% of the manpower cap)`. The D6 commit-view fix and the no-`commitManpower`-on-FRONTIER fix bundled with that commit were kept.
- **No flag cap (D20). ~~✅ Implemented 2026-09-26.~~ Reversed, see above.** `musterFlagCap` (was 10% of
  the manpower cap, at most 150, plus "Expand Capacity" upgrades) is removed
  entirely — a flag now fills straight to the player's whole manpower cap,
  limited only by the pool itself (`tickMuster` in `runtime-muster-tick.ts`
  no longer computes a per-flag `flagCap`/`headroom`, just
  `Math.min(rawRatePerMin * elapsedMin, player.manpower)`). "Expand Capacity"
  is gone: the `UPGRADE_MUSTER_CAP` command (schema, gateway routing, command
  lane, dispatch, handler file), the flag's `capLevel` field
  (`MusterState`), the tile-menu button (`muster_expand_cap` in
  `client-muster-tile-actions.ts`), and the AI metrics row that summed flag
  capacity (`musterFlagCapacity` — `RuntimeAiPlayerMetricsRow`,
  `metrics-ai-player-state.ts`, `metrics-prometheus.ts`) are all removed, not
  just hidden. There was nothing to refund: the upgrade was already free.
  `MUSTER_MAX_TILES` (2 flags, plus tech/domain/wonder bonuses) is unchanged.
  A future ceiling ("the size the player chose on the sheet", D22) still
  depends on the drag-arrow gesture (F), not yet built — until then a flag's
  only limit is the manpower pool.

### F. Arrow gesture UX (D8) ✅ done (2026-09-29), several documented deviations

Implemented end-to-end in both renderers on `agent/replenishment-plan-next`
(commits `6e6e94902`…`7972be757`), verified with a mix of unit tests, a live
WS-frame capture showing the gateway accept a real `SET_MUSTER` sent from the
gesture, and Storybook screenshots. What shipped, and where it differs from
this section's original wording:

- **Gesture input:** desktop right-click-drag and mobile long-press
  (~450ms) + drag both arm the same shared, input-method-agnostic state
  machine (`client-map-input-arrow-gesture.ts`) from an owned muster flag's
  tile, release it on mouseup/touchend, and open a confirm sheet (manpower
  slider + Normal/Extra/Double presets, reusing the existing muster-commit
  tab's presets rather than new "Efficient/Fast" ones) + Go. Go sends the
  same `SET_MUSTER` March-To command the tile menu's commit tab already
  sends. **Deviation:** the doc's "Efficient/Fast" preset names became
  "Normal/Extra/Double" (the presets already shipped with Phase 2's commit
  rule) — reused rather than renamed to avoid a second, parallel preset
  vocabulary.
- **Arrow visual: straight line, not the real MARCH route.** The user
  corrected this mid-implementation, overriding this doc's original
  wording: the arrow paints a literal straight line from the flag's tile to
  wherever the drag currently is (HOI4-style), not a tile-snapped
  pathfinding route. Shape: wide base, tapers to a narrow neck, flares back
  to base-width for the arrowhead, opacity gradient (0 at the base → 0.9 at
  the tip), dark-grey 0.5-opacity outline. 2D canvas equivalent is a plain
  line + triangular arrowhead (no taper/gradient/outline — that's 3D-only
  styling, not ported to 2D).
- **Win-chance: percentage labels along the crossed tiles, not a per-tile
  paint recomputed on slider change.** Originally shipped as a tinted
  square on the target tile + its 8 neighbors (F0); redesigned per later
  feedback into a "XX%" text label (dark shadow, red/amber/green) on every
  *enemy-owned* tile the arrow's line actually crosses (Bresenham,
  `tilesAlongLine`), capped at 20 labels. **Deviation:** it does not
  recompute per the confirm sheet's manpower slider — the label reflects
  win chance at the *tile's base commit cost*, computed once while dragging
  (before the sheet opens), same math (`(commit/base)² × base_odds` plus
  modifiers) but not slider-live. It uses only what the client can already
  see (own tiles, fog-of-war-visible enemy tiles, and F3's known-shield
  adjustment below) — no hidden-modifier leak, matching the doc's intent.
- **Shield area (F3, beyond this doc's original scope):** your own Hold-mode
  flags (and any flag whose coverage you've learned some other way — your
  own vision, or a past shield-reveal) highlight the tiles they'd shield,
  in both renderers, and the win-chance label darkens for a target inside a
  *known* shield's radius. This is narrower than "the win-chance preview
  accounts for shields" (still not done for the general/hidden case, per
  E's design) but does close the gap for the specific case where the
  client legitimately already knows about a shield.
- **NOT implemented — real gaps, not just wording differences:**
  - **"Defend: tap your own tile → 'Defend here'"** — no such gesture
    exists. F3 only added the *visualization* of a Hold-mode flag's
    existing shield coverage; arming a flag into Hold/shield mode is still
    done however it already was before this workstream (the muster
    tile-actions/commit-tab UI), not via a new tap-to-defend gesture.
  - **Front highlight** — not built. Grepped the client source; no
    front/frontier-highlight code exists from this workstream.
  - **"The arrow persists as the flag's order"** — it doesn't. The arrow is
    a live drag-only visual; it's cleared the moment the confirm sheet
    sends (or cancels). There is no persistent on-map indicator of a
    flag's standing March-To order once you've confirmed it and moved on
    — same as before this workstream (the flag's own tile menu is still
    the only place to see/change an active order).
- **Both renderers:** confirmed complete for everything that *did* ship
  (arrow, gesture input, win-chance labels, shield-area highlight) — F4
  closed the renderer-parity gap the earlier F0–F3 commits had explicitly
  disclosed. The 3D-only taper/gradient/outline arrow styling is the one
  remaining intentional renderer *difference* (not a gap — the 2D line is a
  deliberately simpler equivalent).
- Touches `client-map-input/client-map-input.ts`: extended (not rewritten)
  via new sibling files (`client-map-input-arrow-gesture-wiring.ts` /
  `-touch-wiring.ts`) to stay under the file's line cap; the pre-existing
  right-click-cancels and drag-pans behavior is preserved and coexists with
  the new gesture (an in-progress arrow drag suppresses ordinary pan/tap
  tracking for the same pointer, restored on release/cancel).

#### F-revision: the hold-drag gesture is replaced by click-to-target (2026-09-30)

The hold-drag design above shipped and merged to `develop`
(`agent/replenishment-plan-next` → PR #2153), but a real usability gap
surfaced immediately in review: **panning is bound to the left mouse
button, the drag gesture claims the right button, and there is no
edge-of-screen auto-pan — so a target outside the current viewport was
simply unreachable** while the gesture was held. The old 3-click
March-To flow didn't have this problem because panning is free between
each click. Rather than bolt on auto-pan complexity, the gesture is
being reworked to keep the thing that already worked (decoupled clicks,
free panning in between) and only change what happens *after* the
target is picked:

- **Arm/target: back to ordinary clicks**, reusing the pre-existing
  March-To click-to-arm flow unchanged (`client-muster-march-targeting.ts`)
  — click the flag, click "March To," click a target tile, panning freely
  in between. No held button, no drag, no long-press. This also means
  mobile needs no separate gesture code at all (a tap is a tap on both
  platforms) — the long-press + touch-drag wiring is removed entirely.
- **On the target click**, instead of sending `SET_MUSTER` immediately
  (today's behavior), draw the static arrow from origin to the now-fixed
  target and open the confirm sheet (manpower slider + 1x/1.5x/2x
  presets) — the arrow visual, confirm-sheet UI, and win-chance-label
  overlay code are all reused unchanged; only *what triggers them* moves
  from "live drag update" to "one click, then fixed."
- **Win-chance labels become slider-live**, closing the deviation noted
  above: since the target is already fixed when the sheet opens, the
  labels can recompute against the sheet's actual chosen commitment
  (`commitManpower`) every time the slider or a preset changes, instead
  of being frozen at the base-cost value computed once mid-drag.
- Net effect: fewer files (the pointer-drag state machine and both
  input-wiring modules are deleted), one shared flow for desktop and
  mobile instead of two, and the off-screen-target gap is gone because
  nothing is ever held down across a pan.
- ✅ **Implemented** (2026-09-30/10-01, `agent/arrow-click-targeting` →
  PR #2197): all of the above shipped as described -- the pointer-drag
  state machine and both input-wiring modules deleted,
  `handleMusterMarchTargetClick` returns an "armed" result instead of
  sending directly, `handleArrowGestureConfirm` draws the static arrow
  and opens the confirm sheet, and
  `triggerWinChancePaintOnMarchArm` accepts an optional
  `{ committedManpower, baseMusterCost }` override recomputed on every
  slider/preset change. Verified with unit tests
  (`client-muster-march-targeting-cap.test.ts`,
  `client-win-chance-paint-trigger.test.ts`) and a Storybook screenshot
  check showing the arrow stays fixed while the win-chance labels
  animate. No new deviations from this revision's own design.

### G. The visit loop UI

From `docs/visit-as-a-turn.md`:
1. **Report:** reorder the Activity dashboard to show your own completions first,
   then progress deltas. Depends on Activity dashboard Phases 1–2.
   ✅ built (2026-11-23, `agent/visit-report`), in the Chronicle's Yours tab:
   - Cards the player has not read yet are lifted into two groups above the
     day list: "Your results since you last looked" (finished structures,
     activated waystations, ground and towns taken), then "Lost while you were
     away" (`chronicleGroups`, `client-hud-v2-chronicle.ts`). Before this the
     losses came first.
   - The "Since you last looked" headline follows the same order and counts
     finished structures and activated waystations
     (`client-hud-v2-chronicle-headline.ts`).
   - Progress deltas: a block listing up to three victory paths whose percent
     moved since the last visit ("Maritime Supremacy 31% → 36%"), opening
     Ranks (`client-hud-v2-chronicle-progress.ts`). It sits in the scrolling
     list after the two lifted groups, so a 375x667 phone keeps its rows. The
     server keeps no history of path progress, so the figures are kept in
     the browser's local storage, one record per contest and House; a first
     visit or a new device shows no block. The HUD records the figures about
     once a minute while the game is on screen, whether or not the Chronicle
     is open; 30 minutes with nothing recorded (app closed or hidden) ends a
     visit, and that visit's last figures are what the next one is compared
     against.
   - Not built: rank change, and the map playback of
     `docs/visit-as-a-turn.md` §2.1 (it needs a bounded border-change
     history, which is new persisted state).
2. **Agenda:** 3–5 ranked decisions (town ready to upgrade, manpower full or
   nearly full, idle slots, unfed town, abilities off cooldown).
   ✅ built (2026-11-23, `agent/visit-agenda`) as "Worth doing now" at the top
   of the Chronicle's Ahead tab, from a pure module
   (`packages/client/src/client-visit-agenda/`). At most five rows, in this
   order: manpower full; towns not garrisoned; towns unfed; towns that can be
   upgraded and paid for; a Manifest that can be paid for; an AFC upgrade
   ready; manpower that the next batch would overflow; free development
   slots with nothing queued; towns big enough to upgrade but short of Coin.
   One town opens its tile and menu; several open the Towns screen. Town
   checks are the map badges' own (`shouldShowTownUnfedWarning`,
   `shouldShowTownUpgradeReadyBadge`, `isOwnTownUngarrisoned`).
   - Rows match what the screens would let the player do: a town upgrade
     needs the Coin and a free FOOD slot (otherwise it is listed last as
     "big enough", with what it needs); an unfed town is listed as unfed
     only; a Manifest row uses the Manifest screen's own affordability check
     and is hidden while one is being commissioned; free slots are only
     mentioned when nothing is queued or set to auto-garrison and the player
     has the manpower for a garrison.
   - "Nearly full" means the next batch fills the pool with regen to spare.
     The server caps its next-batch figure at the room left, so the row gives
     no number for what would be lost.
   - The tracker's "Next step" is unchanged (owner call 2026-11-20: it only
     lists fixes for a shortage).
   - Not included: abilities off cooldown (they are cast on a target tile,
     so there is no one place to send the player; needs a design decision),
     dormant structures, beacon targets, exposed frontier and victory holds
     from `docs/visit-as-a-turn.md` §2.2, and "measure which items get acted
     on".
3. **End-visit forecast:** what finishes while you're away, when manpower is
   full, town tier ETAs.
   ✅ built (2026-11-23, `agent/visit-forecast`) as the Chronicle's **Ahead**
   tab (`client-hud-v2-chronicle-ahead.ts`), from a pure module
   (`packages/client/src/client-visit-forecast/`):
   - Rows, soonest first: builds and garrisons in a slot, queued work and
     queued expansions (a count, never a time: nothing is promised for work
     that has not started), the next manpower batch and "Manpower full in …",
     up to three towns nearing the population their next bought tier needs
     (the town screen's own estimate; a paused or unfed town gets no time),
     running victory holds (yours and rivals'), and truces ending.
   - Queued work is split: the first `DEV_QUEUE_SERVER_CAP` (20) entries are
     held by the server and run while the game is closed; anything planned
     past that lives in the browser and is listed as starting "only while the
     game is open".
   - A "Good moment to come back" line: the earliest of slots free, manpower
     full, a town ready, a hold completing or a truce ending that is at least
     15 minutes away. Slots only count when nothing is queued or paused
     behind the running work, and nothing is suggested while a hold is under
     15 minutes from completing.
   - The tab is simply there to read. Since 2026-12-26 an "I'm done" button on
     the manpower orb closes a visit with the same forecast
     (`docs/visit-as-a-turn.md` §2.4).
   - Manpower is paid in 4-hour batches. "Full in" uses the server's figure
     for the next batch and a full window of regen for each batch after it
     (`client-manpower-refill.ts`); without the server's figure it assumes full
     batches and can be one batch optimistic.
   - Not included: ability cooldowns, and the client forecast is not shared
     with the notifier.
4. **Notifications:** push notifications and further email categories beyond
   "Manpower full" (Phase 1). Also attacks and good-news events. Push is
   planned in [`push-notifications-plan.md`](push-notifications-plan.md)
   (decided 2026-12-06).

### H. AI

The planner (`apps/simulation/src/ai/`) must handle build times with charge on
start, the new beacon and siege costs, the commit rule, shields and arrow flags.
It must also handle shared slots (D21): it reserves development slots today
(`reservedDevelopmentSlots` in `automation-command-planner.ts`), so it needs to
keep a slot for garrisoning instead of filling all three with long builds. Respect `docs/agents/ai-guardrails.md`
(no heavy selectors in snapshot builders).

## 3. Delivery order

Each phase is one or a few PRs. Each needs a changelog entry
(`CLIENT_CHANGELOG_ENTRIES`), regression tests, `pnpm lint` / `test` /
`check:file-lines` / `build`, and both renderers for any map visual.

| Phase | Contents | Depends on |
|---|---|---|
| **1. Gold and alert** ✅ done (2026-09-25) | B (no gold cap, 24h accrual windows, domain rework) + A (the "Manpower full in …" countdown and the "Manpower full" email) | — |
| **1b. Build times** ✅ done (2026-09-25), with 2 deviations | B2 (time follows cost, instant first 5 beacons and early ramp, charge on start with the deadline start trigger and D22 priority, "waiting for manpower", beacon 100 MP from the 6th, siege 60/120/240, one cost table, hour timers in both renderers, D24 rollout) — shipped: time-follows-cost, first-5-beacons-free (as owned count not lifetime, see D23 above), one cost table. **Not shipped:** early ramp exception, charge-on-start/D10 queue rework — both deferred, see their sections above | — (pairs well with 1) |
| **2. Commit rule** ✅ done (2026-09-25), not browser-verified | D (fixed loss = commitment, odds formula, new base costs, manual commitment preview) — shipped: fixed loss = commitment, odds formula, the `commitManpower` wire field end-to-end (manual attacks and MARCH/ADVANCE auto-fire alike), the client-side preview math, and the commit-choice tab UI on a muster flag's own tile menu (design correction from "Launch Attack" dialog — see D above). Not yet browser-tested; musterFlagCap removal (D20, below) landed 2026-09-26 so a high commitment is now practically reachable | — (can run in parallel with 1) |
| **3a. Shield flags (server + reveal)** ✅ done (2026-09-26/28) | E — flag-cap removal (D20), HOLD-mode area shielding + own-tile self-shielding, the matching-commitment defense multiplier, and the reactive shield reveal (combat broadcast + force-reveal + 3D reinforcement march) are all shipped. By design, not wired into the client's win-chance preview (the reveal substitutes for that); the AI planner still doesn't account for shields at all (deferred); "auto-commit to match the defense" (Efficient/Fast convenience) is still plan only | 2 |
| **3b. Arrow UX (client)** ✅ done (2026-09-29), revised (2026-09-30) | F (gestures, arrow, sheet, win-chance labels), both renderers — shipped with documented deviations (straight-line arrow not the MARCH route, no Defend-here gesture, no front highlight, no persistent order arrow), then revised to click-to-target (gesture claimed the pan button, so off-screen targets were unreachable) and win-chance labels made slider-live; see F's own section for the full list | 3a |
| **4. Visit loop UI** ✅ done (2026-11-23): report, agenda, forecast. Not built: notifications (G item 4), map playback, abilities in the agenda | G (report, agenda, forecast) | 1, Activity dashboard P1–2 |
| **5. AI + tuning** | H, plus telemetry-driven balance | 1–3 |

Phases 1, 1b and 2 give players the most noticeable change with the least risk, so
start there.

## 4. Open questions

Resolved 2026-09-24: Q8 (scale siege MP), Q9 (beacons 100 MP from the 6th),
Q10 (tier-ups instant). Moot after the scope cut: Q1 (chunk anchor), Q2 (gold
chunked), Q5 (charge counts). Parked: Q7 (mid-season or next season).

Resolved 2026-09-24 (second round): Q3 (existing ladder, D18), Q6 (never
revealed, no new warning, D19), Q11 (Palisade 30, one cost table, D17),
Q4 (no flag cap, D20).

Gap review 2026-09-24 (checked against the code): shared slots (D21), manpower
priority (D22), beacon count (D23), rollout of queued builds (D24), the queue
start trigger, "Manpower full" recalculation and email throttling, the free
Expand Capacity, gold-cap readers, and hour timers in both renderers are all
written in above.

No open questions remain.

## 5. Risks

- **Balance shock:** combat costs and build pacing change at the same time. Ship behind flags where possible, and prefer a season start.
- **AI regressions:** the planner assumes short builds and fixed combat costs.
  Budget time for Phase 5, and keep AI players functional after every phase.
- **Performance:** the "Manpower full" alert and queued-build starts must be
  event-driven or deadline-queue based, never a per-tick scan of all players (see the
  out-of-reach decay queue for the pattern). Both deadlines are one entry per
  player, replaced on recompute, so the queue stays bounded by player count.
- **Slot lock-up (D21):** players who fill all slots with long builds stop
  garrisoning. Watch in telemetry how often garrisoning is blocked by slots, and tune
  `developmentProcessCapacityAdd` in Phase 5 if it hurts.

## Appendix: dropped ideas (2026-09-24)

Kept for reference; not part of the plan.

### Manpower chunks — Manpower replenishment clock (D1–D3)

**Today:** manpower regenerates continuously. Each town adds cap and regen at a
720-minute ratio (`TOWN_MANPOWER_BY_TIER`). The starting capital is 720 cap at
0.4/min. Cap-only bonuses exist (Ancillary Depot +150, neural-works networks).
Regen is applied in `applyManpowerRegen` and the manpower modules under
`apps/simulation/src/`.

**Change:**
- Every 6 hours per player (personal anchor, see open question Q1), credit one
  **chunk = 6h × current regen per minute**.
- **Storage:** unspent chunks stack up to 24h of regen. Recommended model: the
  existing cap becomes the **active pool**, and a chunk that doesn't fit spills
  into a **reserve** (max 24h of regen minus the cap), which tops the pool up as
  it's spent. This keeps attack size the same while nothing is lost when a player
  is away. (Alternative: raise the pool to 24h of regen, which doubles the maximum
  alpha strike.)
- Muster flags keep filling from the pool, which is now fed in chunks.
- **UI:** the manpower bar shows the pool, the reserve and "Manpower replenishes
  in 3h 42min".
- **Persistence:** store the next chunk time and the reserve per player,
  bounded, and gauged (`docs/agents/state-and-persistence-discipline.md`).

### Cooldowns as charges — Cooldowns on the replenishment clock

**Principle:** a player who visits 2–3 times a day should get the same use out
of their abilities as one who stays online all day. Minute-scale cooldowns
reward staying online, which contradicts the design (`docs/core-loop.md` §1,
pillar 3).

**Proposal:** turn long and medium cooldowns into **charges that refill with
each manpower chunk**, and stack like the chunks (up to 4 chunks' worth). Keep a
short *spacing* cooldown between uses so charges can't all fire in the same
second. The starting values below are for tuning:

| Ability / timer | Today | Proposal |
|---|---|---|
| Reveal Empire Stats | 5 min | 4 charges per chunk, 1 min spacing |
| Survey Sweep | 12 min | 3 per chunk |
| Aether Purge (`aether_lance`) | 10 min | 3 per chunk |
| Aether Wall | 8 min (lasts 20 min) | 3 per chunk |
| Aether Bridge | 30 min (lasts 8 min) | 2 per chunk |
| Create / Remove Mountain | 20 min | 2 per chunk |
| Sky Dock Bombard | 20 min | 3 per chunk, per Sky Dock |
| Sovereign Siege Engine Strike | 10 min + 1,000 gold | 2 per chunk (gold cost stays) |
| Aegis Lock | 60 min (lasts 15 min) | 1 per chunk |
| Siphon | 10 min / 60 min | Being redesigned as Observatory "siphon mode" (separate session, `agent/siphon-slot-transfer`); no charges needed |
| Imperial Exchange Levy | 24h | Keep: 1 per 4 chunks |
| Astral Dock Launch | 24h (lasts 24h) | Keep |
| Converter mode flip | 60 min | Keep (economic, not tactical) |
| Titanium Levy regen freeze | 2h | Review: express as "skips the next chunk" |
| Truces | 12h / 24h | Keep (2 and 4 chunks) |
| Dock crossing 30s, collect 20s, barbarian 15s, combat lock 30s | seconds | Keep (moment-to-moment pacing) |

Also review the **shared Observatory cooldown** (`stampObservatoryCooldown`,
used by abilities cast from an Observatory) and domains that scale cooldowns
(`observatoryCooldownMult`). They should scale charges instead.

> **Update 2026-11-02:** the Observatory part shipped in a different form:
> each Aether Tower holds 3 shots per rolling 24h instead of per-ability
> cooldowns, and `observatoryShotsMult` replaced `observatoryCooldownMult`
> (see "Aether Tower shots" in `docs/game-mechanics.md`). There is no
> spacing cooldown between shots. The rest of this appendix stays dropped.
