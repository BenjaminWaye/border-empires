import { cloneAwayLand } from "./welcome-back/away-land.js";
import { usesPlayerCommandSequence, type CommandEnvelope, type SimulationEvent } from "@border-empires/sim-protocol";
import { stripRetiredFrontierMaterials } from "./resource-networks/retired-frontier-materials.js";
import { WORLD_HEIGHT, WORLD_WIDTH, aiNameFromStored, clearForestAroundLandmarkTiles, clearForestOnTownAndDockTiles, isChosenTrickleResource, landBiomeAt, normalizeAutoSettlePrefs, resetForestClearings } from "@border-empires/shared";
import { backfillProspectClues } from "./prospect-clue-backfill/prospect-clue-backfill.js";
import { alignLandmarkSuperTiles } from "./landmark-super-tile/landmark-super-tile.js";
import { MANPOWER_BASE_CAP, POPULATION_MAX, type DomainTileState } from "@border-empires/game-domain";
import { recomputeMods } from "./tech-domain-bridge/tech-domain-bridge.js";
import { migrateRetiredTechIds } from "./retired-tech-ids/retired-tech-ids.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import type { DockRouteDefinition } from "./dock-network/dock-network.js";
import { attachDockSeaRoutes, type SeaRouteTerrainReader } from "./dock-network/dock-sea-routes.js";
import type { RecoveredCommandHistory } from "./command-recovery/command-recovery.js";
import type { RecoveredSimulationState } from "./event-recovery/event-recovery.js";
import { isReplayTrackedCommandId } from "./command-event-lifecycle.js";
import { CombatLockIndex } from "./combat-lock-index/combat-lock-index.js";
import { lockSourceFromCommandId } from "./runtime-types.js";
import type { LockedCombatResolution, LockRecord, RuntimePlayer } from "./runtime-types.js";
import { parseBattleWarGear } from "./runtime-weapons-factory-mults.js";
import { flagRegimentKeys, regimentsOffFlags } from "./regiments/regiments-recovery.js";

const isSyntheticSettlementTown = (
  town: DomainTileState["town"] | undefined,
  x: number,
  y: number
): boolean =>
  Boolean(
    town &&
    town.populationTier === "SETTLEMENT" &&
    town.name === `Settlement ${x},${y}`
  );

export const SYNTHETIC_SETTLEMENT_POPULATION = 800;

export const hydrateSyntheticSettlementTown = (
  town: DomainTileState["town"] | undefined,
  x: number,
  y: number
): DomainTileState["town"] | undefined => {
  if (!town || !isSyntheticSettlementTown(town, x, y)) return town;
  return {
    ...town,
    population: typeof town.population === "number" ? town.population : SYNTHETIC_SETTLEMENT_POPULATION,
    maxPopulation: typeof town.maxPopulation === "number" ? town.maxPopulation : POPULATION_MAX
  };
};

export const createPlayersFromRecoveredState = (
  initialState?: RecoveredSimulationState,
  fallbackPlayers?: ReadonlyMap<string, RuntimePlayer>
): Map<string, RuntimePlayer> | undefined => {
  if (!initialState?.players || initialState.players.length === 0) return undefined;
  const onFlags = flagRegimentKeys(initialState.tiles);
  return new Map(
    initialState.players.map((player) => {
      const regiments = regimentsOffFlags(player.id, player.regiments, onFlags);
      const techIds = migrateRetiredTechIds(player.techIds ?? []);
      const domainIds = new Set(player.domainIds ?? []);
      return [
        player.id,
        {
          id: player.id,
          isAi: player.isAi ?? fallbackPlayers?.get(player.id)?.isAi ?? false,
          name: aiNameFromStored(player.id, player.name) ?? player.id, // an AI saved as "Tove" (pre-House names) restores as its House name
          points: player.points ?? 0,
          manpower: player.manpower ?? MANPOWER_BASE_CAP,
          ...(typeof player.manpowerUpdatedAt === "number" ? { manpowerUpdatedAt: player.manpowerUpdatedAt } : {}),
          ...(typeof player.manpowerBanked === "number" && player.manpowerBanked > 0 ? { manpowerBanked: player.manpowerBanked } : {}),
          ...(typeof player.manpowerCapSnapshot === "number" ? { manpowerCapSnapshot: player.manpowerCapSnapshot } : {}),
          ...(player.landingReserveGranted ? { landingReserveGranted: true } : {}),
          techIds,
          domainIds,
          ...(player.afcRecovery ? { afcRecovery: structuredClone(player.afcRecovery) } : {}),
          ...(player.afcCampaign ? { afcCampaign: structuredClone(player.afcCampaign) } : {}),
          ...(player.afcScarcityFoodSlots ? { afcScarcityFoodSlots: player.afcScarcityFoodSlots } : {}),
          ...(player.afcCoreTownKeys ? { afcCoreTownKeys: player.afcCoreTownKeys.slice(0, 3) } : {}),
          ...(player.afcUpgradeRuleset ? { afcUpgradeRuleset: player.afcUpgradeRuleset } : {}),
          mods: recomputeMods({ techIds, domainIds }),
          techRootId: "rewrite-recovered",
          allies: new Set(player.allies ?? []),
          truces: new Set(player.truces ?? []),
          ...(player.truceEndsAt ? { truceEndsAt: new Map(Object.entries(player.truceEndsAt).filter(([id]) => player.truces?.includes(id))) } : {}),
          ...(player.lieges?.length ? { lieges: new Set(player.lieges.filter((id) => player.allies?.includes(id))) } : {}),
          strategicResources: {
            FOOD: player.strategicResources?.FOOD ?? 0,
            TITANIUM: player.strategicResources?.TITANIUM ?? 0,
            CRYSTAL: player.strategicResources?.CRYSTAL ?? 0,
            UMBRITE: player.strategicResources?.UMBRITE ?? 0
          },
          ...(player.chosenTrickleResource && isChosenTrickleResource(player.chosenTrickleResource)
            ? { chosenTrickleResource: player.chosenTrickleResource }
            : {}),
          ...(typeof player.lifetimeGarrisons === "number" && player.lifetimeGarrisons > 0 ? { lifetimeGarrisons: player.lifetimeGarrisons } : {}),
          ...(player.achievements ? { achievements: structuredClone(player.achievements) } : {}),
          ...(typeof player.redeploys === "number" && player.redeploys > 0 ? { redeploys: player.redeploys } : {}),
          ...(player.knockOut ? { knockOut: { ...player.knockOut } } : {}),
          ...(player.islandNames?.length ? { islandNames: player.islandNames.map((claim) => ({ ...claim })) } : {}),
          ...(player.houseCharges ? { houseCharges: structuredClone(player.houseCharges) } : {}),
          ...(regiments.length ? { regiments: structuredClone(regiments) } : {}),
          ...(player.scoutChargeSpends?.length ? { scoutChargeSpends: [...player.scoutChargeSpends] } : {}),
          ...(player.scoutLastReport ? { scoutLastReport: player.scoutLastReport } : {}),
          ...(player.chartedHouseIds?.length ? { chartedHouseIds: [...player.chartedHouseIds] } : {}),
          ...(player.seenByHouseIds?.length ? { seenByHouseIds: [...player.seenByHouseIds] } : {}),
          ...(player.manifestsGifted ? { manifestsGifted: player.manifestsGifted } : {}),
          ...(player.scoutFlightSpends?.length ? { scoutFlightSpends: [...player.scoutFlightSpends] } : {}),
          ...(typeof player.lastActiveAt === "number" ? { lastActiveAt: player.lastActiveAt } : {}),
          ...(player.awayLand ? { awayLand: cloneAwayLand(player.awayLand) } : {}),
          // Legacy snapshots predate the field: normalize once here (missing => DEFAULT, all on).
          autoSettle: normalizeAutoSettlePrefs(player.autoSettle),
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
          strategicProductionPerMinute: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }
        }
      ] as const;
    })
  );
};

export const createTilesFromInitialState = (
  initialState: RecoveredSimulationState | undefined,
  seedTiles: Map<string, DomainTileState>,
  mergeSeedTilesWithInitialState: boolean
): Map<string, DomainTileState> => withAlignedSuperTiles(withAfcForestClearings(withProspectClues(withoutRetiredMaterials(createTilesFromInitialStateUncleared(initialState, seedTiles, mergeSeedTilesWithInitialState)))));

// An AFC/relic and its footprint are one super tile; worlds saved before that
// rule (or a footprint that drifted) are brought in line with the centre once
// per boot, before any index is built (see landmark-super-tile.ts).
const withAlignedSuperTiles = (tiles: Map<string, DomainTileState>): Map<string, DomainTileState> => {
  const aligned = alignLandmarkSuperTiles(tiles);
  if (aligned > 0) console.info(JSON.stringify({ event: "landmark_super_tile_align", tilesAligned: aligned }));
  return tiles;
};

const withoutRetiredMaterials = (tiles: Map<string, DomainTileState>): Map<string, DomainTileState> => {
  const stripped = stripRetiredFrontierMaterials(tiles);
  if (stripped > 0) console.info(JSON.stringify({ event: "retired_materials_stripped", tiles: stripped }));
  return tiles;
};

// Seasons generated before clues were carried through recovery have none at
// all; re-derive them once per boot (see prospect-clue-backfill.ts).
const withProspectClues = (tiles: Map<string, DomainTileState>): Map<string, DomainTileState> => {
  const assigned = backfillProspectClues(tiles, WORLD_WIDTH, WORLD_HEIGHT);
  if (assigned > 0) console.info(JSON.stringify({ event: "prospect_clue_backfill", tilesAssigned: assigned }));
  return tiles;
};

// AFC landing sites and relics clear forest from their 3x3 footprint, and towns/docks
// clear the forest on their own tile; neither is persisted itself --
// re-derived from the (permanent) tile.afc / tile.town / tile.dockId on every
// runtime build, starting from a clean slate so an in-process season
// rollover can't inherit the previous world's clearings.
const withAfcForestClearings = (tiles: Map<string, DomainTileState>): Map<string, DomainTileState> => {
  resetForestClearings();
  clearForestAroundLandmarkTiles(tiles.values());
  clearForestOnTownAndDockTiles(tiles.values());
  return tiles;
};

const createTilesFromInitialStateUncleared = (
  initialState: RecoveredSimulationState | undefined,
  seedTiles: Map<string, DomainTileState>,
  mergeSeedTilesWithInitialState: boolean
): Map<string, DomainTileState> => {
  if (!initialState) return new Map(seedTiles);
  const recoveredTileKeys = new Set<string>();
  for (const tile of initialState.tiles) {
    recoveredTileKeys.add(simulationTileKey(tile.x, tile.y));
  }
  const shouldBackfillMissingSeedTiles = !mergeSeedTilesWithInitialState && recoveredTileKeys.size < seedTiles.size;
  const mergedTiles = mergeSeedTilesWithInitialState || shouldBackfillMissingSeedTiles
    ? new Map(seedTiles)
    : new Map<string, DomainTileState>();

  for (const tile of initialState.tiles) {
    const tileKey = simulationTileKey(tile.x, tile.y);
    const seededTile = mergedTiles.get(tileKey);
    const hydratedTown = hydrateSyntheticSettlementTown(tile.town, tile.x, tile.y);
    mergedTiles.set(tileKey, {
      x: tile.x,
      y: tile.y,
      terrain: tile.terrain ?? seededTile?.terrain ?? "LAND",
      ...(tile.landBiome
        ? { landBiome: tile.landBiome }
        : seededTile?.landBiome
          ? { landBiome: seededTile.landBiome }
          : tile.terrain === "LAND"
            ? { landBiome: landBiomeAt(tile.x, tile.y) }
            : {}),
      ...(tile.resource ? { resource: tile.resource } : {}),
      ...((tile.prospectSignature ?? seededTile?.prospectSignature) ? { prospectSignature: tile.prospectSignature ?? seededTile?.prospectSignature } : {}),
      ...(tile.dockId ? { dockId: tile.dockId } : {}),
      ...(tile.naturalWonder ? { naturalWonder: tile.naturalWonder } : {}),
      ...(tile.waystation ? { waystation: tile.waystation } : {}),
      ...(tile.ownerId ? { ownerId: tile.ownerId } : {}),
      ...(tile.ownershipState ? { ownershipState: tile.ownershipState } : {}),
      ...(typeof tile.frontierDecayAt === "number" ? { frontierDecayAt: tile.frontierDecayAt } : {}),
      ...(tile.frontierDecayKind ? { frontierDecayKind: tile.frontierDecayKind } : {}),
      ...(typeof tile.captureHoldUntil === "number" ? { captureHoldUntil: tile.captureHoldUntil } : {}),
      ...(typeof tile.warScarLevel === "number" ? { warScarLevel: tile.warScarLevel } : {}),
      ...(typeof tile.warScarUntil === "number" ? { warScarUntil: tile.warScarUntil } : {}),
      ...(typeof tile.razedWreckUntil === "number" ? { razedWreckUntil: tile.razedWreckUntil } : {}),
      ...(typeof tile.razedWreck === "string" ? { razedWreck: tile.razedWreck } : {}),
      ...(typeof tile.campId === "string" && tile.campId && tile.ownerId?.startsWith("barbarian-") ? { campId: tile.campId } : {}),
      ...(hydratedTown ? { town: hydratedTown } : {}),
      ...(tile.fort ? { fort: tile.fort } : {}),
      ...(tile.observatory ? { observatory: tile.observatory } : {}),
      ...(tile.siegeBattery ? { siegeBattery: tile.siegeBattery } : {}),
      ...(tile.economicStructure ? { economicStructure: tile.economicStructure } : {}),
      // Phase 4 activation point: when tile.structure is present it is the
      // authoritative unified field written by the Phase-4 runtime. Replace
      // the four legacy spreads above with a projection from tile.structure
      // (using projectLegacyToUnified in reverse) and remove this comment.
      // In Phase 3 we accept the field (see RecoveredTileState) and ignore it
      // so a Phase-4 snapshot can be loaded by a Phase-3-era binary safely.
      ...(tile.sabotage ? { sabotage: tile.sabotage } : {}),
      ...(tile.muster ? { muster: tile.muster } : {}),
      ...(tile.afc ? { afc: tile.afc } : {})
    });
  }
  return mergedTiles;
};

export const createDocksFromInitialState = (
  initialState: RecoveredSimulationState | undefined,
  seedDocks: DockRouteDefinition[],
  // Present only when the caller can supply the season's authoritative,
  // frozen worldgen terrain (e.g. from worldgen_baselines) -- used to
  // backfill routeWaypointsByLinkedDockId on docks recovered from a season
  // that predates that field, or on any restart where it was otherwise
  // dropped. Recomputing here (not just preserving) is deliberately
  // idempotent: it self-heals every boot instead of depending on a one-time
  // migration having run.
  authoritativeTerrainReader?: SeaRouteTerrainReader
): DockRouteDefinition[] => {
  const docks = (initialState?.docks ?? seedDocks).map((dock) => ({
    dockId: dock.dockId,
    tileKey: dock.tileKey,
    pairedDockId: dock.pairedDockId,
    ...(dock.connectedDockIds?.length ? { connectedDockIds: [...dock.connectedDockIds] } : {}),
    ...(dock.routeWaypointsByLinkedDockId ? { routeWaypointsByLinkedDockId: dock.routeWaypointsByLinkedDockId } : {})
  }));
  if (!authoritativeTerrainReader) return docks;
  const dockById = new Map(docks.map((dock) => [dock.dockId, dock] as const));
  attachDockSeaRoutes(dockById, authoritativeTerrainReader);
  return docks;
};

const parseRecoveredCombatResolution = (combatResolutionJson?: string): LockedCombatResolution | undefined => {
  if (!combatResolutionJson) return undefined;
  try {
    const parsed = JSON.parse(combatResolutionJson) as Partial<LockedCombatResolution> | undefined;
    if (!parsed || typeof parsed !== "object") return undefined;
    if (parsed.result) {
      // The battle squads' cosmetic war gear rides on the resolution too;
      // dropping it here showed a lock that resolved after a restart in
      // plain kit, and wiped what every client remembered for both sides.
      const attackerGear = parseBattleWarGear(parsed.attackerGear);
      const defenderGear = parseBattleWarGear(parsed.defenderGear);
      return {
        result: parsed.result,
        defenderGoldLoss: typeof parsed.defenderGoldLoss === "number" ? parsed.defenderGoldLoss : 0,
        targetRecentlyPillaged: parsed.targetRecentlyPillaged === true,
        ...(parsed.defendedFrontier === true ? { defendedFrontier: true } : {}),
        // A battle between regiments fought at roll time: its losses are applied at resolution.
        ...(parsed.regimentBattle && typeof parsed.regimentBattle === "object" ? { regimentBattle: parsed.regimentBattle } : {}),
        ...(attackerGear ? { attackerGear } : {}),
        ...(defenderGear ? { defenderGear } : {})
      };
    }
    return parsed as LockedCombatResolution | undefined;
  } catch {
    return undefined;
  }
};

export const createLocksFromInitialState = (initialState?: RecoveredSimulationState): CombatLockIndex => {
  const locksByTile = new CombatLockIndex();
  if (!initialState) return locksByTile;

  for (const lock of initialState.activeLocks) {
    const combatResolution = parseRecoveredCombatResolution(lock.combatResolutionJson);
    // Newer snapshots carry `source` explicitly; older snapshots (written
    // before the field existed) are migrated by sniffing the commandId
    // prefix produced by `nextTerritoryAutomationCommandId`.
    const source = lock.source ?? lockSourceFromCommandId(lock.commandId);
    const hydratedLock: LockRecord = {
      commandId: lock.commandId,
      playerId: lock.playerId,
      actionType: lock.actionType,
      manpowerCost: 0,
      originX: lock.originX,
      originY: lock.originY,
      targetX: lock.targetX,
      targetY: lock.targetY,
      originKey: lock.originKey,
      targetKey: lock.targetKey,
      resolvesAt: lock.resolvesAt,
      source,
      ...(combatResolution ? { combatResolution } : {})
    };
    locksByTile.addLock(hydratedLock);
  }

  return locksByTile;
};

export const uniqueLocksByCommandId = (locks: Iterable<LockRecord>): LockRecord[] => {
  const deduped = new Map<string, LockRecord>();
  for (const lock of locks) {
    if (!deduped.has(lock.commandId)) deduped.set(lock.commandId, lock);
  }
  return [...deduped.values()];
};

export const hydrateCommandHistory = ({
  commandIdsByPlayerSeq,
  recordedEventsByCommandId,
  recoveredCommandHistory
}: {
  commandIdsByPlayerSeq: Map<string, string>;
  recordedEventsByCommandId: Map<string, SimulationEvent[]>;
  recoveredCommandHistory?: RecoveredCommandHistory;
}): void => {
  if (!recoveredCommandHistory) return;

  for (const command of recoveredCommandHistory.commands) {
    if (!usesPlayerCommandSequence(command.type)) continue;
    commandIdsByPlayerSeq.set(`${command.playerId}:${command.clientSeq}`, command.commandId);
  }
  for (const [commandId, events] of recoveredCommandHistory.eventsByCommandId.entries()) {
    // Mirror the live recordEvent gate: never load server-generated command
    // events into the in-memory replay cache (they would re-bloat the next
    // snapshot after a restart). The requeue-skip check reads
    // recoveredCommandHistory directly, not this cache, so this is safe.
    if (!isReplayTrackedCommandId(commandId)) continue;
    // Same as the live recordEvent gate: a replayed border diff would be
    // persisted again with a newer event id and re-applied over later diffs.
    recordedEventsByCommandId.set(commandId, events.filter((event) => event.eventType !== "REACH_BORDER_CHANGED"));
  }
};

export const requeueRecoveredCommands = ({
  recoveredCommandHistory,
  queueCommandForProcessing
}: {
  recoveredCommandHistory?: RecoveredCommandHistory;
  queueCommandForProcessing: (command: CommandEnvelope) => void;
}): void => {
  if (!recoveredCommandHistory) return;

  for (const command of recoveredCommandHistory.commands) {
    if (command.status !== "QUEUED") continue;
    if (recoveredCommandHistory.eventsByCommandId.has(command.commandId)) continue;
    queueCommandForProcessing({
      commandId: command.commandId,
      sessionId: command.sessionId,
      playerId: command.playerId,
      clientSeq: command.clientSeq,
      issuedAt: command.queuedAt,
      type: command.type,
      payloadJson: command.payloadJson
    });
  }
};
