import { drawDormantFrontierTreatment, isDormantFrontierTile } from "../client-reach-overlay/client-reach-overlay.js";
import type { ReachTileDeps } from "./client-reach-incursion.js";
import { drawRivalReachLine2D, rivalReachEdges } from "./client-reach-rival-line-2d.js";
import type { Tile } from "../client-types.js";

export type ReachTileTreatmentDeps = ReachTileDeps & {
  readonly me: string;
  readonly ownerColor: (ownerId: string) => string;
};

/**
 * Per-tile reach treatments for one VISIBLE tile on the 2D map: dormant
 * frontier (own tiles) and a rival's reach line. A tile held inside another
 * House's reach gets nothing extra: its ownership fill is the whole marking.
 */
export const drawReachTileTreatments2D = (
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  wx: number,
  wy: number,
  px: number,
  py: number,
  size: number,
  deps: ReachTileTreatmentDeps
): void => {
  if (tile.ownerId === deps.me && isDormantFrontierTile(tile)) drawDormantFrontierTreatment(ctx, px, py, size);
  const rival = rivalReachEdges(tile, wx, wy, deps.me, deps);
  if (rival) drawRivalReachLine2D(ctx, rival.edges, deps.ownerColor(rival.ownerId), px, py, size);
};
