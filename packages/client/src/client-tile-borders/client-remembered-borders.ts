// The outline of another House's land that the player has explored but can't see right now. Its last known
// owner was only a faint tint there, so a neighbour's borders disappeared the moment the drone left (fast playtest
// run 15, pt-oldphone). Shared by the 2D canvas, the true-3D map and the overview so all three draw the same line.
import type { Tile } from "../client-types.js";

export type BorderSides = {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
  /** Land the House had claimed but not garrisoned: a thinner line, since it may have changed hands since. */
  claim?: true;
};

export type RememberedBorderDeps = {
  me: string;
  tiles: ReadonlyMap<string, Tile>;
  keyFor: (x: number, y: number) => string;
  wrapX: (value: number) => number;
  wrapY: (value: number) => number;
};

/**
 * Another House's land, garrisoned or only claimed. Claims had no outline until 2026-12-31: they make up most of a
 * House's outer land, so a drone report's House led to what looked like empty forest (round 7, pt-warlord, pt-grandparent).
 */
export const isRememberedTerritory = (tile: Tile | undefined, me: string): tile is Tile & { ownerId: string } =>
  Boolean(tile?.ownerId && tile.ownerId !== me && !tile.ownerId.startsWith("barbarian") && (tile.ownershipState === "SETTLED" || tile.ownershipState === "FRONTIER"));

/** Sides where the House's land (its garrisoned land, for a garrisoned tile) ends as far as the player knows; undefined for no outline. */
export const rememberedBorderSides = (tile: Tile | undefined, deps: RememberedBorderDeps): BorderSides | undefined => {
  if (!isRememberedTerritory(tile, deps.me)) return undefined;
  const claim = tile.ownershipState === "FRONTIER";
  const ends = (dx: number, dy: number): boolean => {
    const next = deps.tiles.get(deps.keyFor(deps.wrapX(tile.x + dx), deps.wrapY(tile.y + dy)));
    return next?.ownerId !== tile.ownerId || (!claim && next.ownershipState !== "SETTLED");
  };
  const sides = { top: ends(0, -1), right: ends(1, 0), bottom: ends(0, 1), left: ends(-1, 0) };
  return sides.top || sides.right || sides.bottom || sides.left ? { ...sides, ...(claim ? { claim: true as const } : {}) } : undefined;
};

/** 2D canvas: the owner's colour over a dark line, so it stands off both sand and grass under the haze. */
export const drawRememberedBorder2D = (ctx: CanvasRenderingContext2D, sides: BorderSides, color: string, px: number, py: number, size: number, fullWidth: number): void => {
  const width = sides.claim ? fullWidth / 2 : fullWidth;
  const x1 = px + 1, y1 = py + 1, x2 = px + size - 2, y2 = py + size - 2;
  const trace = (): void => {
    ctx.beginPath();
    // Each side runs edge to edge, so a straight border has no gap between two tiles.
    if (sides.top) { ctx.moveTo(px, y1); ctx.lineTo(px + size, y1); }
    if (sides.right) { ctx.moveTo(x2, py); ctx.lineTo(x2, py + size); }
    if (sides.bottom) { ctx.moveTo(px, y2); ctx.lineTo(px + size, y2); }
    if (sides.left) { ctx.moveTo(x1, py); ctx.lineTo(x1, py + size); }
    ctx.stroke();
  };
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineWidth = width + 1.5;
  ctx.strokeStyle = "rgba(8, 12, 20, 0.6)";
  trace();
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  trace();
  ctx.restore();
};
