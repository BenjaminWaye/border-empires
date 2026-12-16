import { supportRingCandidates, supportRingRadiusForTier } from "@border-empires/shared";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import { tileMenuGatedActions } from "../client-tile-menu-view/client-tile-menu-view.js";
import type { Tile, TileActionDef } from "../client-types.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";

/**
 * The buildings `tile` offers now: the tile menu's Buildings tab (client-tile-menu-view.ts) without the rest of
 * the menu. The full view also builds overview text (which scans every known tile), progress cards and a tile
 * detail request, so building it for each plot of a ring made the phone plot pick lag before it opened.
 * Falls back to the full view where the action flow does not expose the parts.
 */
export const tileBuildings = (deps: Pick<HudV2Deps, "state" | "actionFlow">, tile: Tile): TileActionDef[] => {
  const { actionFlow: flow, state } = deps;
  if (!flow.menuActionsForSingleTile || !flow.splitTileActionsIntoTabs) return flow.tileMenuViewForTile(tile).buildings;
  // As the view (queuedBuildProgressForTile): when the tile's first queued order is a build, it offers nothing more until that runs.
  const key = `${tile.x},${tile.y}`;
  if (state.developmentQueue.find((entry) => entry.tileKey === key)?.kind === "BUILD") return [];
  return flow.splitTileActionsIntoTabs(tileMenuGatedActions(tile, { menuActionsForSingleTile: flow.menuActionsForSingleTile, state })).buildings;
};

/** Every open plot in the town's support ring that can take `action` now, in the ring's row order (no ranking). */
export const townPlotCandidates = (deps: Pick<HudV2Deps, "state" | "actionFlow">, town: Tile, action: TileActionDef["id"]): Tile[] => {
  const { state } = deps;
  const radius = supportRingRadiusForTier(town.town?.populationTier);
  return supportRingCandidates(state.tiles, town.x, town.y, radius).map(({ tile }) => tile).filter((tile) => {
    if (tile.ownerId !== state.me || tile.ownershipState !== "SETTLED" || tile.optimisticPending ||
        tile.town || tile.afc || tile.observatory || tile.siegeBattery || tile.economicStructure) return false;
    if (state.developmentQueue.some((entry) => entry.tileKey === `${tile.x},${tile.y}`)) return false;
    const assigned = assignedTownForSupportTile(state.tiles, tile, state.me);
    if (!assigned || assigned.x !== town.x || assigned.y !== town.y) return false;
    return tileBuildings(deps, tile).some((candidate) => candidate.id === action && !candidate.disabled);
  });
};

/** Resolve auto-placement before queueing, so each order reserves its own real support plot. */
export const townBuildTarget = (deps: Pick<HudV2Deps, "state" | "actionFlow">, town: Tile, action: TileActionDef["id"]): Tile | undefined =>
  townPlotCandidates(deps, town, action)[0];
