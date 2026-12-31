import type { DomainStrategicResourceKey, DomainTileState } from "@border-empires/game-domain";
import {
  DOCK_INCOME_PER_MIN,
  PASSIVE_INCOME_MULT,
  SETTLEMENT_BASE_GOLD_PER_MIN,
  TOWN_BASE_GOLD_PER_MIN,
  townPopulationMultiplier
} from "@border-empires/game-domain";
import { activeTownFocus, resolvedTownCoastal, resolvedTownTerrainProfileId, type ChosenStructureTier, type TownFocus, type SlotResource, type WaypointWireStep } from "@border-empires/shared";

type StrategicResourceKey = DomainStrategicResourceKey;
type TownPopulationTier = NonNullable<NonNullable<DomainTileState["town"]>["populationTier"]>;

type EconomyTileLike = {
  ownerId?: string | undefined;
  ownershipState?: DomainTileState["ownershipState"] | string | undefined;
  resource?: DomainTileState["resource"] | string | undefined;
  dockId?: string | undefined;
  town?: DomainTileState["town"] | undefined;
  townType?: string | undefined;
  townName?: string | undefined;
  townPopulationTier?: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS" | undefined;
  afc?: DomainTileState["afc"] | undefined;
};

export type PendingSettlementRecord = {
  ownerId: string;
  tileKey: string;
  startedAt: number;
  resolvesAt: number;
  goldCost: number;
  commandId: string;
};

/** Server-durable dev-queue entry -- see runtime-dev-queue.ts. Mirrors the
 *  shared DevQueueEntry shape but is tracked per-player here. Snapshotted
 *  (current-value, like strategicResources) into initialState.players[]
 *  and reseeded on boot -- see event-recovery-player-state.ts and
 *  createPlayerRuntimeSummaryFromRecovered -- so it survives a cold
 *  process restart. */
export type ServerDevQueueEntry = {
  tileKey: string;
  x: number;
  y: number;
  kind: "SETTLE" | "BUILD";
  /** Only present for kind === "BUILD" -- e.g. "FORT", "MANUFACTORY", "REMOVE_STRUCTURE". */
  structureType?: string;
  /** The Fortify / Siege picker's explicit tier for a fort/siege BUILD; absent = best tier the tech allows. */
  tier?: ChosenStructureTier;
  /** A queued refinery BUILD's chosen deposit field (BUILD_ECONOMIC_STRUCTURE fieldX/fieldY); absent = auto-pick. Optional so older saved entries stay valid. */
  fieldX?: number;
  fieldY?: number;
  queuedAt: number;
  /** § queued-buildings-mp-reimbursement: manpower reserved from the player at enqueue time for a BUILD entry (never set for SETTLE/REMOVE_STRUCTURE), refunded on cancel or before the entry drains -- see runtime-dev-queue-build-reservation.ts. */
  reservedManpower?: number;
  /** The part of reservedManpower taken from above the manpower cap; a refund may put that much back above it (runtime-manpower-ceiling.ts). */
  reservedOverflow?: number;
  /** The resource-slot requirement reserved alongside reservedManpower, netted into later enqueue checks so a player can't queue more slot-gated BUILDs than they have supply for. */
  reservedSlotRequirements?: { resource: SlotResource; count: number }[];
  /** SETTLE queued while the player couldn't cover its manpower: holds no reservation until a refill batch lands -- see runtime-dev-queue-settle-manpower-wait.ts. */
  awaitingManpower?: true;
  /**
   * Who dispatches this entry while the player is online. "client" (the
   * default, and how entries recovered from snapshots written before this
   * field existed are treated) is mirrored in the client's own
   * developmentQueue and dispatched by its processDevelopmentQueue tick, so
   * the server drains it only while the player is offline -- draining it
   * online would race the client into a duplicate dispatch, which is exactly
   * what tryDrainDevQueue's isPlayerOnline gate exists to prevent.
   *
   * "server" entries have no client-side counterpart by construction: the
   * client deliberately never sends them (see client-action-flow.ts's
   * processAutoBuildTargets) and, since server devQueue state only reaches
   * the client at INIT, an online client cannot even see them. Nothing else
   * can dispatch them, so the server drains them whatever the online state.
   */
  origin?: "client" | "server";
};

/** Server-durable waypoint/expand-queue entry -- see runtime-waypoint-queue.ts.
 *  See docs/waypoint-client-planning-plan.md: the client is the only planner
 *  now, the server is a replayer. `steps`/`cursor` carry the client-supplied
 *  route and the replay position along it; `planId`/`plannedAt` identify
 *  which client-side plan produced `steps` so a newer enqueue for the same
 *  target can replace it in place (see waypointQueueEnqueue) and so the
 *  client can tell, on reconnect, whether the server's remaining steps are a
 *  plan it recognizes. `stalled` marks an entry the offline drain could not
 *  advance past (a mid-route step whose origin/target is no longer valid) --
 *  left in place, cursor untouched, for the client to re-plan on reconnect.
 *  All four are optional so a legacy target-only enqueue (no steps) still
 *  behaves exactly as it did before this change (single-leg drain). */
export type ServerWaypointQueueEntry = {
  target: { x: number; y: number };
  trackBarbarian?: boolean;
  queuedAt: number;
  planId?: string;
  plannedAt?: number;
  steps?: WaypointWireStep[];
  /** Index into `steps` of the next unattempted step. Undefined/0 == start. */
  cursor?: number;
  stalled?: boolean;
  /** (Former) Expand To & Attack effort, on waypoints queued before its removal, for the final ATTACK leg -- see runtime-waypoint-drain.ts commitManpowerForStep. */
  commitManpower?: number;
  /** Manpower the player agreed the route may cost, for the client that plans it next (client-waypoint-price-pause.ts). */
  quotedManpower?: number;
};

/**
 * Server-durable "claim continuation" -- see runtime-claim-continuation-
 * command-handlers.ts. Registered when a player clicks a composite
 * settle(+build) action on a tile that is either mid-EXPAND or already
 * owned-but-unsettled. Means: once the tile is owned+FRONTIER by this player
 * (whether already true, or once an in-flight EXPAND lands it), auto-SETTLE
 * it, then auto-BUILD `structureType` (if set) once settled -- all driven
 * from the server-durable devQueue, so it survives the player disconnecting.
 * Bounded at DEV_QUEUE_SERVER_CAP entries (same cap as devQueue itself,
 * reused rather than introducing a second magic number -- see
 * docs/agents/state-and-persistence-discipline.md).
 */
export type ClaimContinuation = {
  structureType?: string;
  /** The Fortify / Siege picker's explicit tier for the build that follows. */
  tier?: ChosenStructureTier;
};

export type PlayerRuntimeSummary = {
  territoryTileKeys: Set<string>;
  /** At most nine world-generated sites; rebuilt from tiles on recovery. */
  relicTileKeys?: Set<string>;
  frontierTileKeys: Set<string>;
  hotFrontierTileKeys: Set<string>;
  strategicFrontierTileKeys: Set<string>;
  buildCandidateTileKeys: Set<string>;
  settledTileCount: number;
  townCount: number;
  ownedTownTierByTile: Map<string, TownPopulationTier>;
  ownedTownProfileByTile?: Map<string, NonNullable<DomainTileState["town"]>["terrainProfile"]>;
  // Same fixed cardinality as ownedTownTierByTile: one flag per owned town.
  ownedTownCoastalByTile?: Map<string, boolean>;
  // Active town focus per owned town; absent = Balanced (docs/town-focus-plan.md). Scales that town's manpower regen.
  ownedTownFocusByTile?: Map<string, TownFocus>;
  // Automated Fabrication Complex (Phase 6, docs/manifest-tree-mapping-plan.md):
  // deliberately tracked separately from ownedTownTierByTile -- an AFC tile is
  // NOT a town, so it must not participate in manpowerRegenWeightForSettlementIndex
  // or dock/network adjacency. Its flat cap/regen/gold contribution is added
  // as a separate special case in runtime-manpower.ts and player-update-economy.ts.
  /** Includes captured AFCs waiting to be garrisoned; separate from operational anchors. */
  controlledAfcCount: number;
  /** Bounded AI recovery scan cursor; derived planning cache, never snapshotted. */
  afcRecoverySiteCursor?: Iterator<string, undefined>;
  /** Bounded AI Orbital Drop Clearance scan (ai-afc-call-down.ts): cursor plus best site so far; derived planning cache, never snapshotted. */
  afcCallDownSiteScan?: { cursor: Iterator<string, undefined>; remaining: number; best?: { x: number; y: number; score: number } };
  ownedAfcTileKeys: Set<string>;
  goldIncomePerMinute: number;
  strategicProductionPerMinute: Record<StrategicResourceKey, number>;
  /** Structures under construction/removal only; pending settles are counted from pendingSettlementsByTile -- see activeDevelopmentProcessCountForSummary. */
  structureProcessCount: number;
  /** Settlements the overdue sweep had to resolve because their own timer never did (see resolveOverduePendingSettlements). Should stay 0. */
  overdueSettlementsResolved: number;
  pendingSettlementsByTile: Map<string, PendingSettlementRecord>;
  fishFoodPerMinute: number;
  lastActiveAtMs: number;
  devQueue: ServerDevQueueEntry[];
  waypointQueue: ServerWaypointQueueEntry[];
  claimContinuations: Map<string, ClaimContinuation>;
};

const emptyStrategicProduction = (): Record<StrategicResourceKey, number> => ({
  FOOD: 0,
  TITANIUM: 0,
  CRYSTAL: 0,
  UMBRITE: 0
});

// TITANIUM/CRYSTAL/UMBRITE are slot-based, not produced —
// only FARM/FISH still feed FOOD here.
// Resource slots: FOOD joined
// TITANIUM/CRYSTAL/UMBRITE as slot-based, not produced — there's only one food
// mechanic now (§5.4 dormancy on FOOD slot shortfall, replacing the old
// stockpile/coverage flow). FARM/FISH still grant FOOD *slot supply*
// (BASE_SLOTS_BY_TILE_RESOURCE, structure-slots.ts) — a separate mechanism,
// untouched by this.
const strategicProductionPerMinuteForResource = (_resource: DomainTileState["resource"] | string | undefined): number => 0;

const strategicResourceForTile = (resource: DomainTileState["resource"] | string | undefined): StrategicResourceKey | undefined => {
  switch (resource) {
    case "FARM":
    case "FISH":
      return "FOOD";
    default:
      return undefined;
  }
};

// Same base rates as the authoritative buildPlayerUpdateEconomySnapshot
// (post GOLD_RESCALE_DIVISOR), without support/feeding/network terms. This
// used to hard-code the pre-rescale 1/2/3/5/6.4 per tier, so AI planner
// views and /admin/players read ~288x the gold a player actually earns.
const townGoldPerMinute = (
  populationTier: NonNullable<NonNullable<DomainTileState["town"]>["populationTier"]> | undefined
): number => {
  if (populationTier === "SETTLEMENT" || populationTier === undefined) return SETTLEMENT_BASE_GOLD_PER_MIN * PASSIVE_INCOME_MULT;
  return TOWN_BASE_GOLD_PER_MIN * townPopulationMultiplier(populationTier) * PASSIVE_INCOME_MULT;
};

const townPopulationTierForTile = (tile: EconomyTileLike): NonNullable<NonNullable<DomainTileState["town"]>["populationTier"]> | undefined =>
  tile.town?.populationTier ?? tile.townPopulationTier;

const hasTownOnTile = (tile: EconomyTileLike): boolean => Boolean(tile.town || tile.townType);

const goldIncomePerMinuteForTile = (tile: EconomyTileLike): number => {
  if (tile.ownershipState !== "SETTLED") return 0;
  if (hasTownOnTile(tile)) return townGoldPerMinute(townPopulationTierForTile(tile));
  // Automated Fabrication Complex (Phase 6, docs/manifest-tree-mapping-plan.md):
  // this rough estimate feeds AI planner views / debug snapshots only (the
  // authoritative figure is buildPlayerUpdateEconomySnapshot); the AFC pays
  // the SETTLEMENT-tier baseline there too.
  if (tile.afc) return SETTLEMENT_BASE_GOLD_PER_MIN * PASSIVE_INCOME_MULT;
  if (tile.dockId) return DOCK_INCOME_PER_MIN * PASSIVE_INCOME_MULT;
  return 0;
};

const activeStructureProcessCount = (tile: DomainTileState, ownerId: string): number => {
  let count = 0;
  if (tile.fort?.ownerId === ownerId && (tile.fort.status === "under_construction" || tile.fort.status === "removing")) count += 1;
  if (
    tile.observatory?.ownerId === ownerId &&
    (tile.observatory.status === "under_construction" || tile.observatory.status === "removing")
  ) {
    count += 1;
  }
  if (
    tile.siegeBattery?.ownerId === ownerId &&
    (tile.siegeBattery.status === "under_construction" || tile.siegeBattery.status === "removing")
  ) {
    count += 1;
  }
  if (
    tile.economicStructure?.ownerId === ownerId &&
    (tile.economicStructure.status === "under_construction" || tile.economicStructure.status === "removing")
  ) {
    count += 1;
  }
  return count;
};

export const createEmptyPlayerRuntimeSummary = (): PlayerRuntimeSummary => ({
  territoryTileKeys: new Set<string>(),
  relicTileKeys: new Set<string>(),
  frontierTileKeys: new Set<string>(),
  hotFrontierTileKeys: new Set<string>(),
  strategicFrontierTileKeys: new Set<string>(),
  buildCandidateTileKeys: new Set<string>(),
  settledTileCount: 0,
  townCount: 0,
  ownedTownTierByTile: new Map<string, TownPopulationTier>(),
  ownedTownProfileByTile: new Map(),
  ownedTownCoastalByTile: new Map(),
  ownedTownFocusByTile: new Map(),
  controlledAfcCount: 0,
  ownedAfcTileKeys: new Set<string>(),
  goldIncomePerMinute: 0,
  strategicProductionPerMinute: emptyStrategicProduction(),
  structureProcessCount: 0,
  overdueSettlementsResolved: 0,
  pendingSettlementsByTile: new Map<string, PendingSettlementRecord>(),
  fishFoodPerMinute: 0,
  lastActiveAtMs: 0,
  devQueue: [],
  waypointQueue: [],
  claimContinuations: new Map<string, ClaimContinuation>()
});

/**
 * Boot-time constructor for a recovered player's summary. `waypointQueue`/
 * `devQueue` are current-value snapshot fields (see event-recovery-player-
 * state.ts) -- this is the read side that seeds them back into the live
 * PlayerRuntimeSummary so DEV_QUEUE_* / WAYPOINT_* commands survive a cold
 * process restart instead of resetting to `[]`. Accepts a structural type
 * (rather than importing RecoveredPlayerState) to avoid a circular import
 * with event-recovery-player-state.ts, which imports the queue entry types
 * from this module.
 */
export const createPlayerRuntimeSummaryFromRecovered = (
  recovered: { waypointQueue?: ServerWaypointQueueEntry[]; devQueue?: ServerDevQueueEntry[] } | undefined
): PlayerRuntimeSummary => ({
  ...createEmptyPlayerRuntimeSummary(),
  ...(recovered?.waypointQueue?.length
    ? { waypointQueue: recovered.waypointQueue.map((entry) => ({ ...entry, target: { ...entry.target } })) }
    : {}),
  ...(recovered?.devQueue?.length ? { devQueue: recovered.devQueue.map((entry) => ({ ...entry })) } : {})
});

/** Wire shape for one waypointQueue entry -- shared by every serialization
 *  point (exportState, exportVisibleStateForPlayer(Async), the live
 *  PLAYER_UPDATE stream) so a field added to ServerWaypointQueueEntry's wire
 *  projection only has to be added once. See docs/waypoint-client-planning-plan.md §2. */
export type WaypointQueueWireEntry = { x: number; y: number; trackBarbarian?: boolean; queuedAt: number; planId?: string; plannedAt?: number; steps?: WaypointWireStep[]; cursor?: number; stalled?: boolean; commitManpower?: number; quotedManpower?: number };

export const waypointQueueWireEntries = (queue: readonly ServerWaypointQueueEntry[]): WaypointQueueWireEntry[] =>
  queue.map((entry) => ({
    x: entry.target.x,
    y: entry.target.y,
    queuedAt: entry.queuedAt,
    ...(entry.trackBarbarian ? { trackBarbarian: true } : {}),
    ...(entry.planId ? { planId: entry.planId } : {}),
    ...(entry.plannedAt !== undefined ? { plannedAt: entry.plannedAt } : {}),
    ...(entry.steps ? { steps: entry.steps, cursor: entry.cursor ?? 0 } : {}),
    ...(entry.stalled ? { stalled: true } : {}),
    ...(entry.commitManpower != null ? { commitManpower: entry.commitManpower } : {}),
    ...(entry.quotedManpower !== undefined ? { quotedManpower: entry.quotedManpower } : {})
  }));

export const cloneStrategicProduction = (
  value: Record<StrategicResourceKey, number>
): Record<StrategicResourceKey, number> => ({
  FOOD: value.FOOD,
  TITANIUM: value.TITANIUM,
  CRYSTAL: value.CRYSTAL,
  UMBRITE: value.UMBRITE
});

export const estimateIncomePerMinuteFromTiles = (playerId: string, tiles: Iterable<EconomyTileLike>): number => {
  let income = 0;
  for (const tile of tiles) {
    if (tile.ownerId !== playerId) continue;
    income += goldIncomePerMinuteForTile(tile);
  }
  return Math.round(income * 1e6) / 1e6; // 2dp would round post-rescale income to 0
};

export const estimateStrategicProductionPerMinuteFromTiles = (
  playerId: string,
  tiles: Iterable<Pick<EconomyTileLike, "ownerId" | "ownershipState" | "resource">>
): Record<StrategicResourceKey, number> => {
  const production = emptyStrategicProduction();
  for (const tile of tiles) {
    if (tile.ownerId !== playerId || tile.ownershipState !== "SETTLED") continue;
    const resourceKey = strategicResourceForTile(tile.resource);
    if (!resourceKey) continue;
    production[resourceKey] += strategicProductionPerMinuteForResource(tile.resource);
  }
  return production;
};

export const applyTileToPlayerSummary = (
  summary: PlayerRuntimeSummary,
  tileKey: string,
  tile: DomainTileState
): void => {
  if (!tile.ownerId) return;
  summary.territoryTileKeys.add(tileKey);
  if (tile.naturalWonder) {
    const keys = summary.relicTileKeys ??= new Set<string>();
    if (!keys.has(tileKey) && keys.size >= 9) throw new RangeError("World relic limit exceeded");
    keys.add(tileKey);
  }
  if (tile.ownershipState === "FRONTIER") summary.frontierTileKeys.add(tileKey);
  if (tile.ownershipState === "SETTLED") {
    summary.settledTileCount += 1;
    const resourceKey = strategicResourceForTile(tile.resource);
    if (resourceKey) summary.strategicProductionPerMinute[resourceKey] += strategicProductionPerMinuteForResource(tile.resource);
    // Track fish food separately — fish tiles fill the food cap but don't extend it
    if (tile.resource === "FISH") {
      summary.fishFoodPerMinute += 72 / 1440;
    }
  }
  if (tile.ownershipState === "SETTLED" && hasTownOnTile(tile)) {
    summary.townCount += 1;
    const tier = townPopulationTierForTile(tile) ?? "SETTLEMENT";
    summary.ownedTownTierByTile.set(tileKey, tier);
    summary.ownedTownProfileByTile?.set(tileKey, resolvedTownTerrainProfileId(tile.town?.terrainProfile, tile.landBiome));
    summary.ownedTownCoastalByTile?.set(tileKey, resolvedTownCoastal(tile.town?.terrainProfile, tile.landBiome, tile.town?.coastal));
    const focus = activeTownFocus(tile.town);
    if (focus !== "BALANCED") summary.ownedTownFocusByTile?.set(tileKey, focus);
  }
  if (tile.afc?.ownerId === tile.ownerId) summary.controlledAfcCount++;
  if (tile.ownershipState === "SETTLED" && tile.afc?.ownerId === tile.ownerId && tile.afc.status === "active") {
    summary.ownedAfcTileKeys.add(tileKey);
  }
  summary.goldIncomePerMinute += goldIncomePerMinuteForTile(tile);
  summary.structureProcessCount += activeStructureProcessCount(tile, tile.ownerId);
};

export const removeTileFromPlayerSummary = (
  summary: PlayerRuntimeSummary,
  tileKey: string,
  tile: DomainTileState
): void => {
  if (!tile.ownerId) return;
  summary.territoryTileKeys.delete(tileKey);
  summary.relicTileKeys?.delete(tileKey);
  summary.frontierTileKeys.delete(tileKey);
  if (tile.ownershipState === "SETTLED") {
    summary.settledTileCount = Math.max(0, summary.settledTileCount - 1);
    const resourceKey = strategicResourceForTile(tile.resource);
    if (resourceKey) {
      summary.strategicProductionPerMinute[resourceKey] = Math.max(
        0,
        summary.strategicProductionPerMinute[resourceKey] - strategicProductionPerMinuteForResource(tile.resource)
      );
    }
    if (tile.resource === "FISH") {
      summary.fishFoodPerMinute = Math.max(0, summary.fishFoodPerMinute - 72 / 1440);
    }
  }
  if (tile.ownershipState === "SETTLED" && hasTownOnTile(tile)) {
    summary.townCount = Math.max(0, summary.townCount - 1);
    summary.ownedTownTierByTile.delete(tileKey);
    summary.ownedTownProfileByTile?.delete(tileKey);
    summary.ownedTownCoastalByTile?.delete(tileKey);
    summary.ownedTownFocusByTile?.delete(tileKey);
  }
  if (tile.afc?.ownerId === tile.ownerId) summary.controlledAfcCount = Math.max(0, summary.controlledAfcCount - 1);
  summary.ownedAfcTileKeys.delete(tileKey);
  summary.goldIncomePerMinute = Math.max(0, summary.goldIncomePerMinute - goldIncomePerMinuteForTile(tile));
  summary.structureProcessCount = Math.max(0, summary.structureProcessCount - activeStructureProcessCount(tile, tile.ownerId));
};

export const addPendingSettlementToSummary = (
  summary: PlayerRuntimeSummary,
  settlement: PendingSettlementRecord
): void => {
  summary.pendingSettlementsByTile.set(settlement.tileKey, settlement);
};

export const removePendingSettlementFromSummary = (
  summary: PlayerRuntimeSummary,
  tileKey: string
): void => {
  summary.pendingSettlementsByTile.delete(tileKey);
};

// Settles are read off the map rather than a separate +1/-1 counter, so the
// slot count can never disagree with the settlements that actually exist.
export const activeDevelopmentProcessCountForSummary = (summary: PlayerRuntimeSummary): number =>
  summary.structureProcessCount + summary.pendingSettlementsByTile.size;

// Pure equality check extracted out of runtime.ts (which is over the
// 500-line file budget and may not grow further — see AGENTS.md's
// file-and-type-discipline rule) so the two call sites there can call this
// directly instead of a `this`-bound wrapper method.
export const pendingSettlementMatches = (
  record: PendingSettlementRecord | undefined,
  expected: PendingSettlementRecord
): boolean =>
  Boolean(
    record &&
      record.ownerId === expected.ownerId &&
      record.tileKey === expected.tileKey &&
      record.startedAt === expected.startedAt &&
      record.resolvesAt === expected.resolvesAt &&
      record.goldCost === expected.goldCost
  );
