import { reachCacheKey, type ReachCacheState } from "../client-reach-authoritative/client-reach-authoritative.js";
import { drawReachBoundaryLine, filterReachToLand, type ReachBoundaryDeps } from "../client-reach-overlay/client-reach-overlay.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

// The 2D canvas's own-reach border. Normally it is drawn only along the player's own tiles. While an Expand To
// route is being planned it also runs over unowned land, so the player sees where reach (land a town or Relay
// Beacon can garrison) ends before the order is sent. True-3D always traces that full border (client-map-3d.ts,
// reach3DCache via filterReachToLand), so this is the 2D twin; the caller only runs it off the true-3D renderer.

type PlanState = Pick<ClientState, "me" | "selected" | "waypoint" | "tiles">;

/** An Expand To is being planned: a waypoint is queued, or a neutral land tile is selected (its menu offers Expand To). */
export const isPlanningExpandTo2D = (state: PlanState, keyFor: (x: number, y: number) => string): boolean => {
  if (state.waypoint.length > 0) return true;
  if (!state.selected) return false;
  const tile = state.tiles.get(keyFor(state.selected.x, state.selected.y));
  return Boolean(tile && tile.terrain === "LAND" && !tile.ownerId);
};

export type ReachBoundaryFrame2D = {
  me: string;
  reach: ReadonlySet<string>;
  /** Reach trimmed to land (as true-3D traces it), set only while an Expand To is being planned. */
  planLandReach: ReadonlySet<string> | undefined;
  color: string;
  deps: ReachBoundaryDeps;
};

let landReachMemo: { key: string; reach: ReadonlySet<string>; land: Set<string> } | undefined;

/** Built once per frame; the land-trimmed set is recomputed only when reach or tiles change. */
export const reachBoundaryFrame2D = (
  state: PlanState & Pick<ReachCacheState, "tilesRevision" | "serverReach" | "serverReachRevision">,
  reach: ReadonlySet<string>,
  color: string,
  deps: ReachBoundaryDeps
): ReachBoundaryFrame2D => {
  let planLandReach: ReadonlySet<string> | undefined;
  if (isPlanningExpandTo2D(state, deps.keyFor)) {
    const key = reachCacheKey(state);
    if (!landReachMemo || landReachMemo.key !== key || landReachMemo.reach !== reach) {
      landReachMemo = { key, reach, land: filterReachToLand(reach, state.tiles, deps.keyFor) };
    }
    planLandReach = landReachMemo.land;
  }
  return { me: state.me, reach, planLandReach, color, deps };
};

/** The reach set a tile's border is drawn against, or undefined when this tile draws none. */
export const reachBoundarySetForTile2D = (tile: Pick<Tile, "ownerId">, frame: ReachBoundaryFrame2D): ReadonlySet<string> | undefined =>
  tile.ownerId === frame.me ? frame.reach : frame.planLandReach;

export const drawReachBoundary2D = (
  ctx: CanvasRenderingContext2D,
  tile: Pick<Tile, "ownerId">,
  x: number,
  y: number,
  px: number,
  py: number,
  size: number,
  frame: ReachBoundaryFrame2D
): void => {
  const reach = reachBoundarySetForTile2D(tile, frame);
  if (reach) drawReachBoundaryLine(ctx, x, y, px, py, size, reach, frame.color, frame.deps);
};
