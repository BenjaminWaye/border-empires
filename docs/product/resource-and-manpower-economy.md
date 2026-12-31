# Resource and Manpower Economy

Status: canonical reference

This is the current-rule reference for manpower, resource slots, gold,
structures, and economic dormancy. Verify a rule in
code and update this document in the same branch when the rule changes.
The [world bible](../lore/galactic-lore.md#11-houses-and-the-planetary-economy)
defines what these systems mean in the fiction; follow the
[lore maintenance policy](../lore/README.md) when a gameplay change affects it.

## Rule sources

| Concern | Authoritative implementation |
|---|---|
| Action costs and base/town manpower | `packages/shared/src/config.ts` |
| Structure slot requirements and supply constants | `packages/shared/src/structure-slots/structure-slots.ts` |
| Current manpower calculation | `apps/simulation/src/runtime-manpower.ts` |
| Allied income/capacity/refill contributions | `apps/simulation/src/afc-specializations/afc-coalition.ts`, `apps/simulation/src/runtime/runtime-manpower-economy.ts`, `apps/simulation/src/runtime/runtime-economy.ts` |
| Refill schedule (window, per-player offsets) | `packages/shared/src/manpower-refill.ts` |
| HUD manpower gauge and Development gears | `packages/client/src/client-manpower-gauge/`, `packages/client/src/client-dev-gears/` |
| Slot demand, supply, and dormancy selection | `apps/simulation/src/resource-slot-view/resource-slot-view.ts` |
| Gold income and town support | `apps/simulation/src/player-update-economy/` |
| Build costs and placement rules | `packages/shared/src/structure-costs/` and `packages/shared/data/structure-placement-metadata.json` |

## Manpower

- Manpower is capped and regenerates. An operational owned AFC backs the starting
  capital's **720 cap** and **0.4/minute**, additive with towns and the existing
  once-per-House AFC settlement baseline. Losing the last AFC removes both AFC
  contributions until a replacement lands. Previously available reserves are
  preserved as spendable overflow; replacement landing does not refill the
  restored capacity or grant another opening reserve. The global regeneration
  floor and independent town/structure contributions retain their own rules.
- Replacement AFCs reserve **20 + 10 × max(0, global AFC losses − 1) Coin** and
  take **60 seconds** to land. The campaign counter includes every captured or
  destroyed AFC and survives restart. An invalidated site or another AFC secured
  cancels and refunds the delivery. Additional AFC expansion pricing is separate.
- Every new empire (a human on join, an AI empire at season start; not
  barbarians) lands with a one-time **+2,000** manpower reserve
  (`LANDING_MANPOWER_RESERVE`), granted at the player's first manpower settle
  in `refreshManpowerOnlyForPlayer`. An empire that lands after the season
  started also gets a late-join catch-up: what the starting capital alone
  (0.4/minute, **576/day**) would have regenerated since the active season's
  `startedAt` (`landingManpowerReserve` / `lateJoinManpowerCatchUp`), so a day-5
  joiner lands with 720 + 2,000 + 2,880. It is uncapped. Nothing is added while
  the season is pending or ended, or when the runtime has no season clock
  (`SimulationRuntimeOptions.seasonStartedAt`, wired by `seasonStartedAtClock`).
  A respawn after a true elimination (the player lost their last tile;
  `respawnIfEliminated` only, never the territory-holding settlement repair in
  `respawnPlayerOnUnownedLand`) lands anew and gets the same grant, base plus
  catch-up, on top of its restored starting manpower
  (`grantRespawnLandingReserve`, via `RuntimeRespawnContext.grantLandingReserve`),
  so a player wiped out late in the season can still stage a comeback. There is
  no ceiling on the catch-up. Like a Waystation grant it may sit above
  the cap (tracked as `waystationManpowerOverflow`), and regen pauses until it
  is spent back under the cap.
- **Regeneration is paid out in refills, not continuously.** Regen accrues at
  the per-minute rates below into a bank (`manpowerBanked`) that is settled at
  the current rate on every settle (every command and the 15s player-update
  tick), exactly like the old continuous model, but banked manpower only becomes
  spendable at the player's refill boundaries, every `MANPOWER_REFILL_WINDOW_MS`
  (**4 hours**). Because the bank is settled as it goes, a rate change (a
  captured or lost town, a new structure, the Iron Levy's regen freeze) applies
  only from when it happened, never to the whole window. Nothing accrues at or
  above the cap, and the bank never exceeds the room left under the cap. Each
  player's refill moments are offset by a stable hash of their player id
  (`manpowerRefillOffsetMs`), so refills are staggered across players.
  `manpowerBanked` round-trips through snapshots; the client derives the
  schedule from the player id and receives the payout through the normal
  periodic `PLAYER_UPDATE`. The schedule is computable by anyone who knows a
  player id; defending costs no manpower, so this is accepted.
- The HUD shows manpower as a gauge (spendable now, manpower staged in muster
  flags, countdown to the next refill; ember below an ordinary attack, green at
  the cap; below 1440px wide the gauge is a strip along the chip's bottom edge) and the Development chip as one gear per slot (busy slots spin).
- Muster flags refill from the pool at `musterFillRatePerMin`: 180/min,
  or a twentieth of the reserve (the larger of the manpower cap and the pool,
  in whole thousands) once that is more, so any House can stage all it has in
  about one visit (2026-12-27). It is split evenly across the flags still
  filling, until each is full or the pool is empty; a flag that stopped or
  awaits orders draws nothing. The
  HUD v2 orb shows "−N/min → flags" while any flag refills and an amber rim arc
  for manpower held in flags; the Manpower panel lists each flag's draw over the
  last 10 minutes (seen by this client, `client-muster-draw-log/`) and its fill
  target. The Launch Attack sheet says how long the attack's flag takes to fill
  at the current rate (`client-muster-fill-eta/`).
- After more than 24h away, `WELCOME_BACK` also carries `land`: tiles and towns
  at the last command and now, and the three Houses that took the most tiles
  (`welcome-back/away-land.ts`, saved with the player; 2026-12-27).
- On each visit the simulation sends `WELCOME_BACK`: time since the player's
  last command, coin credited, manpower paid by refills and manpower drawn into
  flags in that absence (`apps/simulation/src/welcome-back/welcome-back-ledger.ts`,
  in memory only; after a restart coin is estimated at the current rate), and
  whether coin stopped at the 24h inactivity limit. The gateway replays the
  latest one to a tab that attaches without a fresh subscribe; the Chronicle's
  "Since you last looked" card leads with it. The client keeps the newest one for
  each House and contest on the device, so a reload doesn't lose the night, and a summary of a
  few minutes' absence within 30 minutes of a night's never replaces it (2026-12-30).
- Taking a tile that holds another player's muster flag in combat credits
  the captor with the flag's staged manpower (minus any amount reserved by the
  owner's in-flight attacks), clamped to the captor's manpower ceiling; the
  flag's owner gets nothing back and barbarian captors gain nothing
  (`apps/simulation/src/muster-capture/`).
- Town cap / regeneration by tier: Settlement 150 / 150÷720 per minute, Town
  300 / 300÷720, City 450 / 450÷720, Great City 750 / 750÷720, Monumental City
  1,350 / 1,350÷720. Terrain can adjust these values at runtime.
- Town regeneration weights: first five towns 100%, next ten 50%, later towns
  20%. The global regeneration floor is 0.15/minute.
- Structures and networks can add cap or regeneration. The runtime calculator
  is the source for those interactions (Ancillary Factory/Ancillary Depot,
  Reserve Lattice, Ancillary Factory, Neural Works, Census Directorate, seasonal
  bonuses).
- Core action anchors: **EXPAND 10** (base, within 3 tiles of the nearest own
  garrisoned town, AFC or dock; +5 per tile beyond — see `expandManpowerCostAt`),
  **SETTLE 20**, ordinary ATTACK **60**,
  and Deep Strike/Naval Infiltration **120** manpower. Structure costs are
  data-driven; inspect the registry instead of assuming a common price.

### Support building prices

Owner decision 2026-12-22: town buildings are investments, not chores, and a
player may pour everything into one city. Prices are manpower.

| Building | Price | Yield |
|---|---:|---|
| Ancillary Factory (stacks, no per-town limit) | 600 | 300 manpower/day; +144 with a Neural Works in the network |
| Manufactory (stacks) | 600 | +2 Coin/day, +10% base town Coin, +20 Coin once; starts its town's own Coin |
| Ancillary Depot (stacks) | 600 | +600 cap, +10% of the town's base cap |
| Census Hall | 600 | see below |
| Neural Works / Reserve Lattice | 600 | unchanged: factories +144/day each / Depot share 10% → 35% |
| Clearing House / Trade Nexus | 300 | unchanged: Manufactory bonus 10% → 35% / connected towns +50/40/30% |
| Ministry Hall | 300 | waives tier FOOD steps within 20 tiles |
| Vivarium | 400 | 1 biota slot |
| Farm Plot, refinery boosters, basic slot converters | 300 | unchanged |
| High-yield slot converters | 600 | unchanged |
| Hydrogarden (tile or plot), refineries, Incubation Engine | 160 | unchanged |

The four network boosters (Neural Works, Reserve Lattice, Clearing House, Trade
Nexus) cost twice as much for the same strength; stronger versions were judged
overboard. Hydroworks (80) and the other buildings not listed keep their price.
Neural Works counts every factory copy in its network, not one per town.

**Growth by size:** towns with 100,000 people or more grow at half rate
(`townSizeGrowthRateMult`). It reads population, not tier, so putting off the
City upgrade does not dodge it.

### Incubation Engine and Census Hall

Incubation Engine grants **+50,000 population once on completion** and **+10%
ongoing population growth** to its supported town. It does not boost Hydrogarden
output or reduce FOOD demand; it consumes a FOOD slot. Census Hall adds
**40,000 population capacity per connected town with an active Incubation Engine**
and reduces its own town's tier-upgrade Coin cost by **50%**.

The burst is paid **once per owner per town** (`incubation-burst-guard.ts`):
removing and rebuilding the engine, or a Colonial Charter grant after a
self-built engine, pays nothing more; a House that captures the town earns its
own. It was raised from 10,000 to 50,000 (2026-11-21) to make the engine a
serious strategic build. Base growth is proportional to population (about
1.9%/h), so a 10k town needs about a day and a half to add 10k on its own; +50k
skips days of growth and also raises the town's future growth rate. It does not
skip the Coin tier upgrade.

Sources: `packages/shared/src/config.ts` (population constants),
`apps/simulation/src/runtime-structure-build-completion.ts`
(`grantIncubationEnginePopulationBurst`),
`packages/game-domain/src/server-game-constants/server-game-constants.ts`
(`incubationEngineGrowthMultiplier`), and
`apps/simulation/src/runtime-census-hall-bonus.ts`. Structure-info copy is
rendered from those shared constants in `client-population-structure-info/`;
old food-efficiency descriptions have been removed from current references.

### Forced Ancillarification

Selecting an active, owned, garrisoned Ancillary Factory offers **Forced
Ancillarification**. It permanently removes **2% of its assigned town's current
population, rounded up**, for **100 immediate manpower**. This reserve can exceed
the manpower cap, using the same overflow accounting as paid recruitment.
A town must retain at least **10,000 residents**; population loss can lower its
tier. There is a **4-hour cooldown per town**, shared by all factories supporting
it, retained through captures and restarts. Dormant, inactive, unfinished and
temporarily disabled factories cannot use it. Overlapping support rings use the
ordinary town assignment rule. The factory menu previews the exact population
cost as a resident count, without displaying the percentage, with the shared
calculation used by the server.

Sources: `packages/shared/src/forced-ancillarification/forced-ancillarification.ts`,
`apps/simulation/src/forced-ancillarification/forced-ancillarification-command.ts`,
`packages/client/src/client-forced-ancillarification/client-forced-ancillarification.ts`.

### Allied prosperity (Envoy Accreditation)

Envoy Accreditation adds 10% of each mutual ally’s Coin income, manpower
capacity and regeneration. Contributions use domestic values before Envoy
bonuses, so mutual upgrades cannot compound; allies retain their full amounts.
Coin is credited through normal passive income, and regeneration through normal
refills. This shares capacity and production, not current Coin or manpower
stockpiles. Ending an alliance removes its contribution; forming one changes
capacity without an immediate manpower grant. Reconnect source rows use the
same contribution as accrual, rather than estimating an ally’s hidden economy.

## Resource slots

FOOD, TITANIUM, CRYSTAL, and UMBRITE are **slot pools**, not stockpiled
currencies. Supply is global across a player's owned, garrisoned resource tiles;
demand is across its consumers. Gold does not use this system.

| Garrisoned tile resource | Base supply |
|---|---:|
| FARM | 1 FOOD slot |
| FISH | 2 FOOD slots |
| TITANIUM | 1 TITANIUM slot |
| GEMS | 1 CRYSTAL slot |
| UMBRITE | 1 UMBRITE slot |

- Hydrogarden adds 2 FOOD slots to its FARM tile. Hydroworks adds 2 FOOD slots
  to Hydrogardens in range.
- **Farm Plot** ([plan](../farm-plot-plan.md)): 300 manpower, no tech, no slot
  or coin upkeep. Built on an owned, garrisoned support-ring tile of an owned
  town (never a resource tile, never around the AFC); stacks one per open plot.
  An active plot supplies 1 FOOD slot, the same as a FARM tile (more on grass
  and side by side, see Ground and neighbours), without
  changing `tile.resource`. With Hyperfeed Seedstock (`agriculture`) a plot
  upgrades in place to a **Hydrogarden Plot** for the full 160 manpower: 3 FOOD
  slots (a FARM tile with a Hydrogarden), plus Hydroworks' +2 in range. The
  plot keeps its 1 FOOD while the upgrade builds; cancelling the upgrade leaves
  the Farm Plot. Slot sources report both as `STRUCTURE` rows. Constants:
  `FARM_PLOT_FOOD_SLOT_SUPPLY` (`structure-slots.ts`); supply:
  `apps/simulation/src/farm-plot/`. The per-resource auto-improve switch does
  not build plots (it improves resource tiles only). AI players do not build
  plots yet.
- Strategic deposits (Titanium, Umbrite, Gems) take no on-tile building; the
  Mine, Umbrite Rig and Ore Refinery were removed (recovery drops their saved
  records; the bare deposit keeps its base slot). Instead a **town refinery**
  (Titanium Refinery, Umbrite Refinery, Crystal Refinery: 160 manpower, 1 FOOD
  slot, several per town) stands on a town's support ring and processes one
  **field**: the 8-connected group of same-resource deposit tiles containing
  its anchor tile. The field is linked when the owner's own land (FRONTIER or
  SETTLED; water, mountains, unowned and other players' tiles block) joins the
  town tile to any field tile within `REFINERY_REACH_LAND_TILES` = 10 land
  steps (8-way). A working refinery adds `REFINERY_SLOTS_PER_TILE` = 2 slots
  to every garrisoned field tile its owner holds, plus
  `REFINERY_BOOSTER_SLOTS_PER_TILE` = 1 while an active booster of its resource
  (Titanium Smelter, Umbrite Distillery, Crystal Cutter: 300 manpower, 1 FOOD
  slot, one per town) stands on the same town's ring. It works only while
  active, while its owner holds both its tile and its town, and while the field
  is linked. Each field feeds at most one of an owner's refineries (the oldest
  assignment wins; the others are unassigned until reassigned). If the anchor
  stops being an owned deposit the refinery re-anchors to another owned tile of
  the same field. Building one auto-picks the nearest free linked field (or
  takes an explicit one); `ASSIGN_REFINERY_FIELD` changes it. Field
  eligibility, link, exclusivity and the bonus are pure rules in
  `packages/shared/src/refineries/`; the simulation applies them in the slot
  supply rebuild (`apps/simulation/src/refineries/`) and reports them as
  `STRUCTURE_BOOST` rows with the refinery / booster type. Known gap, shared
  with every slot boost: a FOOD-dormant refinery still processes its field.
- Agrarian Works adds 1 FOOD slot per owned, garrisoned FISH tile.
- **Strategic deposit placement.** On worlds generated from worldgen v13,
  every Titanium, Umbrite and Gems field (connected group of deposit tiles) has
  a tile within `REFINERY_REACH_LAND_TILES` (10) land steps of a worldgen town,
  and no deposit sits on a town or dock tile or inside a town's two support
  rings; worldgen re-places any cluster that fails this after towns are placed
  (`packages/game-domain/src/server-worldgen-strategic-reach.ts`). This prepares
  for refineries (`docs/territory-development-plan.md`, Phase 2). Existing
  worlds keep their saved deposits, and deposits created at runtime (waystation
  rewards) or spawn settlements placed after worldgen carry no guarantee.
- A structure occupies its requirements from build start until removal
  completes, including while under construction or inactive. The full table is
  `STRUCTURE_SLOT_REQUIREMENTS`.
- Town FOOD demand: Settlement 0, Town 4, City 5, Great City 6, Monumental City 7,
  before applicable waivers.
- A synthesizer in `SYNTHESIZE` mode supplies its resource; in `EXCHANGE`
  mode it is a slot consumer. Check mode before treating converters alike.

## Shortfall and dormancy

When demand exceeds supply, contributors are sorted by most recent activation
(with stable key tie-break) and made dormant until the shortfall is covered. A
newly garrisoned town participates in the same ordering. A multi-resource
structure can be short on one resource independently of another; manual
deactivation is distinct from automatic dormancy.

Resource loss can therefore make the newest relevant structures or towns
inactive. This is not periodic resource drain, and removal does not release a
slot until removal completes.

## Gold and town support

- A town's focus (`docs/game-mechanics.md`, "Town focus") multiplies its own
  Coin, manpower regen and population growth by 0.9 to 1.2. Balanced is ×1.

- Manufactories are repeatable town-industry buildings, replacing Mintworks.
  Each occupies 1 FOOD slot and yields +20 Coin on
  completion, +2 Coin/day, and an additive +10% town income per copy
  (+35% with an active local or connected Clearing House). The Industrial
  Tooling Module occupies one AFC module slot; constructing Manufactories
  requires it installed on an active owned AFC. Existing trade unlocks receive
  their module through the normal call-down system when an AFC slot is free.

- Gold is passive per-minute income, rescaled by `GOLD_RESCALE_DIVISOR = 288`.
  Baseline town income is `2 / 288` gold/minute and a dock is `0.5 / 288`;
  other modifiers and network effects are calculated in the economy module.
- A town's percentage bonuses add up on its plain Coin; they never multiply each
  other (`packages/game-domain/src/town-coin/`). Focus and Empire Integrity
  multiply the total.
- **A town costs Coin before it earns any** (owner decision 2026-12-30): a town
  makes no Coin of its own until it has a working coin building (Manufactory,
  Trade Nexus, or works selling off their slot; `townEarnsCoin`). Every
  garrisoned town costs upkeep each day: Town 2, City 6, Great City 18,
  Monumental City 36, Settlement 0, together never more than half of the
  House's income (`townUpkeepCoinPerMinute`,
  `packages/game-domain/src/server-game-constants/`). Manpower comes from the
  first day. Every House lands with the Industrial Tooling Manifest and its
  module, which does not raise the next Manifest's price; a House already in
  play without it gets it when the server starts.
- **Ground and neighbours** (owner decision 2026-12-31): everything can be built
  on every plot, but a Manufactory gives half more on hills, desert or by ore, a
  Trade Nexus +3 Coin/day by water, a Farm Plot half a FOOD slot more on grass;
  each gives more beside its own kind (a Trade Nexus beside Manufactories). Full
  rule: `docs/game-mechanics.md`, `packages/shared/src/building-site/`.
- **Town administration:** on top of upkeep, 5 garrisoned towns are free, then every town costs
  0.2 Coin/day for each town past 5, at most 8 each
  (`packages/shared/src/town-administration/`).
- Gold has no storage cap. A human's passive income stops 24h after their
  last command or subscribe (`PASSIVE_INCOME_INACTIVITY_CAP_MS`, AI exempt);
  the last activity is saved on the player record (`lastActiveAt`), so a
  restart does not stop income early.
- Town support is a separate garrisoned-territory calculation. An unfed town does
  not produce gold until support recovers. Support and FOOD slots are separate
  systems.
- FOOD has no per-minute production/upkeep ledger. FARM and FISH provide FOOD
  slot supply.

## Change checklist

1. Change the relevant shared constant, registry, or runtime computation.
2. Update or add focused tests beside that implementation.
3. Update this reference and [`../game-mechanics.md`](../game-mechanics.md)
   if the player-visible rule changes.
4. Confirm clients receive new economy/slot state through the relevant protocol
   path; a server-only update is not sufficient for a player-visible rule.

## Frontier resource networks

New seasons contain two frontier deposits in addition to the slot resources:
sedative biota and precursor salvage. Neural resin, conductive minerals and
catalyst were cut (`docs/territory-development-plan.md`, Phase 1); recovery
drops their saved deposits and installations
(`apps/simulation/src/resource-networks/retired-frontier-materials.ts`).
They are visible when explored, but require a specialised Manifest and an
owned, garrisoned matching extraction installation before supplying benefits.
Extraction installations have no upkeep (no slot requirement) and cost only
manpower to build:
Cultivation Estate 33, Reclamation Works 60. Base construction seconds equal manpower.

Every active developed tile counts as one site; there are no recipient
buildings and no per-building slot caps. Formulas live in
`packages/shared/src/resource-networks/frontier-resource-effects.ts`.

**Sedative biota (large towns' manpower).** Each developed biota site supplies 2
biota slots. Each tier needs more than the one before (`BIOTA_SLOTS_BY_TIER`):
a City needs 1 slot, a Great City 3, a Monumental City 6; Settlements and Towns need
none. A town above Town tier gives a Town's manpower cap, manpower regen and
Coin with no biota, its own tier's with all of it, and in between in proportion
to the share of its need met (`biotaShareMet`, `biotaAdjustedTownManpower` and
`biotaBlend` in `biota-town-output.ts`): a Monumental City with 3 of 6 slots gives
half-way from a Town's figures to a Monumental City's. Every slot counts, so a slot
is never wasted between tiers. Town Coin blends the tier's population
multiplier (`townGoldPerMinuteForPlayer`'s `biotaShare`; the login snapshot
reads the exported `manpowerBreakdown.biotaTowns`). A town's own
Vivaria cover slots before biota sites do: each active Vivarium on the town
tile or its support ring (`countSupportedStructures`) covers
`VIVARIUM_BIOTA_SLOTS` (1) slot, so the town draws only the rest from biota
sites and the freed slots go to other towns. The Vivarium is a Manpower-branch
building unlocked by Census Office (`census-records`): 200 manpower, 1 FOOD
slot upkeep, `same_tile` placement with no per-town limit, and it goes dormant
like any building whose upkeep slot is missing. `BiotaTownSupply.received`
counts Vivarium slots too, and `local` reports how many came from Vivaria. The
economy panel's "biota sites in use" counts only what towns still need after
their Vivaria (`biotaDemandTowns`). The town keeps its
real tier, population, Coin and growth. Ancillary Depot capacity bonuses scale
with the tier the town is working as. Slots go to towns in the order they were
acquired, oldest first (`Runtime.tileSettledAtByKey`, which resets on capture),
so a new conquest never takes biota from towns already held. The manpower
breakdown shows the loss as "Unruly towns, short of biota (N)" and lists each large
town's supply (`ManpowerBreakdown.biotaTowns`). A town short of biota is unruly:
its nameplate shows the biota icon struck through (the DOM plate layer drawn over
both the 2D and 3D maps), ranked just below unfed. Empire-wide totals (since
2026-12-15) sit in the Towns screen header and the Economy panel's biota line:
"N spare" site slots, or "N missing" in red when towns need more than they
get, counting need after Vivaria
(`empireBiota`, `packages/client/src/client-town-biota/client-empire-biota.ts`).

**Precursor salvage (finite).** Each salvage tile holds 3 loads, recorded on
its Reclamation Works (`salvageLoadsShipped`). While a Works holds loads, it gives
+1% attack and +1% defense to all the owner's troops, up to +10% (combat
breakdown label "Precursor salvage"). The `SHIP_SALVAGE_TO_COURT` command
spends one load: the Court sends an Imperial delivery of a flat 1000 manpower
(`SALVAGE_TRIBUTE_MANPOWER`; the same for every empire, so a larger cap earns
no more per load), never above the cap, and is refused when manpower is full.
AI Houses ship one load at a time when their manpower is below both 35% of the
cap and the 1000 a load brings, so each dip spends one load
(`apps/simulation/src/ai/salvage-tribute-planner.ts`). The
last load removes the deposit and leaves a depleted Works
(`isDepletedReclamationWorks`): it ends that site's arms bonus, is no longer
counted as a salvage site, and is drawn as an empty yard on both the 2D and
3D maps. The owner can dismantle it to free the tile.
Dismantling a Works that has shipped any load also removes the deposit, so a
rebuild cannot restore loads. A captured Works keeps its remaining loads.
Salvage cannot be traded or siphoned. Court Strength in the space layer is not
changed by shipments yet.

A site needs its owning House's required Manifest even after capture. Dormant,
inactive, unfinished, neutral and ungarrisoned installations contribute
nothing. Site losses invalidate the existing economy caches; network owners
settle accrued income and manpower at the old rate before a relevant tile
mutation. No frontier resource pays Coin.

New standard 640×320 maps target 90 tiles of precursor salvage, scaled by map
area. Sedative biota is
sized from the map's towns instead: 1.5 tiles per town (3 slots of demand per
town at 2 slots per site), about 550–585 tiles on a continents map of 360–390
towns and about 200 on an islands map; a map with no towns falls back to 540
scaled by area. Deposits are separated and hold 3–6 tiles. On
standard-size maps each type uses only its preferred habitat (biota in
tropical grassland and marsh, salvage in hills and near mountains), so most
start regions lack one;
smaller maps also use the secondary habitat. New frontier deposits avoid towns
and all eight adjacent support tiles; their installations do not require town
support. Saved campaigns preserve their existing biota and salvage on
recovery.

Reclamation Works shares Industrial Tooling Module (`trade`) with the
Manufactory. The Cultivation Estate uses the Frontier Export Charter
(`frontier-concessions`). There is no separate salvage warrant.

Sources: `packages/shared/src/resource-networks/`,
`apps/simulation/src/resource-networks/`, `resource-networks-worldgen.ts`.

## Diplomatic resource supply

All four upkeep resources and sedative biota (not precursor salvage) can be negotiated in independent Resource trade offers or alongside a
truce/alliance. These are exclusive renewable slots or developed sites, not a
new inventory of mined stockpiles. Upfront Coin transfers at acceptance. Houses
can also offer Coin per hour from future earnings when a deal includes slots, or
alongside a truce with no slot, where it runs for the truce's hours.
Recurring payments pause with resource delivery and draw only from earned Coin.
Inactivity pauses payments when it pauses income. Resuming play starts a fresh
income interval. After a restart, recurring payments resume from the new runtime's
start. If earnings fall short, dues share available income proportionally.
AI Houses accept Coin per hour only from the requester and only for a truce,
counting it at half the value of the same Coin upfront and only up to the
requester's spare income (earned Coin per hour not already pledged). They never
pledge their own income. A truce's Coin pledge ends early if its truce ends
early, for example when either House breaks it. For upkeep
resources only surplus beyond current domestic use and existing export
commitments may be newly promised; any developed biota site may be pledged, and
the supplier loses that site's 2 biota slots while the receiver gains them.
Offers containing salvage are refused, and agreements saved with salvage are
suspended. Received slots cannot back another export. Accepted exports
take priority over later domestic building demand.

New supply agreements run for seven days from acceptance and are binding: neither
House can end one early; only expiry or war between the two ends it. Both
resource deliveries pause when either supplier loses required output and resume
when output recovers. Ending supply releases both directions immediately after
old-rate income/manpower settlement. One-time Coin payments are not
refunded for a later shortage or cancellation. Supply contracts survive the
accompanying treaty ending. Active agreements persist through recovery; new
agreements settle at their deadline during recovery. Older agreements keep their
original expiry, or remain active until either House ends them if they had none.

Independent offers can be accepted, declined or withdrawn without creating a
truce or alliance. Unaccepted offers expire after 24 hours. A payment already
being resolved cannot be withdrawn: either party finishes/retries the same accepted
payment identity.

Starting AI negotiation values per slot or site are FOOD 4 Coin, Titanium 4,
Crystal 6, Umbrite 4, and sedative biota 10. These are
one-day-equivalent negotiation weights for an open-ended promise, not recurring
charges, guaranteed market prices or playtest-proven balance. Human offers can
use other prices. Limits: 16 active supply agreements per House, 256 per world;
16 pending offers per House, 256 globally; 10,000 slots per resource per offer. The
per-House agreement limit is shown to players ("Supply agreements in use: N/16") and
checked up front where the count is known: an independent resource trade offer is
refused when made if either House is full, naming that House
(`resource-supply-capacity.ts` in shared; the gateway reads live or memoized AI
snapshots only, never fetching an offline House's). The proactive AI trade loop
skips a House at its limit and makes no offer while full itself. The client
disables Accept/Send at 16/16 for any deal adding supply, truce and alliance
offers included. When the other House is full (its count known from a live or
AI snapshot when the trade screen opens, `supplyAgreementsFull` on the stance
reply), the screen warns but leaves Send enabled, since one of its agreements
may end before you send. Accepts, and truce/alliance terms and AI counter-offers, are
left to the simulation, whose refusal names the full House before any slot
shortfall.
