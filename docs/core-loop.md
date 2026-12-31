# Border Empires — Core Loop

Status: canonical reference

What the player repeatedly does, why they do it, what it costs, and what
brings them back. This doc covers the **design shape** of the game.
`docs/game-mechanics.md` is the rules reference and
`docs/product/resource-and-manpower-economy.md` has the economy rules; this doc
links to them instead of repeating them.

Surveyed 2026-09-23 against the rewrite stack (`apps/simulation`,
`apps/realtime-gateway`, `packages/shared`, `packages/game-domain`,
`packages/client`). Every number here was read from code, not from older
docs. §12 lists the places where older docs have drifted from the code. When
a number changes, update the table in §9 in the same branch.

## How this doc is organised

A core loop doc normally covers these parts, and each one maps to a section:

| Part | Question it answers | Section |
|---|---|---|
| Player-facing loop and hook | What five verbs does the player repeat, and what brings them back? | §0 |
| Core fantasy and pillars | What is the player *being*, and what must never be compromised? | §1 |
| Loop diagram | What is the cycle of action → reward → reinvestment? | §2 |
| Player verbs | What can the player actually do? | §3 |
| Nested loops (moment → session → day → season → meta) | What happens at each time scale, and how does each feed the next? | §4 |
| Economy: sources and sinks | Where does each resource come from, what consumes it, and what gates the pace? | §5 |
| Reinforcing and balancing loops | What makes you snowball, and what stops you? | §6 |
| Conflict loop and supporting loops | How does fighting plug into growing, and which systems are core and which are supporting? | §7, §7.1 |
| Onboarding loop | How does a new player learn the loop in their first session? | §8 |
| Pacing numbers | The timers and costs that set the rhythm | §9 |
| Return triggers | Why come back, and what happens while you're away? | §10 |
| Failure and recovery | What does losing look like, and how do you get back in? | §11 |
| Tensions and open questions | Where the loop is known to sag | §12 |

---

## 0. The player-facing loop: five verbs and a hook

Everything below is the systems view. This section is what a player should be
able to say back after an hour of play. It's modelled on Civilization's
"Explore, Build, Research, Expand" around "one more turn". Border Empires has
no fighting units, so its military is **manpower and borders**.

```mermaid
flowchart LR
    SC[1. Scout<br/>fog, waystations, towns, resources] --> PR[2. Push reach<br/>beacons, captured towns and docks]
    PR --> DV[3. Develop<br/>garrison, slots, structures, town tiers]
    DV --> RS[4. Research<br/>tech and domains]
    RS --> CT[5. Contest<br/>manpower vs borders, monuments, victory race]
    CT --> SC
    HOOK((Hook:<br/>every visit is a turn)) --- SC
    HOOK --- PR
    HOOK --- DV
    HOOK --- RS
    HOOK --- CT
```

| Verb | What the player does | Main systems (sections below) |
|---|---|---|
| **Scout** | Push back the fog and find the next prize: a waystation, town, dock or resource cluster | Explore (scout drone, §3), vision, waystations (§7.1) |
| **Push reach** | Move the border: build a beacon on a garrisoned edge tile, or cross a gap to a town or dock | Reach, Relay Beacons, Expand To (§2, §4.1) |
| **Develop** | Turn ground into power: garrison, fill slots, build, grow and upgrade towns | Garrisoning, slots, structures, towns, roads (§2, §5) |
| **Research** | Choose what the empire gets better at | Tech, domains (§3) |
| **Contest** | Spend manpower against borders: attack, fortify, race for monuments and victory holds | Conflict loop, monuments, victory (§4.4, §7) |

**The hook: every visit is a turn.** The game is designed for a couple of
visits a day, not continuous play (§1, pillar 3). So a visit, not a click, is
the unit of play. Each visit should follow a turn's rhythm:

1. **Report:** see what your orders produced while you were away.
2. **Agenda:** a few real decisions.
3. **Act:** spend the manpower that has built up.
4. **Seal orders:** queue what happens next and see a forecast.
5. **Return** when something you set up is ready.

Today the game has most of the parts (Activity dashboard, dev queue,
waypoints, email alerts) but they don't form one sequence, which is why
players describe it as "clicks, not turns". The design for making the visit
the turn is in **`docs/visit-as-a-turn.md`**, and the agreed implementation plan is in **`docs/replenishment-update-plan.md`**.

## 1. Core fantasy and design pillars

**One sentence:** *Push your reach outward from one small settlement by
placing Relay Beacons and taking towns, turn the ground they cover into
manpower, and spend that manpower to push your borders into rivals until you
hold one of five victory conditions for a full day.*

Pillars, inferred from code comments and design docs (each one is enforced
somewhere in code):

1. **No babysitting.** Anything that moves on the map runs on its own once
   ordered: muster flags march, scout drones fly out and back. Nothing needs
   attention between visits. Fights are still changes of who owns a tile
   (`docs/game-mechanics.md` §4), so where your border sits, and what shape it
   has, is your army. This replaced "Territory is the unit, no unit pieces" on
   2026-11-14 (§1.1).
2. **Manpower is the real currency.** Expanding, garrisoning, building and
   attacking all cost manpower. Gold was deliberately cut down to a support
   currency (`GOLD_RESCALE_DIVISOR = 288`, `server-game-constants.ts`) that
   pays for research, rush-buys and a few abilities. The in-game guide says
   it plainly: *"watch your manpower bar before your gold."*
3. **Check in a couple of times a day, not all day.** Each town tier's own
   cap/regen pair is tuned so that town alone would fill its share in about
   12h (`TOWN_MANPOWER_BY_TIER`, regen = cap / 720 min). The empire's pool is
   *not* a fixed 12h fill, though (see §5): Ancillary Depots and neural-works
   networks raise the cap without matching regen, the starting capital takes
   about 30h, and towns beyond the fifth give reduced regen. Offline yield
   stops accruing at 12h, and so does passive gold for an inactive human. The design explicitly avoids decay mechanics
   that punish time offline (`docs/expansion-motivation-exploration-brief.md` §3).
4. **Tall is viable against wide.** Resource *slots*, synthesizers with a hard
   cap and gold upkeep, and diminishing manpower regen per extra settlement
   (`manpowerRegenWeightForSettlementIndex`) keep a small, deeply developed
   empire competitive with one that just has more tiles (README).
5. **Several ways to win.** Five concurrent victory paths let an empire win
   through towns, gold, resources, sea control or diplomacy, not only by
   conquering.

### 1.1 Owner design intent (confirmed 2026-11-12)

The pillars above were inferred from code. These answers come from the owner
and take precedence when a proposal has to choose. Read them before proposing
gameplay changes.

- **Rhythm.** Manpower is paid in a refill every 4 hours
  (`MANPOWER_REFILL_WINDOW_MS`), so a day is about four "turns", or one big
  turn for a player who visits once. A visit lasts 15–30 minutes, or about an
  hour for a single daily visit.
- **Scale.** A map has about 400 towns for about 100 players. Mid-season,
  when roughly 20 active empires hold half the towns, a typical empire holds
  5–10 towns, while a leader may hold 40–50. Per-town decisions must work for
  5 towns and stay manageable at 50.
- **Optimising is the fun.** Players should be able to spend their visit
  improving their territory while fighting runs in the background, checked
  every now and then. Development is a main activity, not a side job of war.
- **Players should control town growth** more directly than they do today.
- **FOOD is only a requirement today, and that isn't great.** Towns must be
  fed to work and to grow (§4.3), but players don't steer growth with it.
  Making it a separate growth lever as well would be too complicated. If FOOD
  changes, it moves to growth instead of being a requirement, not both.
- **Strategic slots.** The owner's view of the main uses: Titanium feeds
  Weapons Factories and forts, Umbrite feeds Weapons Factories and siege,
  Crystal feeds Aether Towers. (The full list is longer; for example Crystal
  also feeds Aether Condensers, Sky Docks and Great Projects; see
  `STRUCTURE_SLOT_REQUIREMENTS`.) Players try to build away every surplus
  slot, because using them gives a large advantage.
- **Development is captured, not raided.** Developed land can't be damaged by
  raids; it changes hands only by capture. After capture a site is held for
  `CAPTURE_HOLD_MS` (60 s) and works again once garrisoned; towns also take
  a 10-minute capture shock (see capture hold in `docs/game-mechanics.md`).
  One owner exception (2026-12-19): a House's own Build AFC or replacement
  landing wrecks the buildings in its 3×3 footprint (never forts: a rival's
  fort there is captured) and takes hostile land there, so it can knock out a rival's Relay Beacon on the border. Towns,
  docks, resources, Great Projects and allies' land are never hit
  (landing strike, `docs/game-mechanics.md`).
- **Cost of content.** A new building type is cheap to add (models and art
  included). AI support for a new system is wanted but not required at launch.
- **Pillar 1 replaced (2026-11-14).** "Territory is the unit, no unit pieces"
  is no longer a pillar; muster flags already move across the map. The
  guardrail kept from it is the new pillar 1, no babysitting. First use:
  scout drones (`docs/explore-scout-plan.md`).
- **Live seasons.** There are no active players at the moment, so removing
  content mid-season needs no migration plan for now.

## 2. The loop at a glance

```mermaid
flowchart LR
    A[Manpower pool<br/>regenerates from towns] -->|30 MP| R[Relay Beacon<br/>on a garrisoned edge tile]
    R -->|radius 5| K[Reach disk<br/>neutral land claimed<br/>as FRONTIER, free]
    K -->|auto-garrison 20 MP, EXPAND time:<br/>towns, docks, resources,<br/>town support ring| C[Garrisoned land]
    C -->|new garrisoned edge| R
    K -->|garrison by hand, 20 MP:<br/>plain tiles| C
    C -->|garrisoned corridor links towns:<br/>+50/40/30% town gold| RN[Road network]
    RN --> G
    A -->|10+ MP| B[Expand To<br/>beyond reach]
    B -->|town or dock:<br/>auto-garrisons, new anchor| K
    B -.->|anything else: stays FRONTIER,<br/>can't be garrisoned; lost if cut off| X[Lost]
    K -->|town tiles auto-garrison| D[Towns grow<br/>population tiers]
    E -->|FOOD slots: only fed towns grow| D
    K --> DK[Docks<br/>reach anchor + sea crossing]
    C --> E[Resource slots<br/>FOOD / TITANIUM / CRYSTAL / UMBRITE]
    E -->|backs| F[Economic structures<br/>MP + slot]
    A -->|MP| F
    A -->|MP| MB[Military buildings<br/>forts, siege, observatory]
    E -->|TITANIUM / UMBRITE slots| MB
    F -->|Incubation Engine: growth boost| D
    D -->|higher tier = bigger cap and regen| A
    D -->|gold, more per tier| G[Gold]
    DK -->|gold per connected dock| G
    G --> H[Tech / Domains<br/>research is instant]
    G -.->|rush-buy an in-progress build or garrison| F
    H -->|unlocks and multipliers| F
    A -->|muster: 10 to 960 MP by target| I[Attack enemy tile]
    MB -->|forts defend, siege adds attack| I
    I -->|capture| CF[Captured tile<br/>lands as FRONTIER]
    CF -->|in-reach captured buildings and<br/>out-of-reach towns/docks/AFCs auto-garrison;<br/>others garrison by hand, 20 MP| C
    CF -.->|outside reach and cut off<br/>from supply: lost at once| X
    K -.->|expand onto one| WS[Waystations<br/>1 random reward]
    WS -.->|+1 slot| E
    WS -.->|+5,000 pop| D
    WS -.->|free tier-1 tech| H
    A -->|4,600 MP over 4 stages| MON[Monuments<br/>one of each per world]
    D --> V{Victory path<br/>held 24h}
    I --> V
```

Supporting loops (§7.1) are drawn separately so the core diagram stays
readable. They plug into the core loop at the boxes shown, but the core loop
runs without them:

```mermaid
flowchart LR
    H[Tech / Domains<br/>core loop] -.->|unlocks| AB[Aether abilities<br/>3 shots per tower per 24h]
    AB -.->|Bridge, Wall, Purge, Siphon| I[Attack enemy tile<br/>core loop]
    AB -.->|Reveal Empire, Survey Sweep| SC[Scouting]
    DP[Diplomacy<br/>fealty, truces] -.->|who you can attack| I
    DP -.->|Diplomatic Dominance| V{Victory path<br/>core loop}
    H -.->|unlocks| SD[Sky Dock<br/>not a monument]
    SD -.->|Bombard| I
    MON[Monuments<br/>core loop] -.->|grant| MA[Monument abilities]
    MA -.->|Sovereign Siege Engine Strike, Aegis Lock| I
    MA -.->|Imperial Exchange Levy| G[Gold<br/>core loop]
```

Read the diagram as: **manpower → reach → garrisoned land → towns and slots →
structures → more manpower**. Gold and tech are a side engine that multiplies
what the main engine does. Gold comes mainly from **towns**, which earn more as
they grow a tier, and from **docks**. War is the second way to get land (and towns) once neutral ground runs out.
Military buildings shape what war costs.

**Why garrison plain tiles by hand?** Auto-garrison skips most of a beacon's disk
(see the reach notes above), and garrisoning one of those plain tiles costs 20 MP and
a development slot. It buys three things:

- **Defense.** FRONTIER has zero defense: an enemy captures it with a 15 MP
  attack and no roll. A SETTLED tile makes the attacker muster 40–60 MP and
  win a roll, gets exposure-based defense from friendly neighbours, and can
  hold a fort (§7).
- **Roads, which mean gold.** A town joined to other Town-tier-or-higher
  towns by an unbroken run of *garrisoned* tiles gets +50% gold for the first
  connection, +40% for the second and +30% for the third, up to +120%
  (`connectedTownBonusForPlayer` in `economy-network.ts`; domains add more per
  step). FRONTIER tiles don't count as road, so a gap of ungarrisoned ground
  breaks the connection.
- **Beacon sites.** A Relay Beacon needs a SETTLED tile, so garrisoning a tile
  at the reach edge is how you set up the next push.

**Reach, not Expand To, is how territory grows** (`packages/shared/src/reach/reach.ts`):

- Towns (radius 3), docks (radius 1) and Relay Beacons (radius 5) are *reach
  anchors*. When one activates, every neutral land tile in its radius becomes
  your FRONTIER **instantly and free** (`autoClaimFrontier` in
  `runtime-reach-border-apply.ts`). A Relay Beacon goes further: every time
  one finishes building it claims every neutral land tile in its whole radius that your
  border holds, including ground that was already in your reach but still
  neutral (`claimNeutralAlreadyInReach`). Land a rival's live reach holds is
  never taken this way. The ground inside your reach is therefore normally
  already yours as FRONTIER, and a beacon sweeps up any that isn't.
- Only some of that FRONTIER is garrisoned on its own: town and dock tiles, resource
  tiles you've revealed, and plain tiles inside a town's support ring (radius
  1, or 2 at City and up; owner call 2026-11-23, it was Great City) (`isAutoSettlementEligibleTarget` in
  `territory-automation.ts`). The rest stays FRONTIER, with zero defense,
  unless you garrison it by hand (20 MP, only while in reach).
- **Ground outside reach stays thin.** FRONTIER claimed or captured outside
  reach doesn't decay, but it can't be garrisoned, so it never gains defense,
  and it is lost at once if its chain of frontier back to garrisoned land is cut
  (encirclement). A SETTLED tile whose reach is taken away is downgraded back
  to FRONTIER.
- A Relay Beacon has to go on a SETTLED tile you own. So the growth step is:
  get a garrisoned tile near the edge of your reach (usually a resource or
  town-ring tile that auto-garrisoned) → build a beacon there (50 MP and instant for the first five, then 100 MP and 30s) → its
  radius-5 disk auto-claims the next ring of land → repeat.
- **Expand To is the way across gaps, not a way to garrison.** Its lasting use
  is reaching a town or dock outside your reach. Towns and docks auto-garrison
  even when out of reach, and then act as a new anchor. Any other tile claimed
  beyond reach stays FRONTIER: it can't be garrisoned until reach covers it, and
  it is lost at once if it is cut off from supply (encirclement).

The key idea is that **towns are never built, only acquired**. World gen
places `max(70, 180 × worldScale)` neutral towns, and the only ways to own
one are to garrison onto it or capture it (`docs/game-mechanics.md` §2, §4).
Towns are what raise the manpower cap. So the whole loop points outward:
growing your economy *means* taking the land around you.

## 3. Player verbs

| Verb | What it does | Primary cost | Where |
|---|---|---|---|
| **Relay Beacon** | The main growth verb. An outpost on a SETTLED tile that anchors reach radius 5. Every neutral tile in that radius becomes your FRONTIER for free | First five owned: 50 MP, instant, no food slots; later: 100 MP, 100s, one food slot | `relayBeaconManpowerCost`, `relayBeaconBuildDurationMs`, `OUTPOST_REACH_RADIUS` |
| **Explore** | Plan a scout drone route from your AFC through stops on unexplored ground (each leg up to 20 open tiles), then straight home: it reveals radius 3 around itself, claims nothing, and files a scout report. It flies over rival land too, and each House it crosses is alerted (2026-12-05) | 1 charge per stop (8 held, each back 4h after use); one drone in the air; 1.5s per tile past your land, 0.5s over it (halved 2026-12-29) | `planScoutDroneFlight`, `apps/simulation/src/scout-drone/` |
| **Expand To** | Claim an adjacent neutral tile. Not offered on unexplored tiles (Explore is). Mostly used *beyond* reach to reach a town or dock, which then auto-garrisons and becomes an anchor. Other out-of-reach claims stay FRONTIER (can't be garrisoned; lost only if cut off from supply) | 10 MP within 3 tiles of your nearest garrisoned town, AFC or dock, +5 per tile beyond (6 tiles 25, 10 tiles 45); 7.5s (×1.5 forest/hills) | `expandManpowerCostAt`, `FRONTIER_CLAIM_MS` |
| **Garrison** | FRONTIER → SETTLED: produces yield, gains defense, can hold a structure. Only legal in reach (towns, docks, AFCs, relics and Relay Beacons excepted: they make their own reach). Auto-garrison does this for towns, docks, revealed resources and town-ring tiles, per the player's opt-in (see below) | 20 MP, same time as an EXPAND on that tile (first 10 lifetime garrisons instant), uses a development slot | `SETTLE_MANPOWER_COST`, `garrisonBaseDurationMsAt`, `INSTANT_GARRISON_COUNT` |
| **Build** | Place one structure on a garrisoned tile | MP (e.g. Hydrogarden 80, Fort/Bank 300) plus a resource slot, 1–10 min | `structure-registry*.ts`, `structure-slots.ts` |
| **Upgrade town** | Raise a town's tier once its population passes the threshold | 20/40/80/160 gold plus 1 FOOD slot | `TOWN_TIER_UPGRADE_GOLD_COST` |
| **Research** | Buy a tech (instant). Cost rises with the number already owned | 10 gold, then +30/+40/+50 per tech | `techGoldCostForResearchedCount` |
| **Choose domain** | Pick one doctrine per tier (5 tiers) | 40 → 1,800 gold | `domain-tree.json` |
| **Muster / Attack** | Stage manpower on up to 2 flags (+ domain bonuses), then capture adjacent enemy tiles | Depends on the target: 10 MP (barbarian) to 960 MP (Thunder Bastion). See §7. 15s combat lock | `requiredMusterForTarget`, `ATTACK_MANPOWER_LOSS_RANGE`, `COMBAT_LOCK_MS` |
| **Build military** | Forts (defense), Siege Battery/Tower/Dread Tower (attack), Observatory (vision, protection from abilities) | Fort ladder 150–960 MP plus TITANIUM slots. Siege ladder 60–240 MP plus UMBRITE slots only (1/2/3); a fresh build steps down to the best tier whose UMBRITE slots fit | `FORT_TIER_LADDER`, `SIEGE_TIER_LADDER` |
| **Build monument** | One of six globally unique monuments (Imperial Exchange, Sovereign Siege Engine, Aegis Dome, Astral Dock, Census Directorate, Titanium Levy). Built in 4 stages. Each is locked by a tech, and the first empire to build one locks everyone else out | 3 × 1,000 MP, then 1,600 MP: 4,600 MP in total, plus a CRYSTAL slot per stage | `MONUMENTAL_STRUCTURE_TYPES`, `structure-costs.ts` |
| **Build Sky Dock** | Ability structure, not a monument. Needs a powered Aether Tower and grants Bombard (range 30, 20 min cooldown, 15% base miss chance, +25% against forts). A hit makes the tile unclaimed and razes Relay Beacons, siege structures and half-built structures (a fort mid-upgrade falls back to its old tier); towns and other finished buildings stand | 150 MP, doubling per Sky Dock owned | `SKY_DOCK` in `structure-costs.ts`, `SKY_DOCK_BOMBARD_*` |
| **Rush-buy** | Finish an in-progress garrison or build with gold | 0.5 gold × MP × fraction of time left | `rush-buy.ts` |
| **Queue / Waypoint** | Plan garrisons, builds and routes that run while you're away | — | `dev-queue.ts`, `waypoint-planner.ts` |
| **Diplomacy** | Oaths of fealty (one liege, one sworn House), and truces of 12h or 24h | Breaking a truce locks you out of truces for 24h | `social-state.ts` |
| **Abilities** | Reveal Empire, Survey Sweep, Aether Purge/Bridge/Wall, Siphon, terrain shaping, monument strikes. Each is unlocked by a tech. See §7.1 | Tower-cast abilities spend one of the tower's 3 shots per 24h (`aether-tower-shots.ts`); monument abilities keep cooldowns, 10 min to 24h (a few also cost gold) | `ABILITY_DEFS` in `server-game-constants.ts` |

## 4. Nested loops

Each loop feeds the next one up. The moment loop earns manpower's worth of
land, the session loop turns that land into development, the daily loop
turns development into town tiers, and the season loop turns town tiers into
a victory hold.

### 4.1 Moment-to-moment (a minute or two): "push the reach edge"

1. Look at the reach overlay. Where is the edge of my reach, and what is just
   past it: a town, a dock, food, resources?
2. Pick a garrisoned tile near that edge and build a **Relay Beacon** (50 MP
   and instant for the first five owned; 100 MP and 100s after that).
3. When it activates, every neutral land tile within radius 5 becomes your
   FRONTIER at once. **FRONTIER has zero defense**, so any adjacent enemy takes
   it without a roll (`frontier-combat.ts`).
4. Auto-garrison (20 MP, same time as an EXPAND each, one per free development slot) works through
   the tiles that qualify: towns, docks, revealed resources, and the town
   support ring, but only in the categories the player has opted into (below). Garrison other tiles by hand if you want them defended or need
   one as the next beacon site.
5. Garrisoned tiles yield, can hold a structure, add to your exposure-based
   defense, and one of them becomes the next beacon site.

For a town or dock outside reach, **Expand To** a path of tiles out to it
(10 MP each, 7.5s, or 11.25s on forest or hills). The town or dock
auto-garrisons and anchors its own reach. The path tiles behind it stay
FRONTIER until reach covers them; they are lost only if cut off from supply.

The feedback at this scale is the beacon's disk filling in all at once, the
border jumping outward, a waystation popping when you land on one, and
resource tiles lighting up.

**What limits it:** your manpower pool, your 3 development slots
(`DEVELOPMENT_PROCESS_LIMIT`, up to +4 from domains). Beacons, garrisons and
builds all share those slots. And reach itself (§6.2).

### 4.2 Session loop (a 15–30 minute check-in, or one ~1h daily visit): "spend the refill, set up the next one"

1. **Arrive.** The Activity dashboard opens with "since you were away":
   combat, captures, waystation activations (`docs/activity-dashboard-plan.md`).
2. **Collect** accrued yield (capped at 12h of accrual).
3. **Triage threats.** Retake lost frontier, and fort up any exposed garrisoned
   tiles.
4. **Spend manpower** on beacons toward the next town or food tile, Expand To
   paths to out-of-reach towns and docks, garrisoning, and building.
5. **Spend gold** on the next tech, a domain, or a town tier upgrade. Rush-buy
   anything close to finishing.
6. **Queue the future.** Up to 20 server-side dev-queue entries (plus 40
   client-planned ones) and waypoint routes that the server replays after
   15s offline (`WAYPOINT_OFFLINE_GRACE_MS`).
7. **Leave.** Manpower refills while you're away.

The session is sized to spend the manpower that built up since your last
visit. How long a full refill takes depends on how you've built your empire
(§5), not on a fixed timer.
Queues and waypoints exist so that leaving doesn't waste the time you're
away.

### 4.3 Daily loop (about 12h cadence): "grow a tier"

- Manpower refills. Fill time varies by empire: each town adds cap and regen
  at a 12h ratio, but the starting capital (720 MP at 0.4/min, about 30h),
  cap-only bonuses (Ancillary Depot +600, neural-works networks) and reduced
  regen from towns past the fifth all stretch it.
- Town populations grow toward the next tier (10k → 100k → 1M → 5M). Garrisoning
  plain land does *not* grow towns. Growth depends on the town itself
  (`runtime-population-growth.ts`): its tile must be garrisoned, it must be
  **fed** (its FOOD-slot demand met), there must be no combat within 10
  tiles in the last hour, and it must not be in the 10-minute capture shock.
  Growth follows a logistic curve toward the town's max population and is
  multiplied by Incubation Engine, a 24h-peace bonus (×1.2), domains and empire
  integrity. You upgrade with gold and an extra FOOD slot. A higher tier raises the manpower
  cap and regen (150 → 300 → 450 → 750 → 1,350 cap).
- Truces (12h or 24h) and victory holds (24h) are sized in days too.

### 4.4 Season loop (no fixed length): "pick a path and hold it"

A season has no maximum length. It ends when one empire (for Diplomatic
Dominance, a realm of a liege and its sworn Houses, crowning its top liege) holds a victory path
continuously for 24 hours (`SEASON_VICTORY_HOLD_MS`); the hold restarts if the
leader changes or the condition lapses. The only other way a season ends is an
admin forced rollover (`POST /admin/season/start-next?force=true`), which
archives the season with no winner. `SEASON_LENGTH_DAYS = 30` is still
declared in `packages/shared/src/config.ts`, but nothing reads it.

The phases the AI planner models (`docs/game-mechanics.md` §7), which match
the player arc:

| Phase | Player focus | Typical actions |
|---|---|---|
| **Opening** (day 0–2) | Grab a town and 4 food slots, and push reach outward | Relay Beacons, Expand To a nearby town, first techs (Agrarian Works) |
| **Build-up** | Grow town tiers, fill slots, pick domains | Structures, town upgrades, docks, clearing barbarians |
| **Contact / war** | Borders meet. Take towns, docks and resource tiles from rivals | Muster, siege batteries, forts, truces and oaths of fealty |
| **Victory race** | Reach a threshold and hold it for 24h while everyone else turns on the leader | Defend the path you're on, or pivot to another |

Victory thresholds (`SEASON_VICTORY_*`): towns ≥50%; ≥55% of all coin income on the
map, ahead of every rival and ≥1,000 coin/day; ≥80% of one resource type; ≥55% of docks (min
3); a realm (Houses joined by fealty) ≥66% of land with you as its top liege, sworn to nobody in it. All are held
for 24h, and the client streams leader and hold-time live, so there are no
hidden standings.

### 4.5 Meta loop (across seasons)

Territory and progression reset each season. These carry over: account,
cosmetics, history, and the **galactic layer** ([game-mechanics.md, Galactic layer](game-mechanics.md#galactic-layer)).
A season winner gets a durable, nameable Planet and a "Duke" title, plus
one-time starting bonuses in the next season (`GALACTIC_WONDER_*`). The
winner of an open hosted sector's contest gets a Planet too, and its other
Houses their Outposts and Stipends; a private hosted sector earns none. Planet
holders get Space View: an Influence bank, a daily Production build rate, the Duke panel and the Senate.
New seasons need a player vote to start.

**Known gap:** the meta layer gives little to an empire that *isn't* winning
seasons: Outposts give Influence and Senate weight only, and Stipends are a
small one-time Influence payout.

## 5. Economy: sources, sinks, and the gate

| Resource | Sources | Sinks | Role |
|---|---|---|---|
| **Manpower (MP)** | Cap and regen come from the starting capital (720 cap, 0.4/min average paid in four-hour refills) plus each owned town by tier. Cap and regen scale separately, so there's no fixed time to fill the pool. Regen weight per settlement drops (×1 for the first 5, ×0.5 up to 15, ×0.2 after). Ancillary Depot and neural-works bonuses | Expand 10+ (scales with frontier held), Garrison 20, Relay Beacon 50 for the first five / 100 later, structures 80–960, attacks 10–960 depending on target (via muster) | **The pacing gate.** Everything physical costs MP |
| **Gold** | **Towns**: about 10/day base per fed town, ×1 / 1.25 / 1.75 / 2.1 at Town / City / Great City / Monumental City (`townPopulationMultiplier`), plus the road-network bonus and Manufactories, all added together. Paused while a town is unfed. **Docks**: a base amount per dock plus a bonus per connected dock (`DOCK_INCOME_PER_MIN`, Harbor Exchange adds more). Also Banks and barbarian clears (+5). Stops after 12h inactive | Tech (rising cost), domains, town upgrades, rush-buy, synthesizer upkeep, town administration, a few abilities | Support currency: progression and acceleration |
| **FOOD / TITANIUM / CRYSTAL / UMBRITE** | *Slots* from owned resource tiles (FARM 1, FISH 2, …), boosted by structures and domains | Each structure or town tier permanently *occupies* a slot. If a slot is lost, the structure goes **dormant** instead of being destroyed | Slots, not stockpiles. Land quality limits development |

**Why manpower is the gate:** gold was rescaled so it could no longer outrun
every sink (`docs/product/resource-and-manpower-economy.md`). Manpower is capped by
town tiers, and towns come only from land. So the only way to act more often
is to **own more and better towns**. That is what connects the economy back
to expansion and war.

## 6. Reinforcing and balancing loops

### 6.1 Reinforcing (the snowball)

- **Town engine:** more land → more towns → higher tiers → bigger MP cap and
  regen **and** more gold per town → more land and faster tech.
- **Slot engine:** more resource tiles → more slots → more active structures →
  more growth, income and defense.
- **Road network:** a town linked to up to 3 other Town-tier-or-higher towns
  by unbroken garrisoned land gets +50% / +40% / +30% gold per link
  (`connectedTownBonusForPlayer`). This rewards garrisoning the corridors
  between towns, not just the towns themselves.
- **Tech and domains:** multipliers on everything above, including +1
  development slot doctrines that speed up the moment loop itself.

### 6.2 Balancing (what stops runaway growth)

- **Reach.** Ground only stays yours inside your reach border. Towns grant
  radius 3, Relay Beacons and outposts radius 5, docks radius 1 (`reach.ts`).
  FRONTIER outside reach can't be garrisoned and lives only as long as its
  supply chain to garrisoned land holds (encirclement), and a SETTLED tile that
  loses reach is downgraded to FRONTIER. Garrisoning (manual
  or auto) is only legal in reach, except for towns and docks. Losing a beacon
  or town pulls reach back over its whole disk, so anchors are what really
  hold territory. Reach turns "expand anywhere" into a sequence: take an
  anchor → its disk auto-claims → garrison an edge tile → beacon → repeat.
- **Development slots.** 3 concurrent settle/build processes (up to 7 with
  domains), shared between garrisoning and building. This is intentional
  friction between expanding and optimising.
- **Diminishing MP regen per settlement** and the empire-wide storage cap
  (income × 12h).
- **Towns are a cost first** (2026-12-30). A taken town gives manpower at once
  but costs coin every day and earns none until it has a coin building, so
  taking it and developing it are two choices.
- **Place matters** (2026-12-31). Hills and ore, water and grass each favour a
  different building, and neighbours of a kind lift each other, so towns differ
  and a good plot is worth more than a first plot.
- **Coin limits** (2026-12-28). A town's coin bonuses add up instead of
  multiplying, and past 5 towns each new town raises the coin upkeep of all of
  them (`town-administration.ts`).
- **Slot dormancy.** Building past your land's slot supply does nothing.
- **Exposure-based defense.** Wide, stringy borders are weak, and FRONTIER
  tiles have zero defense.
- **Encirclement.** Losing a key tile can cut off nearby frontier; when an
  enemy capture made the cut, the cut-off frontier becomes theirs.
- **Leader pile-on.** The 24h hold and live standings let everyone see and
  target the leader.
- **Barbarians.** 80 seeded camps wake up when you border them and can
  multiply onto valuable tiles.

## 7. Conflict loop

1. **Scout:** vision is small by default (radius 1, +1 on hills). Waystations,
   beacons and observatories extend it (world-generated Watchtower sites were
   removed on 2026-12-23).
2. **Build military:** forts on exposed garrisoned tiles, siege buildings behind
   your front line (they can go on ungarrisoned frontier too), and observatories
   for vision and protection from enemy abilities. These are the *defense* and
   *attack* halves of the conflict loop, paid for with manpower and resource
   slots, so they compete with economic structures for the same budget.
3. **Stage:** plant muster flags (cap = 10% of MP cap). Manpower gathers at
   180/min base; from a 4,000 manpower reserve (cap or pool, the larger) it
   rises so a pool at the cap can be staged in about 20 minutes, a landing
   reserve above it in longer, since the rate falls as it drains
   (`musterFillRatePerMin`, 2026-12-27).
4. **Strike:** the manpower an attack needs depends on the target
   (`requiredMusterForTarget`, `ATTACK_MANPOWER_LOSS_RANGE`). The flag must
   hold the maximum. The amount actually lost is random within the range,
   whether you win or lose:

   | Target | Manpower lost |
   |---|---|
   | Barbarian tile | 10 (from the pool, no muster needed) |
   | Enemy FRONTIER | 15. Captured instantly, no roll |
   | Garrisoned, no fort | 40–60 |
   | Palisade | 100–150 |
   | Fort | 200–300 |
   | Titanium Bastion | 350–480 |
   | Thunder Bastion | 800–960 |

   Each fort tier's maximum equals that fort's build cost: *attacking it costs
   as much as building it*. There is a 15s combat lock (2s/tile march for
   muster auto-attacks). Win chance = atk² / (atk² + def²)
   (`frontier-combat.ts`). Siege buildings multiply attack (×1.6 / 1.8 / 2.0)
   and forts multiply defense (×1.35 / 2.5 / 4 / 8). A besieged town (its owner holds none of its 8 surrounding land plots, garrisoned or frontier, and a non-allied rival holds one of them) defends ×0.75 (2026-11-27). A fort's perimeter
   lends its owner's garrisoned tiles around it a share of that bonus
   (radius 1 at 1/3 for Palisade, radius 2 at 1/3 for Fort, radius 2 at 1/4 for Titanium and 1/5 for Thunder Bastion;
   `fort-perimeter.ts`), and plain frontier tiles inside a perimeter
   auto-garrison at the normal cost.
5. **Resolve:** the winner takes the tile, including any town, dock or
   resource record on it. **A captured tile lands as FRONTIER, not SETTLED**
   (`runtime-lock-resolution.ts`). Captured buildings (forts, observatories,
   economic structures, AFCs) auto-garrison straight away when inside your reach;
   outside it only an AFC does. Only tiles that make their own reach can be
   garrisoned outside reach (owner rule 2026-12-12; relics added 2026-12-15),
   but a human's captured relic waits for a hand garrison (AI Houses auto-garrison theirs). Captured towns and docks
   auto-garrison only if they are outside your reach and
   the player's towns auto-garrison opt-in is on (`capturedTileWillAutoSettle`). Everything else has to be garrisoned by hand
   (20 MP, in reach) or it stays zero-defense FRONTIER; outside reach it can't
   be garrisoned and is lost at once if cut off from supply. A failed assault can
   lose the **origin** tile.
   Eliminated players redeploy when they choose (Redeploy).
6. **Consolidate:** garrison captured ground, re-anchor reach, fort the new
   border, or offer a truce.

Barbarians are the tutorial for this loop: combat without PvP risk that pays
gold. Stage Muster unlocks when you first touch a barbarian.

### 7.1 Supporting loops: what is core and what isn't

A rule of thumb for what counts as core: a system belongs in the core loop if
the main cycle (manpower → reach → land → towns → manpower) stops or changes
shape without it. Otherwise it's a supporting loop that plugs into the core
loop at a named point.

| System | Verdict | Why | Where it plugs in |
|---|---|---|---|
| **Town gold** | **Core** | Towns are what the core loop builds toward, and they are the main gold source. Growing a tier raises MP *and* gold | Towns → Gold |
| **Dock gold** | **Core (part of the economy)** | Docks are reach anchors, gold sources, and a victory path (Maritime Supremacy) at once. Island-heavy maps make them important | Reach → Docks → Gold, sea crossings |
| **Military buildings** | **Core, in the conflict loop** | War is the second source of land. Forts and siege set how much taking land costs, and they compete with economic buildings for MP and slots | Structures → Attack/defense |
| **Aether abilities** | **Supporting (tactical layer)** | Each is unlocked by a tech and limited only by the casting Aether Tower's shots (3 per tower per 24h, 6 with Resonance Governor). They change *how* you fight or scout (Aether Bridge crosses water, Aether Wall blocks, Reveal Empire, terrain shaping; Siphon, which needs an Observatory within 30 tiles, zeroes the output of enemy town and resource tiles in a 3×3 area for 60 min) but spend nothing from the core economy. Nothing in the core loop stops without them | Tech → abilities → Attack/scouting |
| **Waystations** | **Core (reward for expanding)** | About one per 400 tiles, world-generated. Claiming its tile makes the Survey Rig available to activate; pressing **Activate** grants one random reward and removes the rig and hovering prompt (AI captures collect automatically): a 5-minute look at the nearest unseen town, a +5,000 population burst to the nearest town you own (coin instead if you own none), a free tier-1 tech (coin if none are left), a resource site on that tile, coin, or a manpower grant (`runtime-waystation-activation.ts`). They are a direct reason to push reach toward a particular spot | Reach → Waystations → Slots / Towns / Tech |
| **Monuments** | **Core as a late-game sink, supporting through their abilities** | Six globally unique buildings that cost 4,600 MP, which makes them the biggest manpower sink in the game. Unlike economic or military buildings, they give *abilities*: Imperial Exchange Levy (takes 100% of a target's gold, 24h cooldown), Sovereign Siege Engine's Worldbreaker Shot (free, once every 24h: a 3x3 crater that destroys every building in it and takes 5M population from each town, destroying any it empties — the only way to destroy a town — and ending growth for good in any that survive; firing reveals the engine to every House, which keeps it on the map in fog for the rest of the game), Aegis Dome's Aegis Lock (blocks attacks for 15 min, 60 min cooldown), Astral Dock Launch (1,000 gold, 24h satellite). Census Directorate and Titanium Levy feed manpower instead | Manpower → Monuments → abilities |
| **Sky Dock** | **Supporting (ability structure, not a monument)** | Works like a monument ability but isn't unique and has no stages: 150 MP (doubling per copy), and it needs a powered Aether Tower. Its Bombard hits tiles up to 30 away | Tech → Sky Dock → Attack |
| **Diplomacy** | **Supporting (social layer)**, with one exception | Fealty and truces decide *who* you fight and when, not how you grow. A liege and its sworn House can't attack each other, and breaking a truce locks you out of truces for 24h. The exception: **Diplomatic Dominance** is a victory path, so for a player going for it, diplomacy moves into the season loop | Choice of attack target; the Victory path |

Keep supporting loops out of the core loop diagram. Mention them where they
plug in, so the diagram stays readable and the core cycle stays visible.

## 8. Onboarding loop (first session)

As implemented in `client-onboarding-checklist.ts`:

1. There is no intro slideshow: the old 8-step guide modal was removed, so a
   new player lands straight on the map. New accounts get the non-blocking
   [tutorial guide](tutorial-guide-plan.md) in the bottom-left corner, which
   teaches by doing: look around, the checklist goals below, manpower,
   commissioning a Manifest (required before building), building, muster
   flags and the Activity dashboard. Older accounts keep the checklist alone.
2. The existing checklist has 4 goals: **find a town → Expand To it → find
   food → Expand To 4 food slots**. It highlights town and food objectives
   directly, not intermediate land. Only garrisoned food supplies slots.
   When no objective is in reach, it retains the Relay Beacon note:
   ordinary expansion and plain-land garrisons do not extend reach.
3. The starting capital is sized for about 40 expands and 8 garrisons before
   you wait on regen (`STARTING_CAPITAL_MANPOWER_CAP` comment). On top of
   that, every new empire lands with a one-time +2,000 manpower reserve that
   may sit above the cap (`LANDING_MANPOWER_RESERVE`,
   `packages/shared/src/landing-manpower-reserve.ts`), plus, for a late
   joiner (or a player respawning after elimination), the starting capital's
   regen since the season started. The first session is
   long enough to finish the checklist without stalling.
4. Newly generated worlds require 50 spaced starting sites with first food
   within three land steps (already in AFC reach), four slots within six,
   and a town within eight.
   Live placement revalidates amenities; exhausted mature worlds can still use
   a logged fallback. See [the opening contract](product/new-player-opening.md).

At the end, the player is food-secure with a second town, which is the full
town-engine loop at small scale.

## 9. Pacing numbers

| Knob | Value | Source |
|---|---|---|
| World | 640×320, toroidal | `config.ts` |
| Expand | 10 MP near home, +5 per tile beyond 3 from your nearest town/AFC/dock (see game-mechanics.md), 7.5s (11.25s forest/hills) | `expandManpowerCostAt`, `FRONTIER_CLAIM_MS` |
| Garrison | 20 MP, 7.5s (11.25s forest/hills) = EXPAND time; first 10 lifetime garrisons instant | `SETTLE_MANPOWER_COST`, `garrisonBaseDurationMsAt`, `INSTANT_GARRISON_COUNT` |
| Relay Beacon | First five: 50 MP, instant, no food slots; later: 100 MP, 100s, one food slot. Radius 5; claims neutral tiles as FRONTIER, free | `relayBeaconManpowerCost`, `OUTPOST_REACH_RADIUS` |
| Development slots | 3 (+1 each from 4 domains) | `DEVELOPMENT_PROCESS_LIMIT` |
| Attack | 10–960 MP depending on target (§7), 15s lock | `ATTACK_MANPOWER_LOSS_RANGE`, `COMBAT_LOCK_MS` |
| Structure build | Economic 5 min, Fort/Observatory 10 min, Beacon/Siege 1 min | `*_BUILD_MS` |
| MP cap by town tier | 150 / 300 / 450 / 750 / 1,350, each tier's regen = cap / 720 min | `TOWN_MANPOWER_BY_TIER` |
| MP regen weight per town | ×1 for the first 5, ×0.5 up to 15, ×0.2 after | `manpowerRegenWeightForSettlementIndex` |
| Cap-only MP bonuses | Ancillary Depot +600 (+10% of the town's base cap, 35% with a Reserve Lattice) | `ANCILLARY_DEPOT_*`, `NEURAL_WORKS_NETWORK_*` |
| Starting capital | 720 MP cap, 0.4/min | `STARTING_CAPITAL_*` |
| Town tier population | 10k / 100k / 1M / 5M | `town-growth.ts` |
| Town upgrade gold | 20 / 40 / 80 / 160 | `TOWN_TIER_UPGRADE_GOLD_COST` |
| Tech cost | 10 gold, then +30 (techs 1–4), +40 (5–9), +50 (10+) | `tech-economy.ts` |
| Domain cost | 40 / 200 / 400 / 800 / 1,800 | `domain-tree.json` |
| Reach radius | Town 3, Outpost/Beacon 5, Dock 1 | `*_REACH_RADIUS` |
| Passive income inactivity cap (a human idle this long stops earning; converter gold upkeep is then netted against income instead of drained from the treasury) | 24h | `PASSIVE_INCOME_INACTIVITY_CAP_MS`, `runtime-upkeep-accrual.ts` |
| Victory hold | 24h | `SEASON_VICTORY_HOLD_MS` |
| Season | No fixed length; ends on a 24h victory hold or an admin forced rollover | `season-lifecycle.ts`, `startNextSeason` |

## 10. Return triggers and what happens while you're away

**What pulls you back:**

- A full manpower bar.
- The 12h yield and gold caps.
- Town tier thresholds reached.
- Victory hold countdowns.
- Email notifications (per-category opt-in in settings).
- Waystation activations while you're away.
- The Activity dashboard's "since you were away" briefing.

**What keeps working while you're away:**

- The dev queue drains.
- Waypoint routes replay on the server.
- Enclosed regions auto-fill on garrison (`runtime-auto-fill.ts`).
- Captured anchors auto-garrison.
- Manpower regenerates.

**What you risk by being away:** ungarrisoned frontier is free to take, and
rivals and barbarians keep acting. The design accepts this, and there is
deliberately no decay for simply being offline.

## 11. Failure and recovery states

| State | Cause | Consequence | Recovery |
|---|---|---|---|
| Out of manpower | Overspent | Can't act | Wait for regen or rush-buy with gold |
| Dormant structure | Lost its slot-backing tile | Stops giving its bonus but stays standing | Retake the resource or free a slot |
| Unfed town | Not enough food support | Gold income pauses | Add FOOD slots or use Ministry Hall provisioning to reduce demand |
| Out-of-reach frontier | Lost the anchor | Stays FRONTIER but can't be garrisoned; lost at once if cut off from supply | Re-anchor with a beacon or recapture |
| Eliminated | Last tile lost | Landless until Redeploy (`REDEPLOY_HOUSE`; AI respawn at once) | Start again mid-season |
| Lost the season | Someone held a path for 24h | Season ends, score graph | Next season; the galactic layer if you won |

## 12. Known tensions and open questions

1. **Expansion goes flat in mid-game.** Beta feedback: "I stop expanding once
   my economy runs." Causes are grounded in
   `docs/expansion-motivation-exploration-brief.md`: identical claim clicks,
   shared dev slots, resource sufficiency, and flat cost relative to income.
   Moving expansion to manpower cost partly addresses the cost issue.
   Repetition and sufficiency are still open.
2. **The meta loop only rewards winners**
   ([game-mechanics.md, Galactic layer](game-mechanics.md#galactic-layer)).
3. **Empire integrity** is live but inert in practice, because its input
   metric parks near 50% for almost everyone (expansion brief §7). New
   empires get a grace period: integrity stays at 90%+ until 50 garrisoned tiles,
   then the floor fades out by 100 tiles (`INTEGRITY_GRACE_*` in
   `packages/shared/src/config.ts`). The HUD keeps integrity in the Economy
   panel and only puts a top-bar chip and warning up once it is below 50%
   (`INTEGRITY_PENALTY_PCT`), where it starts costing coin and growth.
4. **Onboarding taught the wrong growth verb.** *Mostly addressed
   2026-11-24; open items below.* The old checklist framed Expand To as how
   you grow. The tutorial guide ([plan](tutorial-guide-plan.md)) replaced it
   for players enrolled in it (every player once a season is known). Its
   "Your reach" step asks for a Relay Beacon and ticks from game state only
   when one is built (saved progress past it also counts it done). The beacon
   step explains reach ("You can only Garrison inside it. A beacon widens
   it."), and food targets are only ever inside reach. The plain-words pass
   (PR #2951) removed the false "uses one food slot" line, and the last card
   no longer lists "expand". The old 5-minute decay for ground beyond reach
   no longer exists (§2): such land stays FRONTIER, can't be garrisoned, and is
   lost only if cut off from supply. Still open: the town step still says
   "Expand To" without saying that plain land beyond reach can't be
   garrisoned; and the older four-row checklist, still shown to an account
   with no guide progress when the gateway sends no season id
   (`isEnrolledInTutorialGuide`), still says "Expand To".
   [The opening contract](product/new-player-opening.md) keeps those rows.
5. **Most of a beacon disk stays FRONTIER.** Auto-garrison only takes towns,
   docks, revealed resources and the town support ring. Everything else in a
   radius-5 disk is zero-defense FRONTIER that any neighbour takes without a
   roll, unless you spend 20 MP a tile garrisoning it. That isn't necessarily
   bad: it makes *which* plain tiles to garrison a real choice between defense,
   road corridors between towns, and beacon sites. But neither the UI nor the
   guide explains the trade-off. A guide step asking the player to garrison
   one plain border tile was drafted and dropped (2026-11-23): it lengthens a
   16-step guide, and telling every new player to spend manpower there is an
   owner decision.
6. **The runaway leader** is held back only by the 24h hold and social
   pile-on. There is no systemic catch-up mechanic besides respawn.
7. **Siphon: design intent and code may disagree.** Siphon has been
   described as giving the caster resource slots. In the code
   (`runtime-siphon-command-handlers.ts`, `tile-yield-view.ts`) it only sets
   the targets' output multiplier to 0 for 60 minutes. Nothing credits the
   caster and nothing touches slots. The client tooltip ("siphons … at 100%
   output") suggests a transfer was intended. Needs a decision: either the
   code is missing the transfer, or the description should change.
8. **Doc drift found while writing this.** The code is authoritative:
   - *Fixed 2026-11-23:* README said combat takes a "3-second lock".
     `COMBAT_LOCK_MS` is 15s (this list used to say 30s), and attacks on
     FRONTIER are instant.
   - README says research costs "gold + strategic resources + time". It is
     instant and gold-only (`chooseTechForPlayer`). `researchTimeSeconds` in
     `tech-tree.json` is not enforced by the simulation.
   - `docs/game-mechanics.md` says Settle costs gold and gives METROPOLIS
     "120/min cap 2400". Actually `SETTLE_COST = 0` and METROPOLIS is a 1,350
     cap.
   - The expansion brief quotes `FRONTIER_CLAIM_COST = 1` and a 1.25s claim.
     The claim cost is now 0 gold and 10 MP, and the claim takes 7.5s.
   - *Fixed:* the in-game guide no longer says "plant up to 5 muster flags"
     (the 8-slide guide was removed; the client shows the server's limit).
     `MUSTER_MAX_TILES` is 2, plus 1–2 from each of four domains.
   - *Fixed 2026-11-24 (PR #2951):* the tutorial guide said a Relay Beacon
     "uses one food slot". The first 5 need none (`RELAY_BEACON_FREE_FOOD_SLOT_COUNT`).

## Auto-garrison is opt-in per category

Auto-garrison spends manpower without a click, so it is a per-player setting
(`DomainPlayer.autoSettle`, `packages/shared/src/auto-settle-prefs/`), one switch
per category: **towns** (towns, docks and the town support ring), **food**
(farm, fish), **strategic** (titanium, umbrite, crystal/gems) and **luxury** (every
other revealed resource). Values stored before the strategic/luxury split carry
one `resources` switch; `parseAutoSettleCategoryPrefs` applies it to both.

- **New humans** start with every category off. Spawn still claims the tiles
  in reach for free, but nothing is garrisoned until they choose. The prompt
  (`packages/client/src/client-auto-settle-prompt/`) lists what is in reach, the
  real manpower cost (20 per tile), the yield, and a food-shortfall warning for
  towns; each category has a stepper (nearest to the capital first) and an
  "auto-garrison these in future" box.
- **The prompt returns for anything held back.** It shows whenever there are
  candidate tiles in a category that is not switched on, for any player (not
  just new ones). Closing it (Not now, X, backdrop, Escape) dismisses the tiles
  it showed for the session, so it comes back only when *new* candidates
  appear or after a reload. Confirming only ever switches categories on.
- **Existing players and AI** have no stored value in old snapshots;
  hydration (`normalizeAutoSettlePrefs`) fills them with `DEFAULT_AUTO_SETTLE_PREFS`
  (everything on, the pre-change behavior). `DomainPlayer.autoSettle` is required,
  so a missing value is a compile error rather than "all on".
- **The client** keeps `state.autoSettle` as `unloaded | loaded(prefs)`. Until the
  server sends the value (INIT/PLAYER_UPDATE), the client's queue fill garrisons
  nothing and the prompt does not show; an older server that never sends it
  therefore gets no client-side auto-garrison.
- The gate sits at every server path that spends on the player's behalf
  (`attemptImmediateSettle`, the tick's `runTickForOwner`, and captured
  town/dock anchors in `capturedTileWillAutoSettle`) and in the client's own
  queue fill (`applyAutoSettlementQueueFromServer`). Captured *buildings* still
  auto-garrison regardless. A category left off keeps its candidates in the
  bounded eligible queue, and switching it on (`SET_AUTO_SETTLE_PREFS`, also in
  Settings > Gameplay) drains them immediately.
- Persistence is snapshot-only, so a crash between
  checkpoints can re-ask a player who had just answered.
