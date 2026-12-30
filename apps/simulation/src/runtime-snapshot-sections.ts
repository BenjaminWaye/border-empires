import { cloneAwayLand } from "./welcome-back/away-land.js";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainPlayer, DomainTileState, FairSpawnSite } from "@border-empires/game-domain";
import { buildSimulationSnapshotCommandEvents, type SimulationSnapshotSections } from "./snapshot-store/snapshot-store.js";
import type { LockRecord } from "./runtime-types.js";
import type { PendingSettlementRecord, PlayerRuntimeSummary } from "./player-runtime-summary.js";
import { visionRadiusBonusForPlayer } from "./tech-domain-bridge/tech-domain-bridge.js";
import type { DockRouteDefinition } from "./dock-network/dock-network.js";
import { shouldYieldAt } from "./event-loop-yield.js";
import { overlaySubstructuresFrom } from "./tile-overlay-fields/tile-overlay-fields.js";
import { townSettledAtForSnapshot } from "./recovered-town-state/recovered-town-state.js";
import { encodeReachBorder } from "./reach-border-snapshot/reach-border-snapshot.js";
import type { ExploredTilesSnapshotEntry } from "./explored-tiles/explored-tiles-store.js";
import type { RememberedTilesSnapshotEntry } from "./remembered-tiles/remembered-tiles-store.js";
import type { PlanetaryDefensePlannerSnapshot } from "./ai/system-job-barbarian-planner.js";

export type SnapshotTile = SimulationSnapshotSections["initialState"]["tiles"][number];

export type SnapshotExportInput = {
  afcGlobalLosses?: () => number;
  tiles: ReadonlyMap<string, DomainTileState>;
  locksByCommandId: ReadonlyMap<string, LockRecord>;
  players: ReadonlyMap<string, DomainPlayer>;
  resourceSupplyState?: () => Pick<SimulationSnapshotSections["initialState"], "resourceSupplyAgreements" | "resourceSupplyJournalSequence">;
  pendingSettlementsByTile: ReadonlyMap<string, PendingSettlementRecord>;
  playerYieldCollectionEpochByPlayer: ReadonlyMap<string, number>;
  // Runtime.tileSettledAtByKey; only town stamps are saved (recovered-town-state.ts).
  tileSettledAtByKey?: ReadonlyMap<string, number>;
  docks: readonly DockRouteDefinition[];
  // Runtime.reachBorder, read when the body is assembled (after the async
  // tile copy's yields) so it matches players/locks rather than the border as
  // it stood when the export started.
  reachBorder: () => ReadonlyMap<string, string>;
  // Per-player explored-tile memory (explored-tiles-store.ts); optional so tests can omit it.
  exploredTiles?: () => ExploredTilesSnapshotEntry[];
  // Per-player last-seen tile contents under fog (remembered-tiles-store.ts); optional so tests can omit it.
  rememberedTiles?: () => RememberedTilesSnapshotEntry[];
  // The persisted worldgen starting-site roster (spawn-placement-index.ts); undefined for seasons that never had one.
  fairSpawnSites?: () => readonly FairSpawnSite[] | undefined;
  // Planetary Defense camp rest and raid counts (system-job-barbarian-planner.ts); undefined before the planner ran.
  planetaryDefensePlanner?: () => PlanetaryDefensePlannerSnapshot | undefined;
  recordedEventsByCommandId: ReadonlyMap<string, SimulationEvent[]>;
  incomePerMinuteForPlayer: (playerId: string) => number;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  // Phase 3c: pre-serialized tile cache, updated on every replaceTileState call.
  // When provided, the async export skips per-tile mapTile() work (see
  // buildRuntimeSnapshotSectionsAsync for why the copy is still yield-chunked).
  prebuiltTiles?: ReadonlyMap<string, SnapshotTile>;
};

const plannerSection = (planner: PlanetaryDefensePlannerSnapshot | undefined): { planetaryDefensePlanner?: PlanetaryDefensePlannerSnapshot } =>
  planner?.camps.length ? { planetaryDefensePlanner: planner } : {};

const fairSpawnSitesSection = (sites: readonly FairSpawnSite[] | undefined): { fairSpawnSites?: FairSpawnSite[] } =>
  sites?.length ? { fairSpawnSites: sites.map((site) => ({ x: site.x, y: site.y })) } : {};

export const mapTile = (tile: DomainTileState): SnapshotTile => ({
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
  // Overlays come from the one shared key list: AFCs were once missing here,
  // so they were never saved and every restart re-placed them elsewhere.
  ...overlaySubstructuresFrom(tile)
});

function buildSnapshotBody(input: SnapshotExportInput, tiles: SnapshotTile[]): SimulationSnapshotSections {
  // Income lookup can settle expired trades. Do it before sampling their
  // journal sequence and the balances it covers, with no intervening yield.
  const players = [...input.players.values()].map(player => ({
    player, incomePerMinute: input.incomePerMinuteForPlayer(player.id)
  }));
  return {
    initialState: {
      afcGlobalLosses: input.afcGlobalLosses?.() ?? 0,
      tiles,
      ...input.resourceSupplyState?.(),
      activeLocks: [...input.locksByCommandId.values()]
        .map((lock) => ({
          commandId: lock.commandId,
          playerId: lock.playerId,
          actionType: lock.actionType,
          originX: lock.originX,
          originY: lock.originY,
          targetX: lock.targetX,
          targetY: lock.targetY,
          originKey: lock.originKey,
          targetKey: lock.targetKey,
          resolvesAt: lock.resolvesAt,
          ...(lock.combatResolution ? { combatResolutionJson: JSON.stringify(lock.combatResolution) } : {})
        }))
        .sort((a, b) => a.commandId.localeCompare(b.commandId)),
      players: players.map(({ player, incomePerMinute }) => {
          const summary = input.summaryForPlayer(player.id);
          const townSettledAt = townSettledAtForSnapshot(summary.ownedTownTierByTile.keys(), input.tileSettledAtByKey);
          return {
          id: player.id,
          ...(player.name ? { name: player.name } : {}),
          isAi: player.isAi,
          points: player.points,
          manpower: player.manpower,
          ...(typeof player.manpowerUpdatedAt === "number" ? { manpowerUpdatedAt: player.manpowerUpdatedAt } : {}),
          ...(typeof player.manpowerBanked === "number" && player.manpowerBanked > 0 ? { manpowerBanked: player.manpowerBanked } : {}),
          ...(typeof player.manpowerCapSnapshot === "number" ? { manpowerCapSnapshot: player.manpowerCapSnapshot } : {}),
          ...(player.landingReserveGranted ? { landingReserveGranted: true } : {}),
          techIds: [...player.techIds].sort(),
          domainIds: [...(player.domainIds ?? [])].sort(),
          ...(player.afcUpgradeRuleset ? { afcUpgradeRuleset: player.afcUpgradeRuleset } : {}),
          ...(player.afcCoreTownKeys ? { afcCoreTownKeys: [...player.afcCoreTownKeys] } : {}),
          ...(player.afcScarcityFoodSlots ? { afcScarcityFoodSlots: player.afcScarcityFoodSlots } : {}),
          ...(player.afcRecovery ? { afcRecovery: structuredClone(player.afcRecovery) } : {}),
          ...(player.afcCampaign ? { afcCampaign: structuredClone(player.afcCampaign) } : {}),
          ...(player.chosenTrickleResource ? { chosenTrickleResource: player.chosenTrickleResource } : {}),
          ...(typeof player.lifetimeGarrisons === "number" && player.lifetimeGarrisons > 0 ? { lifetimeGarrisons: player.lifetimeGarrisons } : {}),
          ...(player.achievements ? { achievements: structuredClone(player.achievements) } : {}),
          ...(typeof player.redeploys === "number" && player.redeploys > 0 ? { redeploys: player.redeploys } : {}),
          ...(player.knockOut ? { knockOut: { ...player.knockOut } } : {}),
          ...(player.islandNames?.length ? { islandNames: player.islandNames.map((claim) => ({ ...claim })) } : {}),
          ...(player.houseCharges ? { houseCharges: structuredClone(player.houseCharges) } : {}),
          ...(player.regiments?.length ? { regiments: structuredClone(player.regiments) } : {}),
          ...(player.scoutChargeSpends?.length ? { scoutChargeSpends: [...player.scoutChargeSpends] } : {}),
          ...(player.scoutLastReport ? { scoutLastReport: player.scoutLastReport } : {}),
          ...(player.chartedHouseIds?.length ? { chartedHouseIds: [...player.chartedHouseIds] } : {}),
          ...(player.seenByHouseIds?.length ? { seenByHouseIds: [...player.seenByHouseIds] } : {}),
          ...(player.manifestsGifted ? { manifestsGifted: player.manifestsGifted } : {}),
          ...(player.scoutFlightSpends?.length ? { scoutFlightSpends: [...player.scoutFlightSpends] } : {}),
          ...(typeof player.lastActiveAt === "number" ? { lastActiveAt: player.lastActiveAt } : {}),
          ...(player.awayLand ? { awayLand: cloneAwayLand(player.awayLand) } : {}),
          autoSettle: { ...player.autoSettle },
          ...(player.waystationResourceSlotBonus ? { waystationResourceSlotBonus: { ...player.waystationResourceSlotBonus } } : {}),
          ...(typeof player.waystationManpowerOverflow === "number" && player.waystationManpowerOverflow > 0 ? { waystationManpowerOverflow: player.waystationManpowerOverflow } : {}),
          ...(player.revealedEmpireId ? { revealedEmpireId: player.revealedEmpireId } : {}),
          ...(typeof player.wonderLastFreeRushBuyAt === "number" ? { wonderLastFreeRushBuyAt: player.wonderLastFreeRushBuyAt } : {}),
          ...(typeof player.galacticWonderManpowerRegenBonusPerMinute === "number"
            ? { galacticWonderManpowerRegenBonusPerMinute: player.galacticWonderManpowerRegenBonusPerMinute }
            : {}),
          ...(typeof player.galacticWonderVisionRadiusBonus === "number"
            ? { galacticWonderVisionRadiusBonus: player.galacticWonderVisionRadiusBonus }
            : {}),
          ...(player.eventLog?.length ? { eventLog: player.eventLog } : {}),
          strategicResources: { ...(player.strategicResources ?? {}) },
          allies: [...player.allies].sort(),
          truces: [...(player.truces ?? [])].sort(),
          ...(player.truceEndsAt?.size ? { truceEndsAt: Object.fromEntries(player.truceEndsAt) } : {}),
          ...(player.lieges?.size ? { lieges: [...player.lieges].sort() } : {}),
          vision: player.mods?.vision ?? 1,
          visionRadiusBonus: visionRadiusBonusForPlayer(player),
          incomeMultiplier: player.mods?.income ?? 1,
          incomePerMinute,
          ownedTownTileKeys: [...summary.ownedTownTierByTile.keys()],
          ...(townSettledAt.length ? { townSettledAt } : {}),
          // Restart-durable: DEV_QUEUE_*/WAYPOINT_* commands only ever mutate
          // in-memory PlayerRuntimeSummary (see command-coverage-sets.ts) --
          // snapshotting the current queue contents here, current-value style
          // like strategicResources above, is what makes them survive a cold
          // process restart instead of silently emptying on boot. A queued
          // BUILD entry's reservedManpower/reservedSlotRequirements ride
          // along automatically since this spreads the whole entry.
          ...(summary.waypointQueue.length
            ? { waypointQueue: summary.waypointQueue.map((entry) => ({ ...entry, target: { ...entry.target } })) }
            : {}),
          ...(summary.devQueue.length ? { devQueue: summary.devQueue.map((entry) => ({ ...entry })) } : {})
          };
        })
        .sort((a, b) => a.id.localeCompare(b.id)),
      pendingSettlements: [...input.pendingSettlementsByTile.values()]
        .map((s) => ({ ...s }))
        .sort((a, b) => a.tileKey.localeCompare(b.tileKey)),
      playerYieldCollectionEpochByPlayer: [...input.playerYieldCollectionEpochByPlayer.entries()]
        .map(([playerId, collectedAt]) => ({ playerId, collectedAt }))
        .sort((a, b) => a.playerId.localeCompare(b.playerId)),
      reachBorder: encodeReachBorder(input.reachBorder()),
      ...(input.exploredTiles ? { exploredTiles: input.exploredTiles() } : {}),
      ...(input.rememberedTiles ? { rememberedTiles: input.rememberedTiles() } : {}),
      ...fairSpawnSitesSection(input.fairSpawnSites?.()),
      ...plannerSection(input.planetaryDefensePlanner?.()),
      ...(input.docks.length
        ? {
            docks: input.docks.map((dock) => ({
              dockId: dock.dockId,
              tileKey: dock.tileKey,
              pairedDockId: dock.pairedDockId,
              ...(dock.connectedDockIds?.length ? { connectedDockIds: [...dock.connectedDockIds] } : {}),
              ...(dock.routeWaypointsByLinkedDockId ? { routeWaypointsByLinkedDockId: dock.routeWaypointsByLinkedDockId } : {})
            }))
          }
        : {})
    },
    commandEvents: buildSimulationSnapshotCommandEvents(input.recordedEventsByCommandId)
  };
}

export function buildRuntimeSnapshotSections(input: SnapshotExportInput): SimulationSnapshotSections {
  const tiles = [...input.tiles.values()].map(mapTile);
  tiles.sort((a, b) => a.x - b.x || a.y - b.y);
  return buildSnapshotBody(input, tiles);
}

export async function buildRuntimeSnapshotSectionsAsync(
  input: SnapshotExportInput,
  yieldToEventLoop: () => Promise<void>
): Promise<SimulationSnapshotSections> {
  // Phase 3c: if a pre-serialized tile cache is wired in, skip the per-tile
  // mapTile() work (already done). The array copy still has to visit every
  // tile though, and on a full-size world (202,500 tiles) that copy alone
  // measured a 209ms synchronous block in the nightly load harness (2026-08-24,
  // gate limit 150ms) — worse than the "~50ms sort" this comment used to
  // promise, and invisible to event_loop_blocked's mainThreadTasks because
  // nothing here was tracked. Chunk the copy with the same yield cadence the
  // non-prebuilt path below uses so a full-world checkpoint can't block the
  // loop in one shot; the sort itself (on cheap pre-built objects) stays
  // synchronous, matching the original ~50ms budget.
  if (input.prebuiltTiles) {
    const tiles: SnapshotTile[] = [];
    let prebuiltIndex = 0;
    for (const tile of input.prebuiltTiles.values()) {
      if (shouldYieldAt(prebuiltIndex, 20_000)) await yieldToEventLoop();
      tiles.push(tile);
      prebuiltIndex += 1;
    }
    tiles.sort((a, b) => a.x - b.x || a.y - b.y);
    return buildSnapshotBody(input, tiles);
  }
  const tiles: SnapshotTile[] = [];
  let i = 0;
  for (const tile of input.tiles.values()) {
    if (shouldYieldAt(i, 2_000)) await yieldToEventLoop();
    tiles.push(mapTile(tile));
    i += 1;
  }
  await yieldToEventLoop();
  tiles.sort((a, b) => a.x - b.x || a.y - b.y);
  return buildSnapshotBody(input, tiles);
}
