import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";

import { ExploredTilesStore } from "../explored-tiles/explored-tiles-store.js";
import type { RecoveredSimulationState } from "../event-recovery/event-recovery.js";
import type { SpawnPlacementIndex } from "../spawn-placement/spawn-placement-index.js";
import type { PlanetaryDefenseCamps } from "../planetary-defense-camps/camp-runtime.js";
import type { LostTile } from "../lost-tile-memory/lost-tile-memory.js";
import { FiredSiegeEngines } from "../sovereign-siege-engine-strike/fired-siege-engines.js";
import { RememberedTilesStore } from "../remembered-tiles/remembered-tiles-store.js";
import type { RememberedTileWire } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { isAiControlledActor } from "../runtime-player-factory.js";

/**
 * Small, fixed-shape pieces of runtime state that ride in snapshots beside
 * the tiles: per-player explored-tile memory, the season's worldgen
 * starting-site roster, and the Planetary Defense planner's camp rest and raid
 * counts. Kept out of runtime.ts, which is over the file-line cap.
 */
export type { ExploredTilesStore };

/**
 * Stamped live on each subscribe reply: explored tiles, who took the land they lost (lost-tile-memory.ts), and
 * whether the House holds no land, with why (runtime-player-state-update.ts landlessCause). Without `landless` a
 * House knocked out while offline signed in to "Map sync stalled": only PLAYER_UPDATE carried it (playtest run 6).
 */
export type FogMemory = {
  exploredTiles: ReturnType<ExploredTilesStore["encodedFor"]>;
  lostTiles: LostTile[];
  /** What stood on explored tiles now out of sight, as last seen (remembered-tiles-store.ts). */
  rememberedTiles: RememberedTileWire[];
  landless: boolean;
  /** Empty unless landless; always sent so it overwrites a cause the subscribe cache merged earlier. */
  landlessCause: { fellToPlayerId?: string; fellAt?: number; withdrawn?: true };
};
/** Built per reply in runtime-subscribe-stamp.ts; re-exported for runtime.ts, which is over the file-line cap. */
export { fogMemoryForPlayer } from "./runtime-subscribe-stamp.js";
export { rememberTileInSight } from "../remembered-tiles/remember-tile-in-sight.js";

/** Per-player fog memory, saved in snapshots: which tiles were explored (explored-tiles-store.ts) and what stood on them (remembered-tiles-store.ts). */
export type RuntimeFogMemoryStores = { exploredTiles: ExploredTilesStore; rememberedTiles: RememberedTilesStore; firedSiegeEngines: FiredSiegeEngines };

export const createRuntimeFogMemoryStores = (): RuntimeFogMemoryStores => ({
  exploredTiles: new ExploredTilesStore(WORLD_WIDTH, WORLD_HEIGHT),
  rememberedTiles: new RememberedTilesStore(),
  firedSiegeEngines: new FiredSiegeEngines()
});

/**
 * The VisibilityCoverageCache edge hook: records what a human viewer last saw on a tile leaving their vision,
 * then hands the edge on (Planetary Defense camp awake counts). AI and barbarians have no client to show fog to.
 */
export const rememberingCoverageEdge = (deps: {
  rememberedTiles: Pick<RememberedTilesStore, "onCoverageEdge">;
  tiles: () => ReadonlyMap<string, DomainTileState>;
  players: () => ReadonlyMap<string, { isAi?: boolean | undefined }>;
  next: (viewerId: string, tileKey: string, entered: boolean) => void;
}) => (viewerId: string, tileKey: string, entered: boolean): void => {
  const viewer = deps.players().get(viewerId);
  if (viewer && !isAiControlledActor(viewerId, viewer.isAi)) deps.rememberedTiles.onCoverageEdge(viewerId, tileKey, entered, deps.tiles().get(tileKey));
  deps.next(viewerId, tileKey, entered);
};

export type RuntimeSnapshotSidecars = Omit<RuntimeFogMemoryStores, "firedSiegeEngines"> & {
  spawnPlacementIndex: SpawnPlacementIndex;
  planetaryDefenseCamps: Pick<PlanetaryDefenseCamps, "restorePlannerState" | "exportPlannerState">;
};

export const restoreRuntimeSnapshotSidecars = (
  sidecars: RuntimeSnapshotSidecars,
  initialState: Pick<RecoveredSimulationState, "exploredTiles" | "rememberedTiles" | "fairSpawnSites" | "planetaryDefensePlanner"> | undefined
): void => {
  sidecars.exploredTiles.restore(initialState?.exploredTiles);
  sidecars.rememberedTiles.restore(initialState?.rememberedTiles);
  sidecars.spawnPlacementIndex.restoreFairSpawnSites(initialState?.fairSpawnSites);
  sidecars.planetaryDefenseCamps.restorePlannerState(initialState?.planetaryDefensePlanner);
};

export const runtimeSnapshotSidecarExports = (sidecars: RuntimeSnapshotSidecars, hasPlayer: (playerId: string) => boolean) => ({
  exploredTiles: () => {
    sidecars.exploredTiles.retainOnly(hasPlayer);
    return sidecars.exploredTiles.exportSnapshot();
  },
  rememberedTiles: () => {
    sidecars.rememberedTiles.retainOnly(hasPlayer);
    return sidecars.rememberedTiles.exportSnapshot();
  },
  fairSpawnSites: () => sidecars.spawnPlacementIndex.persistedFairSpawnSites(),
  planetaryDefensePlanner: () => sidecars.planetaryDefenseCamps.exportPlannerState()
});
