// The regiments-test world's rival House (owner 2026-12-23: "so I can try battles"): player-2, a human House to sign
// in as from a second tab (?devPlayerId=player-2), so one person can attack and defend. It holds a City (2
// regiments) and the land around it, bordering player-1's land, plus manpower, so either side can train regiments
// and attack the other's town at once. Local play only, like the rest of regiments-test-kit.ts.
// REGIMENTS_TEST_AI_RIVAL=1 puts the AI House ai-1 there instead, to fight an AI at once: the other AI Houses start
// 150+ tiles away and don't reach player-1 for hours.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";

export const RIVAL_ID = "player-2";
export const AI_RIVAL_ID = "ai-1";

/** The House next door: player-2, or ai-1 with REGIMENTS_TEST_AI_RIVAL=1. */
export const regimentsTestRivalId = (env: Readonly<Record<string, string | undefined>> = process.env): string =>
  env.REGIMENTS_TEST_AI_RIVAL === "1" ? AI_RIVAL_ID : RIVAL_ID;
const RIVAL_RADIUS = 2;

const key = (x: number, y: number): string => `${x},${y}`;
const isFreeLand = (tile: DomainTileState | undefined): tile is DomainTileState =>
  tile !== undefined && tile.terrain === "LAND" && !tile.ownerId && !tile.town && !tile.dockId && !tile.afc && !tile.naturalWonder;

/**
 * Places player-2 with its town `distance` tiles from player-1's capital, so its land (RIVAL_RADIUS around the town)
 * touches player-1's (claimed `claimRadius` around the capital). Picks the spot with the most free land around it.
 */
export const applyRegimentsTestRival = (
  players: Map<string, DomainPlayer>,
  tiles: Map<string, DomainTileState>,
  capital: DomainTileState,
  claimRadius: number,
  rival: DomainPlayer,
  manpower: number
): { x: number; y: number } | undefined => {
  if (!capital.town) return undefined;
  const distance = claimRadius + RIVAL_RADIUS + 1;
  let best: { x: number; y: number; free: number } | undefined;
  for (let dy = -distance; dy <= distance; dy += 1) {
    for (let dx = -distance; dx <= distance; dx += 1) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== distance) continue;
      const x = capital.x + dx;
      const y = capital.y + dy;
      if (!isFreeLand(tiles.get(key(x, y)))) continue;
      let free = 0;
      for (let fy = -RIVAL_RADIUS; fy <= RIVAL_RADIUS; fy += 1) for (let fx = -RIVAL_RADIUS; fx <= RIVAL_RADIUS; fx += 1) if (isFreeLand(tiles.get(key(x + fx, y + fy)))) free += 1;
      if (!best || free > best.free) best = { x, y, free };
    }
  }
  if (!best) return undefined;
  // An AI rival moves here from the landing the season gave it.
  for (const [tileKey, tile] of tiles) {
    if (tile.ownerId !== rival.id) continue;
    const { ownerId: _owner, ownershipState: _state, ...freed } = tile;
    tiles.set(tileKey, freed);
  }
  players.set(rival.id, { ...rival, manpower });
  for (let fy = -RIVAL_RADIUS; fy <= RIVAL_RADIUS; fy += 1) {
    for (let fx = -RIVAL_RADIUS; fx <= RIVAL_RADIUS; fx += 1) {
      const tile = tiles.get(key(best.x + fx, best.y + fy));
      if (isFreeLand(tile)) tiles.set(key(tile.x, tile.y), { ...tile, ownerId: rival.id, ownershipState: "SETTLED" });
    }
  }
  const centre = tiles.get(key(best.x, best.y))!;
  const { name: _name, ...town } = capital.town as typeof capital.town & { name?: string };
  tiles.set(key(best.x, best.y), { ...centre, ownerId: rival.id, ownershipState: "SETTLED", town: { ...town, populationTier: "CITY" } });
  return { x: best.x, y: best.y };
};
