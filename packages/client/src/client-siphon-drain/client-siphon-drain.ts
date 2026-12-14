import { isSiphonModeSabotage } from "@border-empires/shared";
import type { Tile } from "../client-types.js";

// Shared rules for drawing a Siphon drain (docs/game-mechanics.md "Siphon").
// A Siphon redirects a tile's output to the caster's Aether Tower; it doesn't
// break anything, so both renderers show it as output flowing away rather than
// as a "disabled" cross:
//   - every drained tile gets a whirl sinking into the ground;
//   - each siphon gets ONE tether from the drained area to the caster's tower
//     (not one per tile, which would be up to nine converging lines).

/** True while `tile` is being drained (siphon-mode stamps never expire on their own). */
export const tileIsSiphonDrained = (tile: Pick<Tile, "sabotage">, nowMs: number): boolean =>
  Boolean(tile.sabotage && tile.sabotage.endsAt > nowMs);

/** The caster tower's world tile for a drained tile, or undefined for a legacy timed stamp with no tower. */
export const siphonDrainTowerTile = (tile: Pick<Tile, "sabotage">): { x: number; y: number } | undefined => {
  if (!isSiphonModeSabotage(tile.sabotage)) return undefined;
  const [xText, yText] = tile.sabotage.observatoryTileKey.split(",");
  const x = Number(xText);
  const y = Number(yText);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
};

/** One drained tile placed in scene (3D) or screen (2D) space. */
export type SiphonDrainPoint = { readonly towerKey: string; readonly wx: number; readonly wy: number; readonly sx: number; readonly sz: number };
export type SiphonTether = { readonly towerKey: string; readonly fromX: number; readonly fromZ: number; readonly toX: number; readonly toZ: number };

export type ToroidDelta = (from: number, to: number, dim: number) => number;

/**
 * Groups drained tiles by their caster tower and returns one tether per tower:
 * from the drained tiles' centre to the tower. Placement is relative (each
 * point's own scene position plus the wrapped world delta times `tileSize`),
 * so it works for the 3D scene (tileSize 1) and the 2D canvas (tile pixels)
 * and stays correct across the world's wrap seam. The tower doesn't need to be
 * loaded or on screen.
 */
export const siphonTethersFor = (
  points: Iterable<SiphonDrainPoint>,
  towerTileFor: (towerKey: string) => { x: number; y: number } | undefined,
  toroidDelta: ToroidDelta,
  world: { width: number; height: number },
  tileSize = 1
): SiphonTether[] => {
  const groups = new Map<string, { sumX: number; sumZ: number; count: number; first: SiphonDrainPoint }>();
  for (const point of points) {
    const group = groups.get(point.towerKey);
    if (group) {
      group.sumX += point.sx;
      group.sumZ += point.sz;
      group.count += 1;
    } else groups.set(point.towerKey, { sumX: point.sx, sumZ: point.sz, count: 1, first: point });
  }
  const tethers: SiphonTether[] = [];
  for (const [towerKey, group] of groups) {
    const tower = towerTileFor(towerKey);
    if (!tower) continue;
    const { first } = group;
    tethers.push({
      towerKey,
      fromX: group.sumX / group.count,
      fromZ: group.sumZ / group.count,
      toX: first.sx + toroidDelta(first.wx, tower.x, world.width) * tileSize,
      toZ: first.sz + toroidDelta(first.wy, tower.y, world.height) * tileSize
    });
  }
  return tethers;
};
