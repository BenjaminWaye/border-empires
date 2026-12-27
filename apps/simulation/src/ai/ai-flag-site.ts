// Where an AI House raises a muster flag for an attack (owner 2026-12-27: a few
// tiles behind the border). The tile it launches from touches the enemy and
// falls when that attack is beaten back, and a flag standing on it goes with it,
// regiments and all. A flag reaches MUSTER_ADVANCE_RANGE_STEPS through the
// House's own land, so it can stand further back and still fight that front.
// Within AI_FLAG_STEPS_BEHIND its regiments still guard the border tile
// (REGIMENT_GARRISON_RADIUS_TILES).
// Cost: runs only once MUSTER is the chosen action; bounded by the 7x7 tiles
// around the launch tile, plus one 13x13 sweep for land that isn't the House's.
import { WORLD_HEIGHT, WORLD_WIDTH, chebyshevWithWrap, wrapX, wrapY } from "@border-empires/shared";
import { tileKeyOf } from "./frontier-scoring.js";

export const AI_FLAG_STEPS_BEHIND = 3;

export const AI_FLAG_SITES = ["behind", "border"] as const;
export type AiFlagSite = (typeof AI_FLAG_SITES)[number];

export type FlagSiteTile = { x: number; y: number; terrain: string; ownerId?: string | undefined; ownershipState?: string | undefined; muster?: { mode?: string | undefined } | null | undefined };
type Tiles = ReadonlyMap<string, FlagSiteTile>;

/** The House's connected land within AI_FLAG_STEPS_BEHIND steps of the launch tile, nearest first, the launch tile included. */
const ownLandAround = (playerId: string, from: FlagSiteTile, tiles: Tiles): FlagSiteTile[] => {
  const seen = new Set([tileKeyOf(from.x, from.y)]);
  const found = [from];
  let ring = [from];
  for (let step = 0; step < AI_FLAG_STEPS_BEHIND; step += 1) {
    const next: FlagSiteTile[] = [];
    for (const at of ring) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const key = tileKeyOf(wrapX(at.x + dx, WORLD_WIDTH), wrapY(at.y + dy, WORLD_HEIGHT));
          if (seen.has(key)) continue;
          seen.add(key);
          const tile = tiles.get(key);
          if (tile?.terrain === "LAND" && tile.ownerId === playerId) next.push(tile);
        }
      }
    }
    found.push(...next);
    ring = next;
  }
  return found;
};

/**
 * True when a flag that fights by itself already stands close enough to serve
 * this launch tile: a second one beside it would only split the manpower. A
 * HOLD flag (raised for an Insurgent attack) never attacks a rival, so it
 * doesn't count.
 */
export const aiFlagServesFront = (input: {
  playerId: string;
  from: FlagSiteTile;
  tiles: Tiles;
  flagKeys: ReadonlySet<string> | undefined;
}): boolean =>
  Boolean(input.flagKeys?.size) &&
  ownLandAround(input.playerId, input.from, input.tiles).some((tile) => input.flagKeys!.has(tileKeyOf(tile.x, tile.y)) && tile.muster?.mode !== "HOLD");

/**
 * The tile to raise the flag on: garrisoned land first, then the farthest from
 * anyone else's land (up to AI_FLAG_STEPS_BEHIND), then the fewest steps from
 * the front. The launch tile itself only when every tile behind it also touches
 * someone else's land.
 */
export const chooseAiFlagSite = (input: {
  playerId: string;
  from: FlagSiteTile;
  tiles: Tiles;
  flagKeys: ReadonlySet<string> | undefined;
}): { x: number; y: number; site: AiFlagSite } => {
  const { playerId, from, tiles, flagKeys } = input;
  const foreign: FlagSiteTile[] = [];
  const sweep = AI_FLAG_STEPS_BEHIND * 2;
  for (let dy = -sweep; dy <= sweep; dy += 1) {
    for (let dx = -sweep; dx <= sweep; dx += 1) {
      const tile = tiles.get(tileKeyOf(wrapX(from.x + dx, WORLD_WIDTH), wrapY(from.y + dy, WORLD_HEIGHT)));
      if (tile?.ownerId && tile.ownerId !== playerId) foreign.push(tile);
    }
  }
  let best: { tile: FlagSiteTile; settled: boolean; clearance: number } | undefined;
  for (const tile of ownLandAround(playerId, from, tiles)) {
    if (flagKeys?.has(tileKeyOf(tile.x, tile.y))) continue;
    let clearance = AI_FLAG_STEPS_BEHIND;
    for (const other of foreign) clearance = Math.min(clearance, chebyshevWithWrap(tile.x, tile.y, other.x, other.y));
    if (clearance < 2) continue;
    const settled = tile.ownershipState === "SETTLED";
    if (!best || (settled !== best.settled ? settled : clearance > best.clearance)) best = { tile, settled, clearance };
  }
  return best ? { x: best.tile.x, y: best.tile.y, site: "behind" } : { x: from.x, y: from.y, site: "border" };
};
