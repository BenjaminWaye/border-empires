// Which of a town's support plots can take a given building now. One rule for both places that ask:
// the town screen's Place press (client-hud-v2-town-build-target.ts), which picks the plot, and the town
// tile's own build rows (client-town-tile-support-gate.ts), which must not offer a building no plot can take
// (playtest Run 7: rows stayed live and then failed with "No open build plot next to this town").
//
// Kept out of both so the tile-action logic and the HUD don't import each other. Everything that depends on
// the town or the player (tech, coin, manpower, slots, one-per-town caps, refinery fields) is the town row's own
// gate; a plot adds only where it is and what it holds, so this never builds a plot's whole tile menu.
import {
  landmarkConstructionBlocker,
  structureShowsOnTile,
  supportRingCandidates,
  supportRingRadiusForTier,
  type BuildableStructureType,
  type ResourceType
} from "@border-empires/shared";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export type TownPlotState = Pick<ClientState, "tiles" | "me" | "developmentQueue">;

/** Whether `tile` is one of this town's plots: the support-ring assignment the sim and the Build plots card use. */
export const plotBelongsToTown = (state: { tiles: ReadonlyMap<string, Tile>; me: string }, town: Tile, tile: Tile): boolean => {
  const assigned = assignedTownForSupportTile(state.tiles, tile, state.me);
  return Boolean(assigned && assigned.x === town.x && assigned.y === town.y);
};

/**
 * The tile is still an empty, unqueued, garrisoned plot of yours that belongs to this town: an "open" plot on the
 * Build plots card (townBuildPlots, client-hud-v2-town-plots.ts), which the town tile's rows read too. Any
 * optimistic change still awaiting the server (a build, cancel or removal) keeps a plot of yours from being open
 * on both; AFC and relic footprints are left out of both.
 */
export const townPlotOpen = (state: TownPlotState, town: Tile, tile: Tile): boolean => {
  if (tile.ownerId !== state.me || tile.ownershipState !== "SETTLED" || tile.terrain !== "LAND" || tile.optimisticPending ||
      tile.town || tile.afc || tile.observatory || tile.siegeBattery || tile.economicStructure) return false;
  if (state.developmentQueue.some((entry) => entry.tileKey === `${tile.x},${tile.y}`)) return false;
  if (landmarkConstructionBlocker(state.tiles, tile.x, tile.y)) return false;
  return plotBelongsToTown(state, town, tile);
};

/** The town's support-ring tiles in ring order, before any check. */
export const townRingTiles = (state: { tiles: ReadonlyMap<string, Tile> }, town: Tile): Tile[] =>
  supportRingCandidates(state.tiles, town.x, town.y, supportRingRadiusForTier(town.town?.populationTier)).map(({ tile }) => tile);

/** Why an open plot of this town can't take `type` (a resource tile), or undefined when it can. */
export type PlotRefusal = "resource_tile";

export const plotRefusalFor = (plot: Tile, type: BuildableStructureType): PlotRefusal | undefined => {
  // Placement metadata as the sim reads it: a plot is SETTLED ground in a town's support ring.
  const shows = structureShowsOnTile(type, { ownershipState: "SETTLED", resource: plot.resource as ResourceType | undefined, dockId: plot.dockId, supportedTownCount: 1 });
  return shows ? undefined : "resource_tile";
};

/** Whether `tile`, one of the town's support-ring tiles, is an open plot that can take `type` now. */
export const townPlotTakesType = (state: TownPlotState, town: Tile, tile: Tile, type: BuildableStructureType): boolean =>
  townPlotOpen(state, town, tile) && plotRefusalFor(tile, type) === undefined;

/** The open plots of the town whose ring is `ring`. */
export const openTownPlots = (state: TownPlotState, town: Tile, ring: readonly Tile[] = townRingTiles(state, town)): Tile[] =>
  ring.filter((tile) => townPlotOpen(state, town, tile));
