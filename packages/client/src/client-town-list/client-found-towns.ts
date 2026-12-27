// Unclaimed towns the player has already found, for the Chronicle's Ahead tab (owner, 2026-12-27). A town a scout
// drone found dropped out of every list once its ground went back under fog. This only remembers: nothing here
// says that an undiscovered town exists, where to look, or which dock or crossing leads to a found one
// (owner, 2026-12-23: discovery is the player's own). It reads only tiles the client already holds: live ones, and
// fogged ones as last seen (client-remembered-tiles.ts), so a town taken since still reads as last seen.
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { distanceToLand, isNeutralTown, sampleOwnTiles, townName } from "./client-town-empty-step.js";

/** Rows shown; the rest are counted. */
export const FOUND_TOWNS_CAP = 3;

export type FoundTown = { name: string; x: number; y: number; /** Out of sight now: unclaimed when last seen. */ fogged: boolean };
export type FoundTowns = { towns: FoundTown[]; more: number };

/** Known unclaimed towns, nearest your land first. */
export const foundTowns = (state: Pick<ClientState, "tiles" | "me">): FoundTowns => {
  const known: Tile[] = [];
  for (const tile of state.tiles.values()) if (isNeutralTown(tile)) known.push(tile);
  if (known.length === 0) return { towns: [], more: 0 };
  const own = sampleOwnTiles(state);
  const distance = distanceToLand(own);
  // With no land there is no "nearest": keep them as they come (Infinity - Infinity is not an order).
  const ranked = own.length === 0 ? known : known.map((tile) => ({ tile, d: distance(tile) })).sort((a, b) => a.d - b.d).map(({ tile }) => tile);
  return {
    towns: ranked.slice(0, FOUND_TOWNS_CAP).map((tile) => ({ name: townName(tile), x: tile.x, y: tile.y, fogged: tile.fogged === true })),
    more: Math.max(0, ranked.length - FOUND_TOWNS_CAP)
  };
};
