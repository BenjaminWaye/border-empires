// The towns, buildings and resources around a point, for the marketing-clip
// recorder (scripts/marketing-clips): it films a front every 10 minutes and
// plays a front at double speed when none of these changed hands or went up that day.
// Read-only, like the rest of photo mode: it reads the client's own tiles.
import type { Tile } from "../client-types.js";

export type PhotoModeValuable = {
  readonly x: number;
  readonly y: number;
  readonly ownerId: string | null;
  /** What makes the tile worth taking: "town", "resource", "dock" or a building. */
  readonly kinds: readonly string[];
};

const valuableKinds = (tile: Tile): string[] => {
  const kinds: string[] = [];
  if (tile.town) kinds.push("town");
  if (tile.resource) kinds.push("resource");
  if (tile.dockId || tile.dock) kinds.push("dock");
  if (tile.fort) kinds.push("fort");
  if (tile.siegeBattery) kinds.push("siegeBattery");
  if (tile.observatory) kinds.push("observatory");
  if (tile.afc) kinds.push("afc");
  if (tile.economicStructure) kinds.push("economicStructure");
  return kinds;
};

// Caps each half-extent, so a bad argument can't scan the whole map.
const MAX_HALF_EXTENT = 48;
const halfExtent = (value: number): number => (Number.isFinite(value) ? Math.max(0, Math.min(MAX_HALF_EXTENT, Math.floor(value))) : 0);

/**
 * The valuable tiles in the rectangle `halfWidth` tiles either side of (x, y)
 * and `halfHeight` above and below (a portrait frame), row by row. Tiles the
 * client has not seen are left out.
 */
export const valuablesNear = (
  tiles: ReadonlyMap<string, Tile>,
  centre: { x: number; y: number },
  extent: { halfWidth: number; halfHeight: number }
): PhotoModeValuable[] => {
  const found: PhotoModeValuable[] = [];
  const reachX = halfExtent(extent.halfWidth);
  const reachY = halfExtent(extent.halfHeight);
  for (let y = centre.y - reachY; y <= centre.y + reachY; y += 1) {
    for (let x = centre.x - reachX; x <= centre.x + reachX; x += 1) {
      const tile = tiles.get(`${x},${y}`);
      if (!tile) continue;
      const kinds = valuableKinds(tile);
      if (kinds.length > 0) found.push({ x, y, ownerId: tile.ownerId ?? null, kinds });
    }
  }
  return found;
};
