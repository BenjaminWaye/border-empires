import { isDormantFrontierTile } from "../client-reach-overlay/client-reach-overlay.js";
import type { ReachOverlay3D } from "../client-map-3d-aether-survey-line/client-map-3d-aether-survey-line.js";
import type { Tile } from "../client-types.js";

/**
 * Per-tile reach overlay for one visible tile in the 3D terrain rebuild: the
 * dormant-frontier tint on the viewer's own tiles (mirrors the 2D path in
 * client-reach-tile-treatments-2d.ts). A tile held inside another House's
 * reach gets nothing extra: its ownership fill is the whole marking.
 *
 * `claimed` marks a tile an undefended FRONTIER claim is sweeping into
 * (activeFrontierAttackClaimTargetKeys): it gets no tint, for the same reason
 * its ownership tint is hidden -- the tile visibly goes neutral while the
 * claimant's plate sweeps in.
 */
export const addReachTileOverlays3D = (
  overlay: Pick<ReachOverlay3D, "addDormantFrontierTile">,
  tile: Tile,
  scene: { readonly x: number; readonly z: number; readonly y: number },
  me: string,
  claimed = false
): void => {
  if (claimed) return;
  if (tile.ownerId === me && isDormantFrontierTile(tile)) overlay.addDormantFrontierTile(scene.x, scene.z, scene.y, 1);
};
