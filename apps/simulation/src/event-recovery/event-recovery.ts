import { applyRecoveredKnockOut } from "../knock-out-record/knock-out-record.js";
import type { ResourceSupplyAgreement } from "@border-empires/shared";
import { applyRecoveredResourceTrade } from "./event-recovery-resource-trades.js";
import { applyRecoveredDiplomacy } from "./event-recovery-diplomacy.js";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { SimulationSeasonState } from "@border-empires/sim-protocol";
import { type DomainTileState, type FairSpawnSite } from "@border-empires/game-domain";

import { capturedTownAftermath } from "../runtime-capture-aftermath.js";
import { createSeedWorld, type SimulationSeedProfile, simulationTileKey } from "../seed-state/seed-state.js";
import { recoverTownState, parseOptionalJson } from "./event-recovery-town-helpers.js";
import { recoverOverlaySubstructures } from "./event-recovery-overlays.js";
import { recoverCampId, recoverRazedWreck, recoverWarScars } from "./event-recovery-tile-fields.js";
import type { PlanetaryDefensePlannerSnapshot } from "../ai/system-job-barbarian-planner.js";
import { overlaySubstructuresFrom, type TileOverlays } from "../tile-overlay-fields/tile-overlay-fields.js";
import { applyProgressionUpdateToRecoveredPlayer } from "./event-recovery-progression-helpers.js";
import { cloneRecoveredPlayerState, type RecoveredPlayerState } from "./event-recovery-player-state.js";
import type { DockRouteDefinition } from "../dock-network/dock-network.js";
import type { PendingSettlementRecord } from "../player-runtime-summary.js";
import { applyReachBorderChanges, decodeReachBorder, encodeReachBorder, type ReachBorderSnapshot } from "../reach-border-snapshot/reach-border-snapshot.js";
import type { ExploredTilesSnapshotEntry } from "../explored-tiles/explored-tiles-store.js";
import type { RememberedTilesSnapshotEntry } from "../remembered-tiles/remembered-tiles-store.js";

type RecoveredTileState = {
  x: number;
  y: number;
  terrain: DomainTileState["terrain"];
  landBiome?: DomainTileState["landBiome"];
  resource?: DomainTileState["resource"];
  prospectSignature?: DomainTileState["prospectSignature"];
  dockId?: DomainTileState["dockId"];
  ownerId?: DomainTileState["ownerId"];
  ownershipState?: DomainTileState["ownershipState"];
  frontierDecayAt?: DomainTileState["frontierDecayAt"];
  frontierDecayKind?: DomainTileState["frontierDecayKind"];
  captureHoldUntil?: DomainTileState["captureHoldUntil"];
  warScarLevel?: DomainTileState["warScarLevel"];
  warScarUntil?: DomainTileState["warScarUntil"];
  razedWreckUntil?: DomainTileState["razedWreckUntil"];
  razedWreck?: DomainTileState["razedWreck"];
  campId?: DomainTileState["campId"];
  town?: DomainTileState["town"];
  // Phase 3 (dormant): Phase 4 will start writing this unified field. Accepted
  // here so post-Phase-4 snapshots can be loaded by a Phase-3-era binary without
  // crashing. The hydration layer ignores it until Phase 4 activates the reader.
  structure?: unknown;
} & TileOverlays;

export type RecoveredLock = {
  commandId: string;
  playerId: string;
  actionType: "ATTACK" | "EXPAND";
  originX: number;
  originY: number;
  targetX: number;
  targetY: number;
  originKey: string;
  targetKey: string;
  resolvesAt: number;
  /**
   * Lock origin. Optional for back-compat with snapshots written before this
   * field existed; `createLocksFromInitialState` falls back to a commandId
   * prefix check for old snapshots.
   */
  source?: "player" | "automation";
  combatResolutionJson?: string;
};

export type RecoveredSimulationState = {
  tiles: RecoveredTileState[];
  docks?: DockRouteDefinition[];
  activeLocks: RecoveredLock[];
  afcGlobalLosses?: number;
  season?: SimulationSeasonState;
  players?: RecoveredPlayerState[];
  resourceSupplyAgreements?: readonly ResourceSupplyAgreement[];
  resourceSupplyJournalSequence?: number;
  pendingSettlements?: PendingSettlementRecord[];
  playerYieldCollectionEpochByPlayer?: Array<{ playerId: string; collectedAt: number }>;
  /** Persisted reach border (reach-border-snapshot.ts). Absent on snapshots written before it was saved. */
  reachBorder?: ReachBorderSnapshot;
  /** Per-player explored-tile memory (explored-tiles-store.ts); carried through recovery unchanged. Absent on older snapshots. */
  exploredTiles?: ExploredTilesSnapshotEntry[];
  /** Per-player last-seen tile contents under fog (remembered-tiles-store.ts); carried unchanged. Absent on older snapshots. */
  rememberedTiles?: RememberedTilesSnapshotEntry[];
  /** The season's worldgen roster of starting sites (spawn-placement-index.ts); carried unchanged. Absent on seasons generated before it was saved. */
  fairSpawnSites?: FairSpawnSite[];
  /** Planetary Defense camp rest and raid counts (system-job-barbarian-planner.ts); carried unchanged. */
  planetaryDefensePlanner?: PlanetaryDefensePlannerSnapshot;
};

type RecoveredSimulationAccumulator = {
  tiles: Map<string, RecoveredTileState>;
  docks: DockRouteDefinition[];
  activeLocks: Map<string, RecoveredLock>;
  afcGlobalLosses?: number;
  season?: SimulationSeasonState;
  players: NonNullable<RecoveredSimulationState["players"]>;
  resourceSupplyAgreements: ResourceSupplyAgreement[];
  resourceSupplyJournalSequence: number;
  pendingSettlements: NonNullable<RecoveredSimulationState["pendingSettlements"]>;
  playerYieldCollectionEpochByPlayer: Map<string, number>;
  /**
   * Undefined when the base state carries no border (a pre-persistence
   * snapshot): REACH_BORDER_CHANGED diffs can't be applied to an unknown
   * base, so they're dropped and the runtime falls back to rebuilding the
   * border from tile ownership + anchors.
   */
  reachBorder?: Map<string, string>;
  exploredTiles?: ExploredTilesSnapshotEntry[];
  rememberedTiles?: RememberedTilesSnapshotEntry[];
  fairSpawnSites?: FairSpawnSite[];
  planetaryDefensePlanner?: PlanetaryDefensePlannerSnapshot;
};

type TileDelta = Extract<SimulationEvent, { eventType: "TILE_DELTA_BATCH" }>["tileDeltas"][number];

const cloneRecoveredTile = (tile: RecoveredTileState): RecoveredTileState => ({
  x: tile.x,
  y: tile.y,
  terrain: tile.terrain,
  ...(tile.landBiome ? { landBiome: tile.landBiome } : {}),
  ...(tile.resource ? { resource: tile.resource } : {}),
  ...(tile.prospectSignature ? { prospectSignature: tile.prospectSignature } : {}),
  ...(tile.dockId ? { dockId: tile.dockId } : {}),
  ...(tile.ownerId ? { ownerId: tile.ownerId } : {}),
  ...(tile.ownershipState ? { ownershipState: tile.ownershipState } : {}),
  ...(typeof tile.frontierDecayAt === "number" ? { frontierDecayAt: tile.frontierDecayAt } : {}),
  ...(tile.frontierDecayKind ? { frontierDecayKind: tile.frontierDecayKind } : {}),
  ...(typeof tile.captureHoldUntil === "number" ? { captureHoldUntil: tile.captureHoldUntil } : {}),
  ...(typeof tile.warScarLevel === "number" ? { warScarLevel: tile.warScarLevel } : {}),
  ...(typeof tile.warScarUntil === "number" ? { warScarUntil: tile.warScarUntil } : {}),
  ...(typeof tile.razedWreckUntil === "number" ? { razedWreckUntil: tile.razedWreckUntil } : {}),
  ...(typeof tile.razedWreck === "string" ? { razedWreck: tile.razedWreck } : {}),
  ...(typeof tile.campId === "string" ? { campId: tile.campId } : {}),
  ...(tile.town ? { town: tile.town } : {}),
  // Overlays from the shared table: this list was once hand-written with no
  // muster line, so every restart dropped every active muster flag.
  ...overlaySubstructuresFrom(tile)
});

export const createRecoveredSimulationAccumulator = (
  baseState: RecoveredSimulationState
): RecoveredSimulationAccumulator => {
  const tiles = new Map<string, RecoveredTileState>();
  for (const tile of baseState.tiles) {
    tiles.set(simulationTileKey(tile.x, tile.y), cloneRecoveredTile(tile));
  }
  const activeLocks = new Map<string, RecoveredLock>();
  for (const lock of baseState.activeLocks) {
    activeLocks.set(lock.commandId, { ...lock });
  }
  return {
    tiles,
    docks: baseState.docks ? baseState.docks.map((dock) => ({ ...dock, ...(dock.connectedDockIds ? { connectedDockIds: [...dock.connectedDockIds] } : {}) })) : [],
    activeLocks,
    afcGlobalLosses: baseState.afcGlobalLosses ?? 0,
    ...(baseState.season ? { season: { ...baseState.season, ...(baseState.season.winner ? { winner: { ...baseState.season.winner } } : {}), victoryTrackers: baseState.season.victoryTrackers.map((tracker: SimulationSeasonState["victoryTrackers"][number]) => ({ ...tracker })) } } : {}),
    players: baseState.players ? baseState.players.map(cloneRecoveredPlayerState) : [],
    resourceSupplyAgreements: [...(baseState.resourceSupplyAgreements ?? [])],
    resourceSupplyJournalSequence: baseState.resourceSupplyJournalSequence ?? 0,
    pendingSettlements: baseState.pendingSettlements ? [...baseState.pendingSettlements] : [],
    playerYieldCollectionEpochByPlayer: new Map(
      (baseState.playerYieldCollectionEpochByPlayer ?? []).map((entry) => [entry.playerId, entry.collectedAt])
    ),
    ...(baseState.reachBorder ? { reachBorder: decodeReachBorder(baseState.reachBorder) } : {}),
    ...(baseState.exploredTiles ? { exploredTiles: baseState.exploredTiles } : {}),
    ...(baseState.rememberedTiles ? { rememberedTiles: baseState.rememberedTiles } : {}),
    ...(baseState.fairSpawnSites ? { fairSpawnSites: baseState.fairSpawnSites } : {}),
    ...(baseState.planetaryDefensePlanner ? { planetaryDefensePlanner: baseState.planetaryDefensePlanner } : {})
  };
};

const applyTileDeltaToRecoveredAccumulator = (
  accumulator: RecoveredSimulationAccumulator,
  tileDelta: TileDelta
): void => {
  const tileKey = simulationTileKey(tileDelta.x, tileDelta.y);
  const existing = accumulator.tiles.get(tileKey);
  const recoveredTown = recoverTownState(tileDelta, existing);
  accumulator.tiles.set(tileKey, {
    x: tileDelta.x,
    y: tileDelta.y,
    terrain: tileDelta.terrain ?? existing?.terrain ?? "LAND",
    ...(existing?.landBiome ? { landBiome: existing.landBiome } : {}),
    // "" (or null) is an explicit clear (depleted salvage field,
    // salvage-field-clear.ts); an undefined value means "unchanged", as JSON
    // persistence would drop it anyway.
    ...(tileDelta.resource !== undefined
      ? (tileDelta.resource ? { resource: tileDelta.resource as DomainTileState["resource"] } : {})
      : existing?.resource ? { resource: existing.resource } : {}),
    ...(tileDelta.prospectSignature ? { prospectSignature: tileDelta.prospectSignature } : existing?.prospectSignature ? { prospectSignature: existing.prospectSignature } : {}),
    ...(tileDelta.dockId ? { dockId: tileDelta.dockId } : existing?.dockId ? { dockId: existing.dockId } : {}),
    // For ownership + per-tile-structure fields, an empty-string delta value
    // means "explicit clear" (same rule as the overlays, see
    // recoverOverlaySubstructures below). Without the `in` check, a clearing
    // event (e.g. one emitted by UNCAPTURE_TILE, or by the since-removed
    // tile-shedding ticker in older event logs)
    // wouldn't replay correctly and the recovered state would preserve the
    // prior owner/structures.
    ...("ownerId" in tileDelta
      ? (tileDelta.ownerId ? { ownerId: tileDelta.ownerId } : {})
      : existing?.ownerId ? { ownerId: existing.ownerId } : {}),
    ...("ownershipState" in tileDelta
      ? (tileDelta.ownershipState
          ? { ownershipState: tileDelta.ownershipState as DomainTileState["ownershipState"] }
          : {})
      : existing?.ownershipState
        ? { ownershipState: existing.ownershipState }
        : {}),
    ...("frontierDecayAt" in tileDelta
      ? typeof tileDelta.frontierDecayAt === "number"
        ? { frontierDecayAt: tileDelta.frontierDecayAt }
        : {}
      : typeof existing?.frontierDecayAt === "number"
        ? { frontierDecayAt: existing.frontierDecayAt }
        : {}),
    ...("frontierDecayKind" in tileDelta
      ? tileDelta.frontierDecayKind
        ? { frontierDecayKind: tileDelta.frontierDecayKind }
        : {}
      : existing?.frontierDecayKind
        ? { frontierDecayKind: existing.frontierDecayKind }
        : {}),
    ...("captureHoldUntil" in tileDelta
      ? typeof tileDelta.captureHoldUntil === "number"
        ? { captureHoldUntil: tileDelta.captureHoldUntil }
        : {}
      : typeof existing?.captureHoldUntil === "number"
        ? { captureHoldUntil: existing.captureHoldUntil }
        : {}),
    ...recoverWarScars(tileDelta, existing),
    ...recoverRazedWreck(tileDelta, existing),
    ...recoverCampId(tileDelta, existing),
    ...(recoveredTown ? { town: recoveredTown } : {}),
    ...recoverOverlaySubstructures(tileDelta, existing)
  });
};

const spendRecoveredPlayerGold = (
  accumulator: RecoveredSimulationAccumulator,
  playerId: string,
  goldCost: number | undefined
): void => {
  if (typeof goldCost !== "number" || goldCost <= 0) return;
  const player = accumulator.players.find((entry) => entry.id === playerId);
  if (!player || typeof player.points !== "number") return;
  player.points -= goldCost;
};

// Mirrors countRedeploy (runtime-respawn-helpers.ts), which bumps the counter as the landing's batch is emitted.
const countRecoveredRedeploy = (accumulator: RecoveredSimulationAccumulator, playerId: string): void => {
  const player = accumulator.players.find((entry) => entry.id === playerId);
  if (player) player.redeploys = (player.redeploys ?? 0) + 1;
};

// Mirrors startSettlementProcess, which bumps the counter as it emits SETTLEMENT_STARTED.
const countRecoveredLifetimeGarrison = (accumulator: RecoveredSimulationAccumulator, playerId: string): void => {
  const player = accumulator.players.find((entry) => entry.id === playerId);
  if (player) player.lifetimeGarrisons = (player.lifetimeGarrisons ?? 0) + 1;
};

const removeRecoveredPendingSettlement = (
  accumulator: RecoveredSimulationAccumulator,
  tileKey: string
): void => {
  accumulator.pendingSettlements = accumulator.pendingSettlements.filter(
    (settlement) => settlement.tileKey !== tileKey
  );
};

const removeRecoveredPendingSettlementIfOwnerChanged = (
  accumulator: RecoveredSimulationAccumulator,
  tileKey: string,
  nextOwnerId: string | undefined
): void => {
  const pendingSettlement = accumulator.pendingSettlements.find(
    (settlement) => settlement.tileKey === tileKey
  );
  if (!pendingSettlement || pendingSettlement.ownerId === nextOwnerId) return;
  removeRecoveredPendingSettlement(accumulator, tileKey);
};

const shouldTileDeltaRemovePendingSettlement = (
  pendingSettlement: PendingSettlementRecord | undefined,
  tileDelta: TileDelta
): boolean => {
  if (!pendingSettlement) return false;
  if ("ownerId" in tileDelta && tileDelta.ownerId !== pendingSettlement.ownerId) return true;
  if ("ownershipState" in tileDelta && tileDelta.ownershipState !== "FRONTIER") return true;
  return false;
};

export const applySimulationEventsToRecoveredAccumulator = (
  accumulator: RecoveredSimulationAccumulator,
  events: SimulationEvent[]
): void => {
  for (const event of events) {
    if (event.eventType === "PLAYER_MESSAGE" &&
      (event.messageType === "RESOURCE_SUPPLY_CHANGED" || event.messageType === "RESOURCE_SUPPLY_COIN_REFUNDED")) {
      applyRecoveredResourceTrade(accumulator, event.messageType, event.payloadJson);
      continue;
    }
    if (event.eventType === "PLAYER_MESSAGE" && event.messageType === "SOCIAL_STATE_SYNCED") {
      applyRecoveredDiplomacy(accumulator.players, event.playerId, event.payloadJson);
      continue;
    }
    if (event.eventType === "PLAYER_MESSAGE" && event.messageType === "PLAYER_RESPAWNED") {
      applyRecoveredKnockOut(accumulator.players, event.playerId, event.payloadJson);
      continue;
    }
    if (event.eventType === "TILE_DELTA_BATCH") {
      spendRecoveredPlayerGold(accumulator, event.playerId, event.goldCost);
      for (const redeployedId of event.redeployPlayerIds ?? []) countRecoveredRedeploy(accumulator, redeployedId);
      for (const tileDelta of event.tileDeltas) {
        const tileKey = simulationTileKey(tileDelta.x, tileDelta.y);
        const pendingSettlement = accumulator.pendingSettlements.find(
          (settlement) => settlement.tileKey === tileKey
        );
        applyTileDeltaToRecoveredAccumulator(accumulator, tileDelta);
        if (shouldTileDeltaRemovePendingSettlement(pendingSettlement, tileDelta)) {
          removeRecoveredPendingSettlement(accumulator, tileKey);
        }
      }
      continue;
    }

    if (event.eventType === "REACH_BORDER_CHANGED") {
      if (accumulator.reachBorder) applyReachBorderChanges(accumulator.reachBorder, event.changes);
      continue;
    }

    if (event.eventType === "SETTLEMENT_STARTED") {
      spendRecoveredPlayerGold(accumulator, event.playerId, event.goldCost);
      countRecoveredLifetimeGarrison(accumulator, event.playerId);
      removeRecoveredPendingSettlement(accumulator, event.tileKey);
      accumulator.pendingSettlements.push({
        ownerId: event.playerId,
        tileKey: event.tileKey,
        startedAt: event.startedAt,
        resolvesAt: event.resolvesAt,
        goldCost: event.goldCost,
        commandId: event.commandId
      });
      continue;
    }

    if (event.eventType === "TECH_UPDATE" || event.eventType === "DOMAIN_UPDATE") {
      const player = accumulator.players.find((entry) => entry.id === event.playerId);
      if (player) {
        applyProgressionUpdateToRecoveredPlayer(player, event.payloadJson);
        accumulator.afcGlobalLosses = Math.max(accumulator.afcGlobalLosses ?? 0, player.afcRecovery?.globalLosses ?? 0);
      }
      const payload = parseOptionalJson<{ afcInstallationTileDeltas?: TileDelta[] }>(event.payloadJson);
      for (const delta of payload?.afcInstallationTileDeltas ?? []) applyTileDeltaToRecoveredAccumulator(accumulator, delta);
      continue;
    }

    if (event.eventType === "COMMAND_ACCEPTED") {
      accumulator.activeLocks.set(event.commandId, {
        commandId: event.commandId,
        playerId: event.playerId,
        actionType: event.actionType,
        originX: event.originX,
        originY: event.originY,
        targetX: event.targetX,
        targetY: event.targetY,
        originKey: simulationTileKey(event.originX, event.originY),
        targetKey: simulationTileKey(event.targetX, event.targetY),
        resolvesAt: event.resolvesAt,
        ...(event.combatResult ? { combatResolutionJson: JSON.stringify({ result: event.combatResult, defenderGoldLoss: 0 }) } : {})
      });
      continue;
    }

    if (event.eventType === "COMBAT_CANCELLED") {
      accumulator.activeLocks.delete(event.commandId);
      for (const cancelledCommandId of event.cancelledCommandIds ?? []) {
        accumulator.activeLocks.delete(cancelledCommandId);
      }
      continue;
    }

    if (event.eventType === "COMBAT_RESOLVED") {
      const defenderId = event.combatResult?.defenderOwnerId;
      if (defenderId && event.combatResult?.wardRechargesAt) {
        const defender = accumulator.players.find(player => player.id === defenderId);
        if (defender) ((defender.afcCampaign ??= {}).fortWardRecharges ??= {})[simulationTileKey(event.targetX, event.targetY)] = event.combatResult.wardRechargesAt;
      }
      if (accumulator.activeLocks.has(event.commandId)) {
        accumulator.activeLocks.delete(event.commandId);
      }
      if (event.attackerWon) {
        const targetKey = simulationTileKey(event.targetX, event.targetY);
        const previousTarget = accumulator.tiles.get(targetKey);
        const townAftermath = capturedTownAftermath(
          previousTarget?.town,
          previousTarget?.ownerId,
          event.playerId,
          Date.now()
        );
        accumulator.tiles.set(targetKey, {
          x: event.targetX,
          y: event.targetY,
          terrain: previousTarget?.terrain ?? "LAND",
          ...(previousTarget?.resource ? { resource: previousTarget.resource } : {}),
          ...(previousTarget?.dockId ? { dockId: previousTarget.dockId } : {}),
          ...(townAftermath.town ? { town: townAftermath.town } : {}),
          ownerId: event.playerId,
          ownershipState: event.playerId === "barbarian-1" ? "SETTLED" : "FRONTIER"
        });
        removeRecoveredPendingSettlementIfOwnerChanged(accumulator, targetKey, event.playerId);
      } else if (event.combatResult?.defenderOwnerId) {
        const originLost = event.combatResult.changes.some(
          (change: { x: number; y: number }) => change.x === event.originX && change.y === event.originY
        );
        if (originLost) {
          const originKey = simulationTileKey(event.originX, event.originY);
          const previousOrigin = accumulator.tiles.get(originKey);
          if (previousOrigin) {
            accumulator.tiles.set(originKey, {
              x: event.originX,
              y: event.originY,
              terrain: previousOrigin.terrain,
              ...(previousOrigin.resource ? { resource: previousOrigin.resource } : {}),
              ...(previousOrigin.dockId ? { dockId: previousOrigin.dockId } : {}),
              ...(previousOrigin.naturalWonder ? { naturalWonder: previousOrigin.naturalWonder } : {}),
              ...(previousOrigin.sabotage ? { sabotage: previousOrigin.sabotage } : {}),
              // Town survives the flip — mirrors the attacker-wins branch above and the runtime resolveLock path.
              ...(previousOrigin.town ? { town: previousOrigin.town } : {}),
              ownerId: event.combatResult.defenderOwnerId,
              ownershipState: "FRONTIER"
            });
            removeRecoveredPendingSettlementIfOwnerChanged(
              accumulator,
              originKey,
              event.combatResult.defenderOwnerId
            );
          }
        }
      }
    }
  }
};

export const finalizeRecoveredSimulationAccumulator = (
  accumulator: RecoveredSimulationAccumulator
): RecoveredSimulationState => ({
  tiles: [...accumulator.tiles.values()]
    .map((tile) => cloneRecoveredTile(tile))
    .sort((left, right) => (left.x - right.x) || (left.y - right.y)),
  ...(accumulator.docks.length ? { docks: accumulator.docks.map((dock) => ({ ...dock, ...(dock.connectedDockIds ? { connectedDockIds: [...dock.connectedDockIds] } : {}) })) } : {}),
  activeLocks: [...accumulator.activeLocks.values()].sort((left, right) => left.commandId.localeCompare(right.commandId)),
  ...("season" in accumulator && accumulator.season ? { season: accumulator.season } : {}),
  afcGlobalLosses: accumulator.afcGlobalLosses ?? 0,
  players: [...accumulator.players],
  resourceSupplyAgreements: [...accumulator.resourceSupplyAgreements],
  ...(accumulator.resourceSupplyJournalSequence ? { resourceSupplyJournalSequence: accumulator.resourceSupplyJournalSequence } : {}),
  pendingSettlements: [...accumulator.pendingSettlements],
  playerYieldCollectionEpochByPlayer: [...accumulator.playerYieldCollectionEpochByPlayer.entries()]
    .map(([playerId, collectedAt]) => ({ playerId, collectedAt }))
    .sort((left, right) => left.playerId.localeCompare(right.playerId)),
  ...(accumulator.reachBorder ? { reachBorder: encodeReachBorder(accumulator.reachBorder) } : {}),
  ...(accumulator.exploredTiles ? { exploredTiles: accumulator.exploredTiles } : {}),
  ...(accumulator.rememberedTiles ? { rememberedTiles: accumulator.rememberedTiles } : {}),
  ...(accumulator.fairSpawnSites ? { fairSpawnSites: accumulator.fairSpawnSites } : {}),
  ...(accumulator.planetaryDefensePlanner ? { planetaryDefensePlanner: accumulator.planetaryDefensePlanner } : {})
});

export const recoverSimulationStateFromEvents = (
  events: SimulationEvent[],
  seedProfile: SimulationSeedProfile = "default"
): RecoveredSimulationState => {
  const seedWorld = createSeedWorld(seedProfile);
  return applySimulationEventsToRecoveredState(
    {
      tiles: [...seedWorld.tiles.values()]
        .map((tile) => cloneRecoveredTile(tile))
        .sort((left, right) => (left.x - right.x) || (left.y - right.y)),
      docks: seedWorld.docks.map((dock) => ({ ...dock, ...(dock.connectedDockIds ? { connectedDockIds: [...dock.connectedDockIds] } : {}) })),
      activeLocks: [],
      players: [],
      resourceSupplyAgreements: [],
      pendingSettlements: [],
      playerYieldCollectionEpochByPlayer: [],
      // A fresh seed world has no border yet; every change since is in `events`.
      reachBorder: []
    },
    events
  );
};

export const applySimulationEventsToRecoveredState = (
  baseState: RecoveredSimulationState,
  events: SimulationEvent[]
): RecoveredSimulationState => {
  const accumulator = createRecoveredSimulationAccumulator(baseState);
  applySimulationEventsToRecoveredAccumulator(accumulator, events);
  return finalizeRecoveredSimulationAccumulator(accumulator);
};
