import { STARTING_CAPITAL_MANPOWER_CAP, STARTING_MODULE_TECH_ID, type DomainPlayer, type DomainTileState } from "@border-empires/game-domain";
import { DEFAULT_AUTO_SETTLE_PREFS, PLANETARY_DEFENSE_DISPLAY_NAME, seasonalAiNameForId, type WorldStyle } from "@border-empires/shared";

import { createSeasonSeedWorldAsync } from "../season-seed-world-async.js";
import type { RecoveredSimulationState } from "../event-recovery/event-recovery.js";
import { untrackedWorldgenPhase, type WorldgenPhaseTracker } from "./worldgen-phase-tracker.js";

export type SimulationRulesetId = "seasonal-default";
export type SimulationMapStyle = WorldStyle;

export type GeneratedSeasonWorld = {
  initialPlayers: Map<string, DomainPlayer>;
  initialState: RecoveredSimulationState;
  worldSeed: number;
  mapStyle: SimulationMapStyle;
};

export const parseSimulationMapStyle = (value: string | undefined): SimulationMapStyle =>
  value === "islands" || value === "continents" ? value : "continents";

export const seasonalPlayerNameForId = (id: string): string => {
  if (id === "barbarian-1") return PLANETARY_DEFENSE_DISPLAY_NAME;
  return seasonalAiNameForId(id) ?? id;
};

const createRuntimePlayer = (id: string): DomainPlayer => ({
  id,
  isAi: false,
  name: seasonalPlayerNameForId(id),
  points: id === "barbarian-1" ? 100 : 100,
  manpower: id === "barbarian-1" ? Number.MAX_SAFE_INTEGER : STARTING_CAPITAL_MANPOWER_CAP,
  techIds: new Set<string>(id === "barbarian-1" ? [] : [STARTING_MODULE_TECH_ID]),
  ...(id === "barbarian-1" ? {} : { manifestsGifted: 1 }),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-seasonal",
  allies: new Set<string>(),
  autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS },
  strategicResources: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 },
  strategicProductionPerMinute: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }
});

const toRecoveredTile = (tile: DomainTileState): RecoveredSimulationState["tiles"][number] => ({
  x: tile.x,
  y: tile.y,
  terrain: tile.terrain,
  ...(tile.landBiome ? { landBiome: tile.landBiome } : {}),
  ...(tile.resource ? { resource: tile.resource } : {}),
  ...(tile.prospectSignature ? { prospectSignature: tile.prospectSignature } : {}),
  ...(tile.dockId ? { dockId: tile.dockId } : {}),
  ...(tile.naturalWonder ? { naturalWonder: tile.naturalWonder } : {}),
  ...(tile.ownerId ? { ownerId: tile.ownerId } : {}),
  ...(tile.ownershipState ? { ownershipState: tile.ownershipState } : {}),
  ...(tile.town ? { town: tile.town } : {}),
  ...(tile.fort ? { fort: tile.fort } : {}),
  ...(tile.observatory ? { observatory: tile.observatory } : {}),
  ...(tile.siegeBattery ? { siegeBattery: tile.siegeBattery } : {}),
  ...(tile.economicStructure ? { economicStructure: tile.economicStructure } : {}),
  ...(tile.sabotage ? { sabotage: tile.sabotage } : {}),
  ...(tile.waystation ? { waystation: tile.waystation } : {})
});

const toRecoveredPlayer = (player: DomainPlayer): NonNullable<RecoveredSimulationState["players"]>[number] => ({
  id: player.id,
  ...(player.name ? { name: player.name } : {}),
  ...(typeof player.isAi === "boolean" ? { isAi: player.isAi } : {}),
  ...(typeof player.points === "number" ? { points: player.points } : {}),
  ...(typeof player.manpower === "number" ? { manpower: player.manpower } : {}),
  ...(player.techIds ? { techIds: [...player.techIds] } : {}),
  ...(player.domainIds ? { domainIds: [...player.domainIds] } : {}),
  ...(player.strategicResources ? { strategicResources: { ...player.strategicResources } } : {}),
  ...(player.allies ? { allies: [...player.allies] } : {}),
  ...(player.mods ? { vision: player.mods.vision, incomeMultiplier: player.mods.income } : {})
});

export const generateSeasonWorld = async (
  rulesetId: SimulationRulesetId,
  requestedWorldSeed: number,
  options: {
    aiPlayerCount?: number;
    mapStyle?: SimulationMapStyle;
    onYield?: () => Promise<void>;
    trackPhase?: WorldgenPhaseTracker;
  } = {}
): Promise<GeneratedSeasonWorld> => {
  if (rulesetId !== "seasonal-default") {
    throw new Error(`unsupported simulation ruleset: ${rulesetId}`);
  }
  const mapStyle = options.mapStyle ?? "continents";

  const generated = await createSeasonSeedWorldAsync(
    requestedWorldSeed,
    (id, isAi) => ({
      ...createRuntimePlayer(id),
      isAi
    }),
    {
      humanPlayerCount: 0,
      aiPlayerCount: Math.max(0, options.aiPlayerCount ?? 20),
      style: mapStyle,
      // The old 20-30 minSignificantIslands/maxSignificantIslands and 0.22
      // maxLargestIslandShare bounds were tuned to reject-sample CONTINENT seeds
      // until the coastline noise happened to look archipelago-like — a stand-in
      // for a real islands generator. Now that style="islands" actually invokes
      // buildIslands() (55 scattered blobs), that upper bound is permanently
      // unsatisfiable (true output is ~44-65 significant islands) and the
      // acceptance loop below would burn all 16 iterations regenerating the full
      // world every season bootstrap (~73s) for nothing.
      //
      // Keep only a generous floor, well below the natural range, as a safety
      // net against a truly degenerate seed (e.g. blobs coincidentally merging
      // into one dominant landmass) — not a real design bound, just a sanity
      // check that doesn't reintroduce the always-reject perf regression.
      ...(mapStyle === "islands" ? { minSignificantIslands: 10 } : {}),
      ...(options.onYield ? { onYield: options.onYield } : {}),
      ...(options.trackPhase ? { trackPhase: options.trackPhase } : {})
    }
  );

  const strippedTiles = (options.trackPhase ?? untrackedWorldgenPhase)("worldgen_recovered_tiles", () => [...generated.tiles.values()]
    .map((tile) => toRecoveredTile(tile))
    .sort((left, right) => (left.x - right.x) || (left.y - right.y)));

  const initialPlayers = new Map<string, DomainPlayer>(
    [...generated.players.entries()].filter(([playerId]) => playerId === "barbarian-1" || playerId.startsWith("ai-"))
  );

  return {
    initialPlayers,
    initialState: {
      tiles: strippedTiles,
      docks: generated.docks.map((dock) => ({
        dockId: dock.dockId,
        tileKey: dock.tileKey,
        pairedDockId: dock.pairedDockId,
        ...(dock.connectedDockIds?.length ? { connectedDockIds: [...dock.connectedDockIds] } : {}),
        ...(dock.routeWaypointsByLinkedDockId ? { routeWaypointsByLinkedDockId: dock.routeWaypointsByLinkedDockId } : {})
      })),
      activeLocks: [],
      players: [...initialPlayers.values()].map((player) => toRecoveredPlayer(player)),
      pendingSettlements: [],
      playerYieldCollectionEpochByPlayer: [],
      fairSpawnSites: generated.fairSpawnSites.map((site) => ({ x: site.x, y: site.y }))
    },
    worldSeed: generated.worldSeed ?? requestedWorldSeed,
    mapStyle
  };
};
