import type { DomainTileState } from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH, afcLandingTileHasObstruction, wrapX, wrapY } from "@border-empires/shared";

/**
 * The tiles an AFC landing footprint may not touch (computeAfcBlockerKeys in
 * game-domain, same rule), as one byte per world tile instead of a Set of
 * "x,y" strings. The spawn search checks nine tiles per candidate across the
 * whole map; building and probing string keys for that cost ~300ms per search
 * on a 640x320 world, paid by every join and every landing-site probe (bug
 * report d96e99f7, 2026-12-14).
 */
export const afcBlockerLookup = (tileList: readonly DomainTileState[]): ((x: number, y: number) => boolean) => {
  const mask = new Uint8Array(WORLD_WIDTH * WORLD_HEIGHT);
  const mark = (x: number, y: number): void => {
    mask[wrapY(y, WORLD_HEIGHT) * WORLD_WIDTH + wrapX(x, WORLD_WIDTH)] = 1;
  };
  for (const tile of tileList) {
    if (afcLandingTileHasObstruction(tile)) mark(tile.x, tile.y);
    if (!tile.afc && !tile.naturalWonder) continue;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) mark(tile.x + dx, tile.y + dy);
  }
  return (x, y) => mask[wrapY(y, WORLD_HEIGHT) * WORLD_WIDTH + wrapX(x, WORLD_WIDTH)] === 1;
};
