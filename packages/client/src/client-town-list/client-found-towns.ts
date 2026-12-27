// Unclaimed towns the player has already found, for the Chronicle's Ahead tab (owner, 2026-12-27). A town a scout
// drone found dropped out of every list once its ground went back under fog. This only remembers: nothing here
// says that an undiscovered town exists, where to look, or which dock or crossing leads to a found one
// (owner, 2026-12-23: discovery is the player's own). It reads only tiles the client already holds: live ones, and
// fogged ones as last seen (client-remembered-tiles.ts), so a town taken since still reads as last seen.
import { WORLD_HEIGHT, WORLD_WIDTH, tileKey, wrapX, wrapY } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { distanceToLand, isNeutralTown, townName } from "./client-town-empty-step.js";

/** Rows shown; the rest are counted. */
export const FOUND_TOWNS_CAP = 3;

export type FoundTown = { name: string; x: number; y: number; /** Out of sight now: unclaimed when last seen. */ fogged: boolean };
export type FoundTowns = { towns: FoundTown[]; more: number };

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Your land's edge: a tile with your land on all four sides is never the nearest to a town outside it. */
const edgeOfLand = (state: Pick<ClientState, "tiles" | "me">): Tile[] => {
  const edge: Tile[] = [];
  for (const tile of state.tiles.values()) {
    if (tile.ownerId !== state.me) continue;
    if (NEIGHBOURS.some(([dx, dy]) => state.tiles.get(tileKey(wrapX(tile.x + dx, WORLD_WIDTH), wrapY(tile.y + dy, WORLD_HEIGHT)))?.ownerId !== state.me)) edge.push(tile);
  }
  return edge;
};

/** Known unclaimed towns, nearest your land first. */
export const foundTowns = (state: Pick<ClientState, "tiles" | "me">): FoundTowns => {
  const known: Tile[] = [];
  for (const tile of state.tiles.values()) if (isNeutralTown(tile)) known.push(tile);
  if (known.length === 0) return { towns: [], more: 0 };
  const edge = edgeOfLand(state);
  // With no land there is no "nearest". Ties go by place, so the list never reshuffles and Godot's agrees.
  const distance = edge.length === 0 ? () => 0 : distanceToLand(edge);
  const ranked = known.map((tile) => ({ tile, d: distance(tile) })).sort((a, b) => a.d - b.d || a.tile.y - b.tile.y || a.tile.x - b.tile.x).map(({ tile }) => tile);
  return {
    towns: ranked.slice(0, FOUND_TOWNS_CAP).map((tile) => ({ name: townName(tile), x: tile.x, y: tile.y, fogged: tile.fogged === true })),
    more: Math.max(0, ranked.length - FOUND_TOWNS_CAP)
  };
};
