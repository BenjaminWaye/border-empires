import { bestPlotFor } from "../client-building-site/client-building-site.js";
import { townPlotOpen, townPlotTakesType, townRingTiles } from "../client-town-plot-targets/client-town-plot-targets.js";
import { structureTypeForTileAction } from "../client-tile-action-support/client-build-action-dispatch.js";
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

/**
 * Whether `tile`, one of the town's support-ring tiles, is an open plot that can take `action` now: the placement
 * test the town tile's rows are gated on (gateTownPlotBuilds), so a live row always finds its plot. What the
 * town or player must have (tech, coin, slots) is that row's own gate, not re-read from each plot's tile menu.
 */
export const townPlotTakes = (deps: Pick<HudV2Deps, "state" | "actionFlow">, town: Tile, tile: Tile, action: TileActionDef["id"]): boolean => {
  const type = structureTypeForTileAction(action);
  return Boolean(type && townPlotTakesType(deps.state, town, tile, type));
};

/** The cheap half of townPlotTakes (client-town-plot-targets.ts). */
export { townPlotOpen };

/** The town's support-ring plot keys, in ring order, before any check. */
export const townRingKeys = (deps: Pick<HudV2Deps, "state">, town: Tile): string[] => ringTiles(deps, town).map((tile) => `${tile.x},${tile.y}`);

const ringTiles = (deps: Pick<HudV2Deps, "state">, town: Tile): Tile[] => townRingTiles(deps.state, town);

/** Every open plot in the town's support ring that can take `action` now, in the ring's row order. */
export const townPlotCandidates = (deps: Pick<HudV2Deps, "state" | "actionFlow">, town: Tile, action: TileActionDef["id"]): Tile[] =>
  ringTiles(deps, town).filter((tile) => townPlotTakes(deps, town, tile, action));

/**
 * Resolve auto-placement before queueing, so each order reserves its own real support plot: the one where the
 * building gives most (client-building-site.ts), or the first that fits when it gives the same everywhere.
 */
export const townBuildTarget = (deps: Pick<HudV2Deps, "state" | "actionFlow">, town: Tile, action: TileActionDef["id"]): Tile | undefined =>
  bestCandidate(deps, town, action, townPlotCandidates(deps, town, action));

/** The best of `plots` for `action` (`ordered`: SiteState). */
export const bestCandidate = (deps: Pick<HudV2Deps, "state">, town: Tile, action: TileActionDef["id"], plots: readonly Tile[], ordered?: readonly string[]): Tile | undefined => {
  const type = structureTypeForTileAction(action);
  return type ? bestPlotFor({ tiles: deps.state.tiles, me: deps.state.me, ordered }, town, type, plots) : plots[0];
};
