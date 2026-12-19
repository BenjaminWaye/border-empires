// Which of a town's support plots can take a given building now. One rule for both places that ask:
// the town screen's Place press (client-hud-v2-town-build-target.ts), which picks the plot, and the town
// tile's own build rows (client-town-tile-support-gate.ts), which must not offer a building no plot can take
// (playtest Run 7: rows stayed live and then failed with "No open build plot next to this town").
//
// Kept out of both so the tile-action logic and the HUD don't import each other. `plotActions` is how the
// caller reads a plot's own build rows (the tile menu's rows for that plot).
import { supportRingCandidates, supportRingRadiusForTier } from "@border-empires/shared";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";

export type TownPlotState = Pick<ClientState, "tiles" | "me" | "developmentQueue">;

/** The plot's own build rows, as its tile menu would list them. */
export type PlotActions = (plot: Tile) => readonly TileActionDef[];

/** The cheap half of townPlotTakesAction: the tile is still an empty, unqueued plot of yours in this town's ring. */
export const townPlotOpen = (state: TownPlotState, town: Tile, tile: Tile): boolean => {
  if (tile.ownerId !== state.me || tile.ownershipState !== "SETTLED" || tile.optimisticPending ||
      tile.town || tile.afc || tile.observatory || tile.siegeBattery || tile.economicStructure) return false;
  if (state.developmentQueue.some((entry) => entry.tileKey === `${tile.x},${tile.y}`)) return false;
  const assigned = assignedTownForSupportTile(state.tiles, tile, state.me);
  return Boolean(assigned && assigned.x === town.x && assigned.y === town.y);
};

/** The town's support-ring tiles in ring order, before any check. */
export const townRingTiles = (state: Pick<ClientState, "tiles">, town: Tile): Tile[] =>
  supportRingCandidates(state.tiles, town.x, town.y, supportRingRadiusForTier(town.town?.populationTier)).map(({ tile }) => tile);

/** Whether `tile`, one of the town's support-ring tiles, is an open plot whose own rows offer `action` now. */
export const townPlotTakesAction = (state: TownPlotState, town: Tile, tile: Tile, action: TileActionDef["id"], plotActions: PlotActions): boolean =>
  townPlotOpen(state, town, tile) && plotActions(tile).some((candidate) => candidate.id === action && !candidate.disabled);
