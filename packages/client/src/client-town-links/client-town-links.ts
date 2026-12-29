// Which of the owner's towns are linked: the rule a Trade Nexus pays on (buildConnectedTownNetworkForPlayer,
// apps/simulation/src/economy-network/). The server only sends a town's links once a Nexus stands, so the build
// preview works them out from the player's own land.
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import type { Tile } from "../client-types.js";

const settledLand = (tile: Tile | undefined, ownerId: string): tile is Tile =>
  tile?.ownerId === ownerId && tile.ownershipState === "SETTLED" && tile.terrain === "LAND";

/** A Settlement carries links through it but is not a town of the network. */
const isLinkedTown = (tile: Tile): boolean => Boolean(tile.town && tile.town.populationTier !== "SETTLEMENT");

const neighbours = (tiles: ReadonlyMap<string, Tile>, tile: Tile, ownerId: string): Tile[] => {
  const out: Tile[] = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const next = tiles.get(`${wrapX(tile.x + dx, WORLD_WIDTH)},${wrapY(tile.y + dy, WORLD_HEIGHT)}`);
      if (settledLand(next, ownerId)) out.push(next);
    }
  }
  return out;
};

/** The towns `town` is linked to over its owner's garrisoned land. A road ends at the first town it meets: no link runs through one. */
export const linkedTowns = (tiles: ReadonlyMap<string, Tile>, town: Tile): Tile[] => {
  const ownerId = town.ownerId;
  if (!ownerId) return [];
  const linked = new Set<Tile>();
  const seen = new Set<Tile>([town]);
  const queue: Tile[] = [town];
  for (let at = 0; at < queue.length; at += 1) {
    for (const next of neighbours(tiles, queue[at]!, ownerId)) {
      if (seen.has(next)) continue;
      seen.add(next);
      if (isLinkedTown(next)) linked.add(next);
      else queue.push(next);
    }
  }
  return [...linked];
};
