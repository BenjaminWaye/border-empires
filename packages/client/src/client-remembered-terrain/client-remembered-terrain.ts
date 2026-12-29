// Terrain of ground the player has explored but the client holds no tile for. discoveredTiles survives a reload (local
// storage and the server's explored-tile memory); state.tiles holds only what this session was sent. The season's
// seeded terrain fills the gap, as on the main map and the World chart. Unexplored ground stays unknown: undefined.
import { isSeaTerrain, terrainAt, worldSeedWasSet } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export type RememberedTerrainState = Pick<ClientState, "discoveredTiles"> & { tiles: ReadonlyMap<string, unknown> };

export const rememberedTerrainAt = (state: Partial<RememberedTerrainState>, x: number, y: number): Tile["terrain"] | undefined => {
  const key = `${x},${y}`;
  if (!state.discoveredTiles?.has(key) || state.tiles?.has(key) || !worldSeedWasSet()) return undefined;
  return terrainAt(x, y);
};

/** Seeded terrain no Expand To line is planned over before it is explored: sea, and mountains unless `seaOnly`. */
export const unexploredGroundBlocks = (x: number, y: number, seaOnly = false): boolean => {
  if (!worldSeedWasSet()) return false;
  const terrain = terrainAt(x, y);
  return seaOnly ? isSeaTerrain(terrain) : terrain !== "LAND";
};
