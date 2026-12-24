import { WORLD_HEIGHT, WORLD_WIDTH, fortPerimeterSourceVariant } from "@border-empires/shared";
import type { Tile } from "../client-types.js";

export type PostNeighborhood = {
  readonly tiles: ReadonlyMap<string, Tile>;
  readonly me?: string | undefined;
  readonly allies?: readonly string[];
  readonly dormantStructures?: ReadonlyArray<{ readonly key: string }>;
};

const CARDINAL_NEIGHBORS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

const tileAt = (state: PostNeighborhood, x: number, y: number): Tile | undefined =>
  state.tiles.get(`${(x + WORLD_WIDTH) % WORLD_WIDTH},${(y + WORLD_HEIGHT) % WORLD_HEIGHT}`);

function sameSide(state: PostNeighborhood, ownerId: string, neighborOwner: string | undefined): boolean {
  if (!neighborOwner) return false;
  if (ownerId === neighborOwner) return true;
  // The client knows the viewing House's allies, including the reciprocal
  // relationship when viewing an allied border. Other Houses' deals may be private.
  return (ownerId === state.me && !!state.allies?.includes(neighborOwner))
    || (neighborOwner === state.me && !!state.allies?.includes(ownerId));
}

export function exposedPostSite(tile: Tile, ownerId: string, state: PostNeighborhood, nowMs: number): boolean {
  const exposed = CARDINAL_NEIGHBORS.some(([dx, dy]) => {
    const neighbor = tileAt(state, tile.x + dx, tile.y + dy);
    // Missing tile data is unknown, not necessarily neutral land.
    return neighbor?.terrain === "LAND" && !sameSide(state, ownerId, neighbor.ownerId);
  });
  if (!exposed) return false;

  // Same tier, radius, ownership, construction and disabled rules as combat.
  // Limit lookups to the fort's maximum perimeter radius around this border tile.
  return !fortPerimeterSourceVariant(ownerId, tile.x, tile.y, (x, y) => {
    const neighbor = tileAt(state, x, y);
    return neighbor?.fogged ? undefined : neighbor;
  }, nowMs, (x, y) => !state.dormantStructures?.some(entry => entry.key === `${x},${y}:fort`));
}
