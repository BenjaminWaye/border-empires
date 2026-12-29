// Is a tile on land the player holds nothing on, with only sea around it? "Cross the sea" on a far tile
// (client-dock-navigator.ts) is offered only then. Walks the landmass (land and mountains, 8 ways, wrapping), by
// the known tile, else the season's seeded terrain; unknown ground with no seed set (tests) counts as sea.
import { WORLD_HEIGHT, WORLD_WIDTH, isSeaTerrain, terrainAt, worldSeedWasSet } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

type AcrossWaterState = Pick<ClientState, "me" | "tiles">;

/** A continent bigger than this is taken as not the player's: the walk runs once per tapped tile. */
const MAX_WALK = 60_000;

// The open sheet redraws on every server tick; the landmass under it doesn't change.
let last: { key: number; tiles: AcrossWaterState["tiles"]; land: ReadonlySet<number> } | undefined;

const landmassOf = (state: AcrossWaterState, x: number, y: number): ReadonlySet<number> => {
  const cellOf = (cx: number, cy: number): number => ((cy + WORLD_HEIGHT) % WORLD_HEIGHT) * WORLD_WIDTH + ((cx + WORLD_WIDTH) % WORLD_WIDTH);
  const start = cellOf(x, y);
  if (last?.key === start && last.tiles === state.tiles) return last.land;
  const seeded = worldSeedWasSet();
  const isSea = (cell: number): boolean => {
    const cx = cell % WORLD_WIDTH;
    const cy = Math.floor(cell / WORLD_WIDTH);
    const known = state.tiles.get(`${cx},${cy}`)?.terrain;
    return known ? isSeaTerrain(known) : !seeded || isSeaTerrain(terrainAt(cx, cy));
  };
  const land = new Set([start]);
  // A Set keeps insertion order and visits what is added during the loop, so it is its own queue.
  for (const cell of land) {
    if (land.size > MAX_WALK) break;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const next = cellOf((cell % WORLD_WIDTH) + dx, Math.floor(cell / WORLD_WIDTH) + dy);
        if (!land.has(next) && !isSea(next)) land.add(next);
      }
    }
  }
  last = { key: start, tiles: state.tiles, land };
  return land;
};

export const acrossWater = (state: AcrossWaterState, tile: { x: number; y: number }): boolean => {
  const land = landmassOf(state, tile.x, tile.y);
  for (const own of state.tiles.values()) if (own.ownerId === state.me && land.has(own.y * WORLD_WIDTH + own.x)) return false;
  return true;
};
