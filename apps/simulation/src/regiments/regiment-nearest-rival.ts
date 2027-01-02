// Which way the nearest rival House lies, for a House's Regiments page and its marches (owner 2027-01-01: "build both").
// Three of six players trained armies and had nowhere to send them, with a rival 11 tiles over land that nobody had
// scouted yet (six-player playtest 2027-01-04). Names the House, the way and about how far, never the place: finding it
// is still the scouts' work. It also says from which tile of the border, and the way to that rival's nearest garrisoned
// town: drones flew out from the base and found sea, and a war was fought over sand with no town in sight (six-player
// playtest 2027-01-06, pt-predator and pt-warlord).
//
// Measured over land from the House's own border, as a march walks, and across water from a dock the House owns, as a
// march sails: three ready regiments had nobody to fight, with docks on three islands and a rival "across water"
// (round 19, pt-warlord). Past that first crossing any dock carries on, as it does for a march: that player was one
// unclaimed dock short. Only the first shore is told (`crossing`), which the House's own dock already shows. With no rival that way, the nearest base as the
// crow flies, marked as across water. Cached per House for RIVAL_CACHE_MS, one entry per House asked about; looked up
// again sooner when its land grew or shrank, since the border it is measured from moved ("29 tiles" and "Go to border"
// stayed at the start of a strip the player had just claimed; six-player playtest round 18, pt-predator).
//
// `toward` is a stage of the way there: empty land up to RIVAL_STAGE_TILES along the route (twice that while the pool pays for it), up to
// the rival's border but never on its land. An army can march into unexplored land, and nothing offered it: three players
// beat the one camp in reach and then had nobody to fight (round 18, pt-warlord, pt-predator).
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { compassDirection, EXPAND_MANPOWER_COST, WORLD_HEIGHT, WORLD_WIDTH, wrappedChebyshevDistance, type NearestRival } from "@border-empires/shared";
import { isHostileTileOwner } from "../runtime-player-factory.js";
import { isPlanetaryDefenseId } from "../scout-drone/scout-drone-worlds.js";

export const RIVAL_CACHE_MS = 5 * 60_000;
/** How soon it is looked up again once the House's land changed size. */
export const RIVAL_LAND_CHANGED_MS = 30_000;
export const RIVAL_STAGE_TILES = 12;
/**
 * As far as one march goes while the pool pays for the land: in stages of 12 a player ordered three, walked 35 tiles and
 * still saw no enemy, "when I felt led on" (round 20, pt-warlord). Below march range, for the way from home to the border.
 */
export const RIVAL_STAGE_TILES_MAX = 24;
/** Tiles looked at over land at most (about 60 steps each way from one tile). */
const RIVAL_SEARCH_MAX_TILES = 15_000;

export type NearestRivalDeps = {
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly players: () => ReadonlyMap<string, DomainPlayer>;
  readonly territoryTileKeys: (playerId: string) => Iterable<string>;
  readonly afcTileKeys: (playerId: string) => Iterable<string>;
  /** Where a dock's ships land (dockLanding.landingTileKeysByOriginDockKey). */
  readonly dockLandings?: (dockTileKey: string) => readonly string[] | undefined;
};

export type NearestRivals = {
  /** The House's nearest rival as last looked up, looked up again when that is too old. */
  readonly of: (player: DomainPlayer, nowMs: number) => NearestRival | undefined;
  /** Looks again when it is time; true when the answer changed. */
  readonly changed: (player: DomainPlayer, nowMs: number) => boolean;
};

const totals = { land: 0, dock: 0, water: 0, none: 0 };
let landChanged = 0;
let madePeace = 0;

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
  type Step = { x: number; y: number; start: { x: number; y: number }; steps: number; via?: Step; crossing?: { x: number; y: number } };
  /** The stage of the route that ends at `last`, the tile beside the rival. */
  // To the last empty tile: land shows one tile away, so an army that stopped two short of it arrived blind, four tiles
  // from a rival it was then offered no way to (round 22, pt-predator).
  const stageOf = (last: Step): { x: number; y: number } | undefined => {
    const paidFor = Math.floor(player.manpower / EXPAND_MANPOWER_COST);
    const furthest = Math.min(Math.max(RIVAL_STAGE_TILES, Math.min(RIVAL_STAGE_TILES_MAX, paidFor)), last.steps);
    for (let at: Step | undefined = last; at && at.steps > 0; at = at.via) {
      if (at.steps <= furthest && !tiles.get(`${at.x},${at.y}`)?.ownerId) return { x: at.x, y: at.y };
    }
    return undefined;
  };
  const queue: Step[] = [];
  const seen = new Set<number>();
  for (const key of deps.territoryTileKeys(player.id)) {
    const tile = tiles.get(key);
    if (!tile || tile.terrain !== "LAND") continue;
    seen.add(tile.y * WORLD_WIDTH + tile.x);
    queue.push({ x: tile.x, y: tile.y, start: tile, steps: 0 });
  }
  const own = queue.length;
  /** The tiles around one, and the shores its ships reach: from a dock of the House's own, or any past the first crossing. */
  const stepsFrom = (at: Step): Array<{ x: number; y: number; sailed: boolean }> => {
    const out: Array<{ x: number; y: number; sailed: boolean }> = [];
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) out.push({ x: wrap(at.x + dx, WORLD_WIDTH), y: wrap(at.y + dy, WORLD_HEIGHT), sailed: false });
    for (const key of ((at.steps === 0 || at.crossing) && deps.dockLandings?.(`${at.x},${at.y}`)) || []) {
      const shore = tiles.get(key);
      if (shore) out.push({ x: shore.x, y: shore.y, sailed: true });
    }
    return out;
  };
  let found: { house: DomainPlayer; from: Step["start"]; rival: NearestRival } | undefined;
  for (let index = 0; index < queue.length && index < own + RIVAL_SEARCH_MAX_TILES; index += 1) {
    const at = queue[index]!;
    for (const { x, y, sailed } of stepsFrom(at)) {
      const id = y * WORLD_WIDTH + x;
      if (seen.has(id)) continue;
      seen.add(id);
      const tile = tiles.get(`${x},${y}`);
      if (tile?.terrain !== "LAND") continue;
      const crossing = at.crossing ?? (sailed ? { x, y } : undefined);
      const house = rival(tile.ownerId);
      if (house && !found) {
        const nearest = named(house, at.start, tile, at.steps + 1);
        if (!nearest) return undefined;
        const toward = stageOf(at);
        found = { house, from: at.start, rival: { ...nearest, from: { x: at.start.x, y: at.start.y }, ...(toward ? { toward } : {}), ...(crossing ? { crossing } : {}) } };
      }
      // Past the first border only that House's land and nobody's is walked, for its nearest town.
      if (house && house.id !== found?.house.id) continue;
      if (found && house && tile.town && tile.ownershipState === "SETTLED") {
        const direction = compassDirection(found.from, tile, WORLD_WIDTH, WORLD_HEIGHT);
        return direction ? { ...found.rival, town: { direction, tiles: at.steps + 1 } } : found.rival;
      }
      queue.push({ x, y, start: at.start, steps: at.steps + 1, via: at, ...(crossing ? { crossing } : {}) });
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
  a?.playerId === b?.playerId && a?.direction === b?.direction && a?.tiles === b?.tiles && a?.overWater === b?.overWater && a?.from?.x === b?.from?.x && a?.from?.y === b?.from?.y && a?.town?.direction === b?.town?.direction && a?.town?.tiles === b?.town?.tiles && a?.toward?.x === b?.toward?.x && a?.toward?.y === b?.toward?.y && a?.crossing?.x === b?.crossing?.x && a?.crossing?.y === b?.crossing?.y;

export const createNearestRivals = (deps: NearestRivalDeps): NearestRivals => {
  const known = new Map<string, { at: number; landCheckedAt: number; land: number; rival: NearestRival | undefined }>();
  const landOf = (playerId: string): number => {
    let count = 0;
    for (const _key of deps.territoryTileKeys(playerId)) count += 1;
    return count;
  };
  const look = (player: DomainPlayer, nowMs: number): boolean => {
    const before = known.get(player.id);
    // A truce or a pact just made: the page went on offering a march on that House (round 20, pt-oldphone).
    const friendNow = before?.rival !== undefined && !isHostileTileOwner(deps.players(), player.id, before.rival.playerId);
    if (friendNow) madePeace += 1;
    if (before && !friendNow && nowMs - before.at < RIVAL_CACHE_MS) {
      if (nowMs - before.landCheckedAt < RIVAL_LAND_CHANGED_MS) return false;
      before.landCheckedAt = nowMs;
      if (landOf(player.id) === before.land) return false;
      landChanged += 1;
    }
    const rival = findNearestRival(deps, player);
    totals[!rival ? "none" : rival.overWater ? "water" : rival.crossing ? "dock" : "land"] += 1;
    known.set(player.id, { at: nowMs, landCheckedAt: nowMs, land: landOf(player.id), rival });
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
  ...Object.entries(totals).map(([found, count]) => `sim_regiment_nearest_rival_lookups_total{found="${found}"} ${count}`),
  "# TYPE sim_regiment_nearest_rival_land_changed_total counter",
  `sim_regiment_nearest_rival_land_changed_total ${landChanged}`,
  "# TYPE sim_regiment_nearest_rival_made_peace_total counter",
  `sim_regiment_nearest_rival_made_peace_total ${madePeace}`
];
