// Which way the nearest rival House lies, for a House's Regiments page and its marches (owner 2027-01-01: "build both").
// Three of six players trained armies and had nowhere to send them, with a rival 11 tiles over land that nobody had
// scouted yet (six-player playtest 2027-01-04). Names the House, the way and about how far, never the place: finding it
// is still the scouts' work. It also says from which tile of the border, and the way to that rival's nearest garrisoned
// town: drones flew out from the base and found sea, and a war was fought over sand with no town in sight (six-player
// playtest 2027-01-06, pt-predator and pt-warlord).
//
// Measured over land from the House's own border, as a march walks; with no rival that way, the nearest base as the
// crow flies, marked as across water. Cached per House for RIVAL_CACHE_MS, one entry per House asked about.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { compassDirection, WORLD_HEIGHT, WORLD_WIDTH, wrappedChebyshevDistance, type NearestRival } from "@border-empires/shared";
import { isHostileTileOwner } from "../runtime-player-factory.js";
import { isPlanetaryDefenseId } from "../scout-drone/scout-drone-worlds.js";

export const RIVAL_CACHE_MS = 5 * 60_000;
/** Tiles looked at over land at most (about 60 steps each way from one tile). */
const RIVAL_SEARCH_MAX_TILES = 15_000;

export type NearestRivalDeps = {
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly players: () => ReadonlyMap<string, DomainPlayer>;
  readonly territoryTileKeys: (playerId: string) => Iterable<string>;
  readonly afcTileKeys: (playerId: string) => Iterable<string>;
};

export type NearestRivals = {
  /** The House's nearest rival as last looked up, looked up again when that is too old. */
  readonly of: (player: DomainPlayer, nowMs: number) => NearestRival | undefined;
  /** Looks again when it is time; true when the answer changed. */
  readonly changed: (player: DomainPlayer, nowMs: number) => boolean;
};

const totals = { land: 0, water: 0, none: 0 };

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

export const findNearestRival = (deps: NearestRivalDeps, player: DomainPlayer): NearestRival | undefined => {
  const tiles = deps.tiles();
  const players = deps.players();
  const rival = (ownerId: string | undefined): DomainPlayer | undefined => {
    if (!ownerId || isPlanetaryDefenseId(ownerId) || !isHostileTileOwner(players, player.id, ownerId)) return undefined;
    const house = players.get(ownerId);
    return house?.knockOut === undefined ? house : undefined;
  };
  const named = (house: DomainPlayer, from: { x: number; y: number }, to: { x: number; y: number }, distance: number): NearestRival | undefined => {
    const direction = compassDirection(from, to, WORLD_WIDTH, WORLD_HEIGHT);
    return direction && { playerId: house.id, ...(house.name ? { name: house.name } : {}), direction, tiles: distance };
  };
  type Step = { x: number; y: number; start: { x: number; y: number }; steps: number };
  const queue: Step[] = [];
  const seen = new Set<number>();
  for (const key of deps.territoryTileKeys(player.id)) {
    const tile = tiles.get(key);
    if (!tile || tile.terrain !== "LAND") continue;
    seen.add(tile.y * WORLD_WIDTH + tile.x);
    queue.push({ x: tile.x, y: tile.y, start: tile, steps: 0 });
  }
  const own = queue.length;
  let found: { house: DomainPlayer; from: Step["start"]; rival: NearestRival } | undefined;
  for (let index = 0; index < queue.length && index < own + RIVAL_SEARCH_MAX_TILES; index += 1) {
    const at = queue[index]!;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const x = wrap(at.x + dx, WORLD_WIDTH);
        const y = wrap(at.y + dy, WORLD_HEIGHT);
        const id = y * WORLD_WIDTH + x;
        if (seen.has(id)) continue;
        seen.add(id);
        const tile = tiles.get(`${x},${y}`);
        if (tile?.terrain !== "LAND") continue;
        const house = rival(tile.ownerId);
        if (house && !found) {
          const nearest = named(house, at.start, tile, at.steps + 1);
          if (!nearest) return undefined;
          found = { house, from: at.start, rival: { ...nearest, from: { x: at.start.x, y: at.start.y } } };
        }
        // Past the first border only that House's land and nobody's is walked, for its nearest town.
        if (house && house.id !== found?.house.id) continue;
        if (found && house && tile.town && tile.ownershipState === "SETTLED") {
          const direction = compassDirection(found.from, tile, WORLD_WIDTH, WORLD_HEIGHT);
          return direction ? { ...found.rival, town: { direction, tiles: at.steps + 1 } } : found.rival;
        }
        queue.push({ x, y, start: at.start, steps: at.steps + 1 });
      }
    }
  }
  if (found) return found.rival;
  const baseOf = (playerId: string): DomainTileState | undefined => {
    for (const key of deps.afcTileKeys(playerId)) {
      const tile = tiles.get(key);
      if (tile) return tile;
    }
    return undefined;
  };
  const home = baseOf(player.id);
  if (!home) return undefined;
  let best: { house: DomainPlayer; base: DomainTileState; distance: number } | undefined;
  for (const id of players.keys()) {
    const house = rival(id);
    const base = house && baseOf(id);
    if (!house || !base) continue;
    const distance = wrappedChebyshevDistance(home.x, home.y, base.x, base.y);
    if (!best || distance < best.distance) best = { house, base, distance };
  }
  const across = best && named(best.house, home, best.base, best.distance);
  return across && { ...across, overWater: true };
};

const same = (a: NearestRival | undefined, b: NearestRival | undefined): boolean =>
  a?.playerId === b?.playerId && a?.direction === b?.direction && a?.tiles === b?.tiles && a?.overWater === b?.overWater && a?.from?.x === b?.from?.x && a?.from?.y === b?.from?.y && a?.town?.direction === b?.town?.direction && a?.town?.tiles === b?.town?.tiles;

export const createNearestRivals = (deps: NearestRivalDeps): NearestRivals => {
  const known = new Map<string, { at: number; rival: NearestRival | undefined }>();
  const look = (player: DomainPlayer, nowMs: number): boolean => {
    const before = known.get(player.id);
    if (before && nowMs - before.at < RIVAL_CACHE_MS) return false;
    const rival = findNearestRival(deps, player);
    totals[!rival ? "none" : rival.overWater ? "water" : "land"] += 1;
    known.set(player.id, { at: nowMs, rival });
    return before !== undefined && !same(before.rival, rival);
  };
  return {
    of: (player, nowMs) => {
      look(player, nowMs);
      return known.get(player.id)?.rival;
    },
    changed: look
  };
};

/** Lines for /metrics; monotonic across a runtime rebuild. */
export const renderNearestRivalPrometheusLines = (): string[] => [
  "# TYPE sim_regiment_nearest_rival_lookups_total counter",
  ...Object.entries(totals).map(([found, count]) => `sim_regiment_nearest_rival_lookups_total{found="${found}"} ${count}`)
];
