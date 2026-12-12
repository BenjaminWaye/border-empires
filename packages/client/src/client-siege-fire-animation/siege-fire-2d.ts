import { drawCenteredOverlayRotatedWithAlpha } from "../client-map-render/client-map-render-centered-overlay.js";
import { BATTERY_SLIDE_TILES, siegeBatteryFirePose, siegeFireElapsedSec, siegeTowerFirePose, type SiegeFireSource, type SiegeFireTier } from "./siege-fire-curves.js";

// 2D-canvas counterpart to the 3D firing reaction (client-map-3d-siege-machine-overlay.ts,
// client-map-3d-siege-tower-overlay.ts): the battery sprite kicks back along its facing
// and flashes; a tower sprite brightens as it charges, flares and jolts up at the shot.
// Reads the same curves, so both renderers fire in step.

/** Extra draw for a firing siege sprite: offset in px and an additive flash (0..1). */
export type SiegeFire2DPose = { readonly dx: number; readonly dy: number; readonly flash: number };

/** The sprite's firing pose `elapsedSec` after it fired; undefined when idle. */
export const siegeFire2DPose = (tier: SiegeFireTier, elapsedSec: number, facingRad: number, size: number): SiegeFire2DPose | undefined => {
  if (tier === "SIEGE_BATTERY") {
    const pose = siegeBatteryFirePose(elapsedSec);
    if (!pose) return undefined;
    // Facing yaw is atan2(dx, dy) in tiles; screen +x right, +y down.
    const back = pose.slide * 0.9 * size;
    return { dx: -Math.sin(facingRad) * back, dy: -Math.cos(facingRad) * back, flash: Math.max(0, pose.slide / BATTERY_SLIDE_TILES) * 0.55 };
  }
  const pose = siegeTowerFirePose(tier, elapsedSec);
  if (!pose) return undefined;
  return { dx: 0, dy: -Math.max(0, pose.kick) * 0.05 * size, flash: Math.min(1, 0.4 * pose.charge + 0.7 * pose.flare) };
};

/** Draws a siege sprite in its firing pose; false when it is not firing (draw it normally). */
export const drawFiringSiegeSprite2D = (
  ctx: CanvasRenderingContext2D,
  overlay: HTMLImageElement,
  tier: SiegeFireTier,
  fire: SiegeFireSource,
  tileX: number,
  tileY: number,
  px: number,
  py: number,
  size: number,
  facingRad: number,
  alpha: number
): boolean => {
  const elapsed = siegeFireElapsedSec(fire, tileX, tileY, performance.now());
  const pose = elapsed === undefined ? undefined : siegeFire2DPose(tier, elapsed, facingRad, size);
  if (!pose) return false;
  // Canvas rotate() is clockwise for +angle in y-down screen space: negate (see drawFortificationOverlay2D).
  const rotation = tier === "SIEGE_BATTERY" ? -facingRad : 0;
  drawCenteredOverlayRotatedWithAlpha(ctx, overlay, px + pose.dx, py + pose.dy, size, rotation, 1, alpha);
  if (pose.flash > 0.01) {
    const previous = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = "lighter";
    drawCenteredOverlayRotatedWithAlpha(ctx, overlay, px + pose.dx, py + pose.dy, size, rotation, 1, alpha * pose.flash);
    ctx.globalCompositeOperation = previous;
  }
  return true;
};
