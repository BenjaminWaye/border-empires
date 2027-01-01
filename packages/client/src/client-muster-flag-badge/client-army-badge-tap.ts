// An army's badge floats above its flag, over the tile behind it, so a tap on the badge opened that ground: "Mountain",
// then "Forest" (six-player playtest 2027-01-01, pt-grandparent, twice). A tap on a badge means its army. Both renderers
// note each badge they draw here, as fractions of the map's canvas; each pass starts the list over.
import { pickingGround, type GroundPickState } from "../client-town-nameplates/client-town-nameplate-tap.js";

type DrawnBadge = { wx: number; wy: number; x: number; y: number; rx: number; ry: number };

/** A fingertip's slack around the disc. */
const SLACK = 1.15;
let drawn: DrawnBadge[] = [];

export const startBadgePass = (): void => {
  drawn = [];
};

/** The disc's centre and radii, each as a fraction of the canvas's width or height. */
export const noteDrawnBadge = (badge: DrawnBadge): void => {
  drawn.push(badge);
};

/** The flag whose badge is under the pointer, unless a tile is being picked for something. */
export const armyAtBadge = (state: GroundPickState, canvas: { width: number; height: number }, offsetX: number, offsetY: number): { wx: number; wy: number } | undefined => {
  if (drawn.length === 0 || pickingGround(state)) return undefined;
  const px = offsetX / Math.max(1, canvas.width);
  const py = offsetY / Math.max(1, canvas.height);
  // Later ones are drawn over earlier ones.
  for (const { wx, wy, x, y, rx, ry } of [...drawn].reverse()) {
    if (Math.hypot((px - x) / rx, (py - y) / ry) <= SLACK) return { wx, wy };
  }
  return undefined;
};
