import { AETHER_BRIDGE_MAX_SEA_TILES } from "../server-game-constants/server-game-constants.js";

/**
 * Sea tiles a straight Aether Bridge crosses between two shores, or undefined when land (or an unknown tile) stands in
 * the way. The one rule for where a bridge reaches: the simulation accepts by it and the client highlights by it.
 */
export const aetherBridgeSeaTiles = (isSea: (x: number, y: number) => boolean, ax: number, ay: number, bx: number, by: number): number | undefined => {
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
  if (steps <= 1) return 0;
  for (let index = 1; index < steps; index += 1) {
    const x = Math.round(ax + ((bx - ax) * index) / steps);
    const y = Math.round(ay + ((by - ay) * index) / steps);
    if (!isSea(x, y)) return undefined;
  }
  return steps - 1;
};

/** Of `coasts` (your garrisoned shores), the one a bridge to the target starts from: the fewest sea tiles. */
export const aetherBridgeOrigin = (
  coasts: Iterable<{ readonly x: number; readonly y: number }>,
  isSea: (x: number, y: number) => boolean,
  targetX: number,
  targetY: number
): { x: number; y: number; seaTiles: number } | undefined => {
  let best: { x: number; y: number; seaTiles: number; distance: number } | undefined;
  for (const coast of coasts) {
    const distance = Math.max(Math.abs(coast.x - targetX), Math.abs(coast.y - targetY));
    if (distance > AETHER_BRIDGE_MAX_SEA_TILES + 1 || (best && distance >= best.distance)) continue;
    const seaTiles = aetherBridgeSeaTiles(isSea, coast.x, coast.y, targetX, targetY);
    if (seaTiles !== undefined) best = { x: coast.x, y: coast.y, seaTiles, distance };
  }
  return best ? { x: best.x, y: best.y, seaTiles: best.seaTiles } : undefined;
};
