import { applyObservatoryProgressiveCost, applySlotWaivers } from "./resource-slot-waiver-application.js";
// Resource-slot supply/demand aggregation.
//
// v1 scope (§5.6): a global pool per resource, not per-tile tapping.
// `supply` sums base + boost slots across a player's owned SETTLED resource
// tiles; `demand` sums every currently-existing structure's slot requirement
// (from build start to removal completion — §5.1, "occupies a slot for as
// long as it exists"). Both are pure functions over a tile snapshot, not an
// incrementally-maintained index: correctness over micro-optimization for
// this first slice, matching how `settledTilesForPlayer` /
// `radiusStructureKeysForSettledTiles` are already re-scanned on demand
// elsewhere in this codebase (e.g. player-update-economy.ts) rather than
// tracked incrementally.
import type { DomainTileState } from "@border-empires/game-domain";
import {
  farmSiteBonus,
  type BuildingSite,
  BASE_SLOTS_BY_TILE_RESOURCE,
  TILE_SLOT_BOOST_STRUCTURES,
  townFoodSlotDemandForTier,
  ministryHallFoodSlotWaiver,
  HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS,
  structureSlotRequirements,
  converterModeOf, isSlotSourceConverter,
  type BuildableStructureType,
  type ResourceSlotSourceSink,
  type SlotResource,
  type SlotStructureType,
  type StructureSlotRequirement
} from "@border-empires/shared";
import { HYDROWORKS_RADIUS, MINISTRY_HALL_RADIUS } from "@border-empires/game-domain";
import { NO_REFINERY_SLOT_BONUSES, type RefinerySlotBonuses } from "../refineries/refinery-slot-supply.js";
import { withinRadiusOfAnyKey } from "../tile-yield-view/tile-yield-view.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { farmPlotFoodSupply } from "../farm-plot/farm-plot.js";

export type ResourceSlotTotals = Record<SlotResource, number>;

export const emptyResourceSlotTotals = (): ResourceSlotTotals => ({ FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 });

export const totalsFromSlotRequirements = (requirements: readonly StructureSlotRequirement[]): ResourceSlotTotals => {
  const totals = emptyResourceSlotTotals();
  for (const req of requirements) totals[req.resource] += req.count;
  return totals;
};

// §23.2: domain-effect count-based waivers (Dwarf Kingdom/Fortress Realm,
// Supply State, Treasury State/Enduring Realm) — redesigned from the old,
// now-inert percentage-upkeep-discount effects (fortIronUpkeepMult etc,
// meaningless once upkeep is slot occupation, not a metered quantity) into
// "your first N of this structure/town don't need the slot/requirement at
// all." Computed from the player's owned techs/domains by
// slotWaiversForPlayer (tech-domain-bridge.ts) and passed in here so this
// module stays free of any tech/domain-catalog dependency.
export type SlotWaivers = {
  observatoryCrystalSlotWaiverCount?: number;
  firstThreeTownsFoodSlotReduction?: number;
  afcCoreTownKeys?: readonly string[];
  // Dwarf Kingdom (3) / Fortress Realm (5) — the player's first N Forts (any
  // Fort-ladder tier, earliest build-order first) need zero TITANIUM slots.
  // Fortress Realm "extends" Dwarf Kingdom's exemption rather than stacking
  // with it (§23.2), so combine multiple sources via max, not sum.
  fortTitaniumSlotWaiverCount: number;
  // Supply State — the player's first N Siege Batteries (any tier, earliest
  // build-order first) need zero UMBRITE slots. A Siege Tower/Dread Tower's
  // separate TITANIUM requirement is untouched by this waiver.
  outpostUmbriteSlotWaiverCount: number;
  // Relay Beacon FOOD slot waiver — the player's first N Relay Beacons
  // (earliest build-order first) need zero FOOD slots. Always 5 (built-in).
  relayBeaconFoodSlotWaiverCount: number;
  // Treasury State — the player's first N settled towns (deterministic
  // tie-break by tile key — towns carry no founding timestamp, same
  // simplification already flagged below for dormancy ordering) each need 1
  // fewer FOOD slot.
  firstTownsFoodSlotWaiverCount: number;
  // Enduring Realm — every settled town needs 1 fewer FOOD slot, uncapped.
  // Combined with firstTownsFoodSlotWaiverCount per town via max, not sum —
  // both effects independently describe "1 fewer," and §23.2 frames Enduring
  // Realm as a broader-scope version of Treasury State's effect, not a
  // stacking bonus on top of it.
  allTownsFoodSlotWaiverPerTown: number;
};

export const emptySlotWaivers = (): SlotWaivers => ({
  observatoryCrystalSlotWaiverCount: 0,
  firstThreeTownsFoodSlotReduction: 0,
  fortTitaniumSlotWaiverCount: 0,
  outpostUmbriteSlotWaiverCount: 0,
  relayBeaconFoodSlotWaiverCount: 0,
  firstTownsFoodSlotWaiverCount: 0,
  allTownsFoodSlotWaiverPerTown: 0
});

const noWaiversConfigured = (waivers: SlotWaivers): boolean =>
  (waivers.observatoryCrystalSlotWaiverCount ?? 0) <= 0 &&
  (waivers.firstThreeTownsFoodSlotReduction ?? 0) <= 0 &&
  waivers.fortTitaniumSlotWaiverCount <= 0 &&
  waivers.outpostUmbriteSlotWaiverCount <= 0 &&
  waivers.relayBeaconFoodSlotWaiverCount <= 0 &&
  waivers.firstTownsFoodSlotWaiverCount <= 0 &&
  waivers.allTownsFoodSlotWaiverPerTown <= 0;

/**
 * Slot supply from a player's owned, settled tiles: base + boost slots from
 * real resource tiles (§5.2's table, same-tile Hydrogarden +2, the
 * Hydroworks-radius Hydrogarden bonus from §5.3, and the town-refinery bonus on
 * processed deposit tiles — territory-development-plan.md Phase 2), PLUS each active SYNTHESIZE-mode converter's own +1 slot
 * of its resource (§6.4: "a synthesizer provides exactly 1 slot of its
 * resource... so a landlocked player *can* build the one Fort/etc. that
 * needs it" — a SYNTHESIZE-mode converter is a supply *source* standing in
 * for a resource tile the player doesn't have, not a consumer; see the
 * "doesn't sit on a real resource tile" comment on SYNTHESIZER_STRUCTURE_TYPES
 * in structure-slots.ts). `hydroworksKeys` should come from
 * `radiusStructureKeysForSettledTiles` over the same player's settled tiles
 * (shared with the legacy yield view so both can never disagree on "which
 * Hydroworks are active"); `refineryBonuses` from refinerySlotBonusesForTiles
 * (refineries/refinery-slot-supply.ts) over the full tile map.
 *
 * §6.4's former "hard-capped at 1 per family, forever" rule was removed by
 * the converter-mode-flip plan (docs/plans/2026-08-06-converter-mode-flip.md
 * §Cap removal) — a player may run any number of SYNTHESIZE-mode converters
 * per family, uncapped, at flat per-converter upkeep. This function still
 * just sums whatever converters are actually in SYNTHESIZE mode; the value
 * this doc comment used to describe (a build-time gate elsewhere) no longer
 * exists.
 */
export const resourceSlotSupplyForPlayer = (
  settledTiles: Iterable<Pick<DomainTileState, "x" | "y" | "resource" | "economicStructure">>,
  hydroworksKeys: ReadonlySet<string> = new Set(),
  refineryBonuses: RefinerySlotBonuses = NO_REFINERY_SLOT_BONUSES,
  domainGrantedSupply?: Partial<Record<SlotResource, number>>,
  // Agrarian Works flat FOOD-slot bonus per owned FISH tile — see techGrantedFishFoodSlotBonus (tech-domain-bridge/fish-food-slot-bonus.ts).
  fishFoodSlotBonus = 0,
  // Told about every slot added, labelled by source, for the Economy panel's breakdown.
  onSource?: ResourceSlotSourceSink
): ResourceSlotTotals => {
  // §5.4: deliberately NOT dormancy-aware, for two different reasons per
  // structure family:
  //  - Synthesizers are explicitly excluded from demand entirely (see
  //    SYNTHESIZER_TYPE_SET below) and Hydrogarden/Hydroworks have NO slot
  //    requirement at all (by design — both boost FOOD supply itself, so
  //    charging them FOOD would be circular: their own dormancy would zero
  //    out the very supply they exist to add). None of these three can ever
  //    be dormant, so this is correct as-is.
  //  - Refineries DO consume a FOOD slot (a different resource than what
  //    they boost — TITANIUM/UMBRITE/CRYSTAL — so no circularity) and so, in principle,
  //    a FOOD-dormant refinery shouldn't still grant its field boost.
  //    Not implemented: doing so needs FOOD dormancy resolved BEFORE this
  //    function's supply output (a two-pass computation), a real
  //    architecture change touching every caller of
  //    resourceSlotSupplyForPlayer, not a local fix. Known gap, flagged for
  //    a future pass, not attempted here.
  const totals = emptyResourceSlotTotals();
  const farmSites: BuildingSite[] = [];
  for (const tile of settledTiles) {
    const isActiveStructure = tile.economicStructure?.status === "active" && tile.economicStructure?.inactiveReason !== "manual";
    const structureType = isActiveStructure ? (tile.economicStructure!.type as BuildableStructureType) : undefined;

    if (structureType) {
      const mode = converterModeOf(tile.economicStructure);
      if (isSlotSourceConverter(structureType, mode)) {
        for (const req of structureSlotRequirements(structureType as SlotStructureType)) {
          totals[req.resource] += req.count;
          onSource?.(req.resource, "CONVERTER", structureType, req.count);
        }
      }
    }

    // Farm Plot / Hydrogarden Plot: FOOD off a plain support tile (farm-plot.ts), plus the Hydroworks bonus a Hydrogarden would get.
    const plot = farmPlotFoodSupply(tile.economicStructure);
    if (plot) {
      totals.FOOD += plot.slots;
      farmSites.push({ x: tile.x, y: tile.y, type: plot.type });
      onSource?.("FOOD", "STRUCTURE", plot.type, plot.slots);
      if (plot.type === "HYDROGARDEN_PLOT" && hydroworksKeys.size > 0 && withinRadiusOfAnyKey(tile.x, tile.y, hydroworksKeys, HYDROWORKS_RADIUS)) {
        totals.FOOD += HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS;
        onSource?.("FOOD", "STRUCTURE_BOOST", "HYDROWORKS", HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS);
      }
    }

    if (!tile.resource) continue;
    const base = BASE_SLOTS_BY_TILE_RESOURCE[tile.resource];
    if (!base) continue;
    let slots = base.baseSlots;
    // HYDROGARDEN is now placement-legal on FARM only (structure-placement-metadata.json); this FARM-only boost check is kept as a defensive no-op for any HYDROGARDEN that was built on a FISH tile before that restriction landed. FISH gets a separate tech bonus below instead.
    const boostBlockedOnFish = structureType === "HYDROGARDEN" && tile.resource !== "FARM";
    const boost = structureType && !boostBlockedOnFish ? TILE_SLOT_BOOST_STRUCTURES[structureType] : undefined;
    if (boost) slots += boost;
    if (boost && structureType) onSource?.(base.slotResource, "STRUCTURE_BOOST", structureType, boost);
    if (tile.resource === "FISH" && fishFoodSlotBonus > 0) {
      slots += fishFoodSlotBonus;
      onSource?.(base.slotResource, "TECH", "agriculture", fishFoodSlotBonus);
    }
    if (
      structureType === "HYDROGARDEN" &&
      tile.resource === "FARM" &&
      hydroworksKeys.size > 0 &&
      withinRadiusOfAnyKey(tile.x, tile.y, hydroworksKeys, HYDROWORKS_RADIUS)
    ) {
      slots += HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS;
      onSource?.(base.slotResource, "STRUCTURE_BOOST", "HYDROWORKS", HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS);
    }
    // A working town refinery (and its booster) processing this deposit tile.
    for (const bonus of refineryBonuses.get(simulationTileKey(tile.x, tile.y)) ?? []) {
      slots += bonus.slots;
      onSource?.(base.slotResource, "STRUCTURE_BOOST", bonus.sourceId, bonus.slots);
    }
    totals[base.slotResource] += slots;
    onSource?.(base.slotResource, "TILE", tile.resource, base.baseSlots);
  }
  // Farm Plots on green ground and beside each other (building-site/): part slots add up over the House, then round down.
  const farmBonus = Math.floor(farmSiteBonus(farmSites, () => undefined) + 1e-9);
  if (farmBonus > 0) {
    totals.FOOD += farmBonus;
    onSource?.("FOOD", "STRUCTURE_BOOST", "FARM_PLOT", farmBonus);
  }
  if (domainGrantedSupply) {
    for (const resource of Object.keys(domainGrantedSupply) as SlotResource[]) {
      const count = domainGrantedSupply[resource];
      if (count && count > 0) totals[resource] += count;
    }
  }
  return totals;
};

/**
 * Slot demand from every structure a player currently owns across their
 * territory (settled AND frontier — Siege Batteries can sit on unsettled
 * tiles). Counts a structure regardless of status (under_construction /
 * active / inactive / removing): per §5.1 it occupies its slot for its
 * whole lifetime, from build start to the moment removal actually
 * completes (the tile field is cleared), not just while "active".
 *
 * Synthesizers in SYNTHESIZE mode (SYNTHESIZER_STRUCTURE_TYPES) are
 * deliberately excluded — per §6.4 they're a supply *source* (see
 * resourceSlotSupplyForPlayer), not a demand consumer, despite having an
 * entry in STRUCTURE_SLOT_REQUIREMENTS (needed there for their own
 * build-time gate and gold-upkeep lookup).
 *
 * Synthesizers in EXCHANGE mode ARE demand contributors — they consume a
 * slot of their resource and participate in dormancy like any other consumer.
 *
 * A settled, owned town itself also draws townFoodSlotDemandForTier(tier)
 * FOOD slots (§5.3: "a town requires ~2 food slots to be powered", +1 per
 * UPGRADE_TOWN_TIER step past TOWN — a bigger, better-fed population costs
 * more) — separate from, and additive with, any economicStructure sitting
 * on that same tile.
 */
type WaivableTile = Pick<
  DomainTileState,
  "fort" | "observatory" | "siegeBattery" | "economicStructure" | "town" | "ownerId" | "ownershipState" | "naturalWonder"
> &
  Partial<Pick<DomainTileState, "x" | "y">>;

// Shared by resourceSlotDemandForPlayer (totals) and
// resourceSlotDormantContributorsForPlayer (per-contributor dormancy sets) so
// the two can never disagree on which structures exist or how a §23.2 waiver
// reduces their demand — the exact duplicate-logic risk this codebase has
// hit before (Harbor Exchange/toDomainTile, the Fort/Siege upkeep bug).
const buildDemandContributors = (
  ownedTiles: Iterable<WaivableTile>,
  playerId: string,
  waivers: SlotWaivers,
  settledAtByTileKey?: ReadonlyMap<string, number>
): DormancyContributor[] => {
  const contributors: DormancyContributor[] = [];
  // Track which economicStructure keys are RELAY_BEACON for waiver identification below.
  const relayBeaconKeys: Record<string, boolean> = {};
  // Ministry Hall (MINISTRY_HALL, tech-tree redesign): collect this
  // player's own active Ministry Hall coordinates first so the town loop
  // below can check radius membership in O(1) per town (small array — this
  // is a rare, late-game structure).
  const ministryHallCoords: Array<{ x: number; y: number }> = [];
  for (const tile of ownedTiles) {
    if (
      tile.economicStructure?.ownerId === playerId &&
      tile.economicStructure.type === "MINISTRY_HALL" &&
      tile.economicStructure.status === "active" &&
      typeof tile.x === "number" &&
      typeof tile.y === "number"
    ) {
      ministryHallCoords.push({ x: tile.x, y: tile.y });
    }
  }
  const townNearMinistryHall = (x: number, y: number): boolean =>
    ministryHallCoords.some((office) => Math.max(Math.abs(office.x - x), Math.abs(office.y - y)) <= MINISTRY_HALL_RADIUS);
  const addContributor = (tileKey: string, field: DormancyContributorField, type: SlotStructureType, activatedAt: number): void => {
    for (const req of structureSlotRequirements(type)) {
      const key = `${tileKey}:${field}`;
      contributors.push({ key, resource: req.resource, count: req.count, activatedAt });
      if (field === "economicStructure" && type === "RELAY_BEACON") relayBeaconKeys[key] = true;
    }
  };
  for (const tile of ownedTiles) {
    const tileKey = simulationTileKey(tile.x ?? 0, tile.y ?? 0);
    if (tile.fort?.ownerId === playerId) {
      addContributor(tileKey, "fort", (tile.fort.variant ?? "FORT") as SlotStructureType, tile.fort.activatedAt ?? 0);
    }
    // Watchtower Engine's own observatory is exempt — no upkeep is the
    // wonder's whole point (see syncWatchtowerObservatory).
    if (tile.observatory?.ownerId === playerId && tile.observatory.status !== "inactive" && tile.naturalWonder?.type !== "WATCHTOWER_ENGINE") {
      addContributor(tileKey, "observatory", "OBSERVATORY" as SlotStructureType, tile.observatory.activatedAt ?? 0);
    }
    if (tile.siegeBattery?.ownerId === playerId) {
      addContributor(tileKey, "siegeBattery", (tile.siegeBattery.variant ?? "SIEGE_BATTERY") as SlotStructureType, tile.siegeBattery.activatedAt ?? 0);
    }
    if (tile.economicStructure?.ownerId === playerId && tile.economicStructure.inactiveReason !== "manual") {
      const mode = converterModeOf(tile.economicStructure);
      const isSourceConverter = isSlotSourceConverter(tile.economicStructure.type, mode);
      if (!isSourceConverter) {
        addContributor(tileKey, "economicStructure", tile.economicStructure.type as SlotStructureType, tile.economicStructure.activatedAt ?? 0);
      }
    }
    if (tile.town && tile.ownerId === playerId && tile.ownershipState === "SETTLED") {
      const baseFoodDemand = townFoodSlotDemandForTier(tile.town.populationTier);
      const ministryHallWaiver =
        typeof tile.x === "number" && typeof tile.y === "number" && townNearMinistryHall(tile.x, tile.y)
          ? ministryHallFoodSlotWaiver(tile.town.populationTier)
          : 0;
      contributors.push({
        key: `${tileKey}:town`,
        resource: "FOOD",
        count: Math.max(0, baseFoodDemand - ministryHallWaiver),
        activatedAt: settledAtByTileKey?.get(tileKey) ?? TOWN_FOOD_DEMAND_ACTIVATED_AT
      });
    }
  }
  applyObservatoryProgressiveCost(contributors);
  return noWaiversConfigured(waivers) ? contributors : applySlotWaivers(contributors, waivers, relayBeaconKeys);
};

/**
 * Each settled town's own FOOD slot demand ("x,y" -> slots) after every §23.2
 * waiver and the Ministry Hall reduction: the per-town contributor the demand
 * totals and dormancy above are built from, so the town screen's FOOD UPKEEP
 * card shows exactly what the town draws.
 */
export const townFoodSlotDemandByTileKey = (
  ownedTiles: Iterable<WaivableTile>,
  playerId: string,
  waivers: SlotWaivers = emptySlotWaivers()
): Map<string, number> => {
  const demand = new Map<string, number>();
  for (const contributor of buildDemandContributors(ownedTiles, playerId, waivers)) {
    if (contributor.resource === "FOOD" && contributor.key.endsWith(":town")) demand.set(contributor.key.slice(0, -":town".length), contributor.count);
  }
  return demand;
};

export const resourceSlotDemandForPlayer = (
  ownedTiles: Iterable<WaivableTile>,
  playerId: string,
  waivers: SlotWaivers = emptySlotWaivers(),
  settledAtByTileKey?: ReadonlyMap<string, number>
): ResourceSlotTotals => {
  const totals = emptyResourceSlotTotals();
  for (const contributor of buildDemandContributors(ownedTiles, playerId, waivers, settledAtByTileKey)) {
    totals[contributor.resource] += contributor.count;
  }
  return totals;
};

/**
 * The slot requirement already being contributed by whatever currently
 * occupies `tileField` on `target` (owned by `playerId`). Builds that
 * upgrade a structure in place (Fort/Siege tier ladders; the incubation engine
 * Advanced-tier pair) overwrite that tile field with a new
 * "under_construction" record for the *new* tier in the same command that
 * starts the build (see handleBuildStructureCommand), so the old tier's
 * demand would otherwise double-count against the new tier's full
 * requirement for the length of the build. Netting this out against the
 * new requirement means an upgrade only needs *additional* slot capacity
 * for the delta (e.g. FORT->TITANIUM_BASTION needs 1 more TITANIUM slot, not a
 * fresh 2), matching how the game already treats every other build-cost
 * dimension as "pay the new tier's absolute cost, no partial refund of the
 * old tier's sunk cost" — this only prevents slots from being charged
 * *twice* for the same in-place upgrade, not from being charged at all.
 * (The synthesizer Advanced-tier pairs never reach this — hasFreeResourceSlots
 * skips the gate entirely for SYNTHESIZER_STRUCTURE_TYPES.)
 */
// §5.4: dormancy on slot shortfall. When a resource's total demand exceeds
// its supply (lost a tile, over-captured), the newest built-or-captured
// structure loses power first (decided tie-break; the plan's own "Open
// questions" resolution log also settles the monument-hostage follow-on
// question: no release valve needed, a dormant monument is just a normal
// capture target — §9). A structure's `activatedAt` (set on build completion
// and refreshed on capture, see capture-structures.ts/runtime-structure-
// command-handlers.ts) is the recency signal; each contributor is identified
// as `${tileKey}:${field}` so a multi-resource structure (e.g. Bank needs
// FOOD+CRYSTAL) can be dormant for one of its resources independently of the
// other, and callers union across resources to ask "is this structure
// dormant at all."
//
// Towns compete in the same newest-first ordering as any other FOOD
// consumer, keyed off settledAtByTileKey (Runtime.tileSettledAtByKey, whose
// town stamps survive restarts). A freshly settled town is therefore the
// newest contributor and goes dormant first for the shortfall its own
// demand created, instead of some unrelated older structure (e.g. a Relay
// Beacon) that used to be sacrificed while towns sat pinned as oldest
// (fixed activatedAt 0). Omitting settledAtByTileKey (reconnect/cold path,
// which doesn't track per-tile settlement stamps) falls back to that old
// pinned-oldest activatedAt of 0 rather than guessing a timestamp.
export type DormancyContributorField = "fort" | "observatory" | "siegeBattery" | "economicStructure" | "town";
export type ResourceSlotDormancy = Record<SlotResource, ReadonlySet<string>>;

const TOWN_FOOD_DEMAND_ACTIVATED_AT = 0;

export type DormancyContributor = {
  key: string;
  resource: SlotResource;
  count: number;
  activatedAt: number;
};

export const emptyResourceSlotDormancy = (): ResourceSlotDormancy => ({
  FOOD: new Set(),
  TITANIUM: new Set(),
  CRYSTAL: new Set(),
  UMBRITE: new Set()
});

export const resourceSlotDormantContributorsForPlayer = (
  ownedTiles: Iterable<WaivableTile>,
  playerId: string,
  supply: ResourceSlotTotals,
  waivers: SlotWaivers = emptySlotWaivers(),
  settledAtByTileKey?: ReadonlyMap<string, number>
): ResourceSlotDormancy => {
  const contributors = buildDemandContributors(ownedTiles, playerId, waivers, settledAtByTileKey);

  const dormancy = emptyResourceSlotDormancy();
  for (const resource of Object.keys(dormancy) as SlotResource[]) {
    // A §23.2-waived contributor (count reduced to 0 for this resource) must
    // never be a dormancy *candidate* either — it doesn't actually consume a
    // slot of this resource anymore, so it can't go dormant for lacking one.
    const forResource = contributors.filter((c) => c.resource === resource && c.count > 0);
    const totalDemand = forResource.reduce((sum, c) => sum + c.count, 0);
    let shortfall = totalDemand - supply[resource];
    if (shortfall <= 0) continue;
    const newestFirst = [...forResource].sort((a, b) => b.activatedAt - a.activatedAt || a.key.localeCompare(b.key));
    const dormantKeys = dormancy[resource] as Set<string>;
    for (const contributor of newestFirst) {
      if (shortfall <= 0) break;
      dormantKeys.add(contributor.key);
      shortfall -= contributor.count;
    }
  }
  return dormancy;
};

// §14.2: per-structure dormancy detail for the client's "dormant/unpowered
// structure" indicator — which specific tiles+fields are dormant, and which
// of their required resource(s) are short. A single shared function so the
// live (Runtime) and cold/reconnect (snapshot-economy-helpers.ts) paths,
// which each maintain their own ResourceSlotDormancy computation, can never
// disagree on the detail shape (the same duplication risk already flagged
// elsewhere in this codebase for hasSupportedStructure/toDomainTile).
// Excludes ":town" contributors — town FOOD dormancy already surfaces via
// town.isFed, a separate, existing indicator.
export type DormantStructureDetail = { key: string; resources: SlotResource[] };

export const dormantStructureDetailsFromDormancy = (dormancy: ResourceSlotDormancy): DormantStructureDetail[] => {
  const resourcesByKey = new Map<string, SlotResource[]>();
  for (const resource of Object.keys(dormancy) as SlotResource[]) {
    for (const key of dormancy[resource]) {
      if (key.endsWith(":town")) continue;
      const existing = resourcesByKey.get(key);
      if (existing) existing.push(resource);
      else resourcesByKey.set(key, [resource]);
    }
  }
  return [...resourcesByKey.entries()].map(([key, resources]) => ({ key, resources }));
};

export const currentTileFieldSlotRequirements = (
  target: Pick<DomainTileState, "fort" | "siegeBattery" | "economicStructure">,
  tileField: "fort" | "observatory" | "siegeBattery" | "economicStructure",
  playerId: string
): StructureSlotRequirement[] => {
  if (tileField === "fort" && target.fort?.ownerId === playerId) {
    return structureSlotRequirements((target.fort.variant ?? "FORT") as SlotStructureType);
  }
  if (tileField === "siegeBattery" && target.siegeBattery?.ownerId === playerId) {
    return structureSlotRequirements((target.siegeBattery.variant ?? "SIEGE_BATTERY") as SlotStructureType);
  }
  if (tileField === "economicStructure" && target.economicStructure?.ownerId === playerId) {
    return structureSlotRequirements(target.economicStructure.type as SlotStructureType);
  }
  return [];
};
