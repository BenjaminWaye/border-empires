// Ranked Worldbreaker Shot targets, so the targeting card can step through the
// shots worth taking instead of leaving the player to hunt the map for them
// (playtest 2026-12-19). Each valid aim point is scored by what its 3x3 crater
// would do, following apps/simulation/src/sovereign-siege-engine-strike/worldbreaker-blast.ts:
// every building in it is destroyed and every town loses SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS
// people (destroyed if that empties it). Your own and allied tiles are spared, as on the server.
// Fogged tiles score on their last-known state.
import { SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS } from "@border-empires/game-domain";
import type { Tile } from "../client-types.js";

export type WorldbreakerTarget = {
  key: string;
  x: number;
  y: number;
  score: number;
  populationLost: number;
  townsDestroyed: number;
  buildingsDestroyed: number;
  /** The largest town the crater hits, to name the pick. */
  headline: string | undefined;
};

export type WorldbreakerRankDeps = {
  tiles: ReadonlyMap<string, Tile>;
  me: string;
  keyFor: (x: number, y: number) => string;
  wrapX: (x: number) => number;
  wrapY: (y: number) => number;
  isTileOwnedByAlly: (tile: Tile) => boolean;
};

/** How many picks the card steps through. */
export const WORLDBREAKER_TARGET_LIMIT = 20;

// A destroyed building or a wiped-out town counts like a million people, a monument like ten more:
// a crater full of buildings outranks a slightly bigger town, but a metropolis outranks a hamlet.
const BUILDING_WEIGHT = 1_000_000;
const TOWN_DESTROYED_WEIGHT = 1_000_000;
const MONUMENT_WEIGHT = 10_000_000;
const MONUMENT_TYPES = new Set(["SOVEREIGN_SIEGE_ENGINE", "IMPERIAL_EXCHANGE", "AEGIS_DOME", "ASTRAL_DOCK", "TITANIUM_LEVY"]);

const tileBuildings = (tile: Tile): { count: number; monuments: number } => {
  let count = 0;
  let monuments = 0;
  if (tile.economicStructure) {
    count += 1;
    if (MONUMENT_TYPES.has(tile.economicStructure.type)) monuments += 1;
  }
  if (tile.fort) count += 1;
  if (tile.observatory) count += 1;
  if (tile.siegeBattery) count += 1;
  return { count, monuments };
};

const scoreCrater = (cx: number, cy: number, deps: WorldbreakerRankDeps): Omit<WorldbreakerTarget, "key" | "x" | "y"> => {
  let populationLost = 0;
  let townsDestroyed = 0;
  let buildingsDestroyed = 0;
  let monuments = 0;
  let headline: { name: string; population: number } | undefined;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const tile = deps.tiles.get(deps.keyFor(deps.wrapX(cx + dx), deps.wrapY(cy + dy)));
      if (!tile?.ownerId || tile.ownerId === deps.me || deps.isTileOwnedByAlly(tile)) continue;
      const hit = tileBuildings(tile);
      buildingsDestroyed += hit.count;
      monuments += hit.monuments;
      const population = Math.max(0, tile.town?.population ?? 0);
      if (!tile.town) continue;
      const lost = Math.min(population, SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS);
      populationLost += lost;
      if (population <= SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS) townsDestroyed += 1;
      if (!headline || population > headline.population) headline = { name: tile.town.name ?? "a town", population };
    }
  }
  const score = populationLost + townsDestroyed * TOWN_DESTROYED_WEIGHT + buildingsDestroyed * BUILDING_WEIGHT + monuments * MONUMENT_WEIGHT;
  return { score, populationLost, townsDestroyed, buildingsDestroyed, headline: headline?.name };
};

const wrappedChebyshev = (a: WorldbreakerTarget, b: WorldbreakerTarget, width: number, height: number): number => {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(Math.min(dx, width - dx), Math.min(dy, height - dy));
};

/**
 * The best craters among the valid aim points, best first. Picks are at least 3 tiles apart so the
 * list steps between different targets rather than the eight aim points around one town.
 */
export const rankWorldbreakerTargets = (
  validTargets: Iterable<string>,
  deps: WorldbreakerRankDeps & { worldWidth: number; worldHeight: number }
): WorldbreakerTarget[] => {
  const scored: WorldbreakerTarget[] = [];
  for (const key of validTargets) {
    const tile = deps.tiles.get(key);
    if (!tile) continue;
    const crater = scoreCrater(tile.x, tile.y, deps);
    if (crater.score <= 0) continue;
    scored.push({ key, x: tile.x, y: tile.y, ...crater });
  }
  scored.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const picks: WorldbreakerTarget[] = [];
  for (const candidate of scored) {
    if (picks.length >= WORLDBREAKER_TARGET_LIMIT) break;
    if (picks.some((p) => wrappedChebyshev(p, candidate, deps.worldWidth, deps.worldHeight) < 3)) continue;
    picks.push(candidate);
  }
  return picks;
};

const compactPopulation = (n: number): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : n >= 1_000 ? `${Math.round(n / 1_000)}K` : `${n}`;

/** One line for the targeting card: "Aurispire · −5M pop · 1 town wiped out · 6 buildings". */
export const worldbreakerTargetSummary = (target: WorldbreakerTarget): string => {
  const parts: string[] = [];
  if (target.headline) parts.push(target.headline);
  if (target.populationLost > 0) parts.push(`−${compactPopulation(target.populationLost)} pop`);
  if (target.townsDestroyed > 0) parts.push(`${target.townsDestroyed} town${target.townsDestroyed === 1 ? "" : "s"} wiped out`);
  if (target.buildingsDestroyed > 0) parts.push(`${target.buildingsDestroyed} building${target.buildingsDestroyed === 1 ? "" : "s"}`);
  return parts.join(" · ");
};
