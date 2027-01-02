// The regiments-test world's rival House (owner 2026-12-23: "so I can try battles"): player-2, a human House to sign
// in as from a second tab (?devPlayerId=player-2), so one person can attack and defend. It holds a City (2
// regiments) and the land around it, bordering player-1's land, plus manpower, so either side can train regiments
// and attack the other's town at once. Local play only, like the rest of regiments-test-kit.ts.
// REGIMENTS_TEST_AI_RIVAL=1 puts the AI House ai-1 there instead, to fight an AI at once: the other AI Houses start
// 150+ tiles away and don't reach player-1 for hours. It holds an AFC too, and player-1 a finished
// Fort on that border.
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
 * The AI rival's AFC, on free ground just past its town, away from player-1. Every AI House in a season has one:
 * without it this one can't build, and its manpower cap is too small to fight a battle.
 */
const placeRivalAfc = (tiles: Map<string, DomainTileState>, rivalId: string, town: { x: number; y: number }, capital: DomainTileState, claimRadius: number): void => {
  const footprint = (x: number, y: number): Array<DomainTileState | undefined> => [-1, 0, 1].flatMap((fy) => [-1, 0, 1].map((fx) => tiles.get(key(x + fx, y + fy))));
  const open = (tile: DomainTileState | undefined): boolean =>
    tile !== undefined && tile.terrain === "LAND" && !tile.town && !tile.resource && !tile.dockId && !tile.afc && !tile.naturalWonder && (!tile.ownerId || tile.ownerId === rivalId);
  for (let d = 2; d <= RIVAL_RADIUS + 3; d += 1) {
    for (let dy = -d; dy <= d; dy += 1) {
      for (let dx = -d; dx <= d; dx += 1) {
        const [x, y] = [town.x + dx, town.y + dy];
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d || Math.max(Math.abs(x - capital.x), Math.abs(y - capital.y)) <= claimRadius + 1) continue;
        const ground = footprint(x, y);
        if (!ground.every(open)) continue;
        for (const tile of ground) tiles.set(key(tile!.x, tile!.y), { ...tile!, ownerId: rivalId, ownershipState: "SETTLED", ...(tile!.x === x && tile!.y === y ? { afc: { ownerId: rivalId, status: "active" as const, activatedAt: Date.now() } } : {}) });
        return;
      }
    }
  }
};

/**
 * Places the rival House with its town `distance` tiles from player-1's capital, so its land (RIVAL_RADIUS around the town)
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
  // A finished Fort (3 regiments) on player-1's land facing an AI rival: a Fort needs a tech and titanium that take
  // hours to reach, and holding a fort is half of defending. One tile in from the edge: the outermost claimed
  // tiles are past reach, so they turn to frontier land at boot.
  if (rival.id === AI_RIVAL_ID) {
    placeRivalAfc(tiles, rival.id, best, capital, claimRadius);
    const facing = [...tiles.values()]
      .filter((tile) => tile.ownerId === capital.ownerId && tile.terrain === "LAND" && !tile.town && !tile.afc && !tile.resource && !tile.dockId && !tile.muster && !tile.naturalWonder)
      .filter((tile) => Math.max(Math.abs(tile.x - capital.x), Math.abs(tile.y - capital.y)) < claimRadius)
      .map((tile) => ({ tile, d: Math.hypot(tile.x - best.x, tile.y - best.y) }))
      .sort((a, b) => a.d - b.d)[0]?.tile;
    if (facing) tiles.set(key(facing.x, facing.y), { ...facing, fort: { ownerId: capital.ownerId!, status: "active", variant: "FORT" } });
  }
  return { x: best.x, y: best.y };
};
