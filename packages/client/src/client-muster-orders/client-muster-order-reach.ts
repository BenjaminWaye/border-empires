// Which Insurgent towns a Take towns flag can reach, for the order preview: a client reading of the
// server's walk (apps/simulation/src/runtime-muster-tick/muster-known-towns.ts) on the tiles the player
// knows. It steps over your and allied land, neutral land and Insurgent land, up to the advance reach, so
// a remembered town across water isn't marked as a target the flag would never go after.
// Not modelled here: dock and aether-bridge crossings (the server's walk takes them as one step).
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import type { Tile } from "../client-types.js";

export const reachableTowns = (
  tileAt: (x: number, y: number) => Tile | undefined,
  flag: { x: number; y: number },
  towns: readonly Tile[],
  range: number,
  isRoad: (tile: Tile) => boolean
): Set<Tile> => {
  const wanted = new Set(towns);
  const reached = new Set<Tile>();
  if (wanted.size === 0) return reached;
  const visited = new Set<number>([flag.y * WORLD_WIDTH + flag.x]);
  const queue: Array<{ x: number; y: number; depth: number }> = [{ ...flag, depth: 0 }];
  for (let head = 0; head < queue.length && reached.size < wanted.size; head += 1) {
    const node = queue[head]!;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const x = wrapX(node.x + dx, WORLD_WIDTH);
        const y = wrapY(node.y + dy, WORLD_HEIGHT);
        const key = y * WORLD_WIDTH + x;
        if (visited.has(key)) continue;
        visited.add(key);
        const tile = tileAt(x, y);
        if (!tile || tile.terrain !== "LAND") continue;
        if (wanted.has(tile)) reached.add(tile);
        else if (isRoad(tile) && node.depth + 1 < range) queue.push({ x, y, depth: node.depth + 1 });
      }
    }
  }
  return reached;
};
