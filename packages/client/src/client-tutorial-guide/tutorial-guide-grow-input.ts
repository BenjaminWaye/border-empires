// Guide input for the "Grow your town" path (tutorial-guide-paths.ts): where
// to Expand To several tiles at once, which plots around the player's town to
// Garrison, whether a Farm Plot stands there, and whether the player has
// looked at the town's growth.
//
// Only the player's own land and tiles they already know are read. The town
// is the nearest garrisoned Town or bigger (the guide's build targets, nearest
// home first): a landing Settlement has no support ring yet.

import { supportRingCandidates, supportRingRadiusForTier, tileKey, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import { isFarmPlotTile } from "./tutorial-guide-farm-plot.js";

type Point = { x: number; y: number };

/** How far past the border the Expand To target sits, so one order claims several tiles. */
export const GUIDE_GROW_EXPAND_DISTANCE = 3;
const MAX_TARGETS = 3;

export type GuideGrow = {
  /** The town to grow: the nearest garrisoned Town or bigger. */
  town?: Point;
  /** Neutral land GUIDE_GROW_EXPAND_DISTANCE tiles past the border, over known neutral land. */
  expandTargets: ReadonlyArray<Point>;
  /** An Expand To route claiming at least two tiles is queued. */
  expandQueued: boolean;
  /** The town's support plots that are the player's frontier, with no garrison under way: tap and Garrison. */
  garrisonTargets: ReadonlyArray<Point>;
  /** The town's support plots nobody holds yet: Expand To them first. */
  claimTargets: ReadonlyArray<Point>;
  /** At least one of the town's support plots is garrisoned (or being garrisoned). */
  ringGarrisoned: boolean;
  /** A Farm Plot (or its Hydrogarden upgrade) stands on one of the town's plots, built or building. */
  farmPlotOwned: boolean;
  /** The town's tile is selected (its tile menu shows growth) or a town screen is open. */
  townViewed: boolean;
};

export type GuideGrowState = Pick<ClientState, "tiles" | "tilesRevision" | "chunkFullCount" | "me" | "homeTile" | "waypoint" | "developmentQueue" | "selected">;

const wrap = (value: number, size: number): number => ((value % size) + size) % size;
const at = (tiles: ReadonlyMap<string, Tile>, x: number, y: number): Tile | undefined => tiles.get(tileKey(wrap(x, WORLD_WIDTH), wrap(y, WORLD_HEIGHT)));

const STRAIGHT = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;

const isNeutralLand = (tile: Tile | undefined): tile is Tile => tile !== undefined && tile.terrain === "LAND" && !tile.ownerId && !tile.town && !tile.dockId;

const touchesOwn = (tiles: ReadonlyMap<string, Tile>, tile: Tile, me: string): boolean => {
  for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) if (at(tiles, tile.x + dx, tile.y + dy)?.ownerId === me) return true;
  return false;
};

const byDistanceFrom = (home: Point | undefined) => (a: Point, b: Point): number =>
  home ? Math.abs(a.x - home.x) + Math.abs(a.y - home.y) - (Math.abs(b.x - home.x) + Math.abs(b.y - home.y)) : 0;

/**
 * Neutral land a straight line of GUIDE_GROW_EXPAND_DISTANCE known neutral land tiles out from the player's
 * land, touching none of it: Expand To there walks the border out and claims every tile on the way.
 */
export const guideGrowExpandTargets = (tiles: ReadonlyMap<string, Tile>, me: string, home: Point | undefined): Point[] => {
  const found = new Map<string, Point>();
  for (const tile of tiles.values()) {
    if (tile.ownerId !== me || tile.terrain !== "LAND") continue;
    for (const [dx, dy] of STRAIGHT) {
      let clear = true;
      for (let step = 1; step < GUIDE_GROW_EXPAND_DISTANCE && clear; step += 1) clear = isNeutralLand(at(tiles, tile.x + dx * step, tile.y + dy * step));
      const target = at(tiles, tile.x + dx * GUIDE_GROW_EXPAND_DISTANCE, tile.y + dy * GUIDE_GROW_EXPAND_DISTANCE);
      if (!clear || !isNeutralLand(target) || target.fogged || touchesOwn(tiles, target, me)) continue;
      found.set(tileKey(target.x, target.y), { x: target.x, y: target.y });
    }
  }
  return [...found.values()].sort(byDistanceFrom(home)).slice(0, MAX_TARGETS);
};

/** Tile keys with a garrison under way or queued. */
const garrisonsUnderway = (state: GuideGrowState): Set<string> => {
  const keys = new Set<string>();
  for (const entry of state.developmentQueue) if (entry.kind === "SETTLE") keys.add(entry.tileKey);
  return keys;
};

type RingScan = Pick<GuideGrow, "garrisonTargets" | "claimTargets" | "ringGarrisoned" | "farmPlotOwned">;

const scanRing = (state: GuideGrowState, town: Tile): RingScan => {
  const tier = town.town?.populationTier ?? "TOWN";
  const queued = garrisonsUnderway(state);
  const garrisonTargets: Point[] = [];
  const claimTargets: Point[] = [];
  let ringGarrisoned = false;
  let farmPlotOwned = false;
  for (const { tile } of supportRingCandidates(state.tiles, town.x, town.y, supportRingRadiusForTier(tier))) {
    if (tile.town || tile.terrain !== "LAND") continue;
    if (tile.ownerId && tile.ownerId !== state.me) continue;
    const assigned = assignedTownForSupportTile(state.tiles, tile, state.me);
    if (assigned && (assigned.x !== town.x || assigned.y !== town.y)) continue;
    if (!tile.ownerId) {
      claimTargets.push({ x: tile.x, y: tile.y });
      continue;
    }
    if (isFarmPlotTile(tile)) farmPlotOwned = true;
    const garrisoning = tile.optimisticPending === "settle" || queued.has(tileKey(tile.x, tile.y));
    if (tile.ownershipState === "SETTLED" || garrisoning) ringGarrisoned = true;
    else if (tile.ownershipState === "FRONTIER") garrisonTargets.push({ x: tile.x, y: tile.y });
  }
  return { garrisonTargets: garrisonTargets.slice(0, MAX_TARGETS), claimTargets: claimTargets.slice(0, MAX_TARGETS), ringGarrisoned, farmPlotOwned };
};

const NO_RING: RingScan = { garrisonTargets: [], claimTargets: [], ringGarrisoned: false, farmPlotOwned: false };

/** Nothing to point at and nothing done: no town, no targets. */
export const EMPTY_GUIDE_GROW: GuideGrow = { expandTargets: [], expandQueued: false, ...NO_RING, townViewed: false };

// The expand scan walks every own tile, so it is cached per tiles revision and chunk load.
let expandCache: { revision: number; chunks: number; me: string; value: Point[] } | undefined;

const expandTargetsOf = (state: GuideGrowState): Point[] => {
  if (!expandCache || expandCache.revision !== state.tilesRevision || expandCache.chunks !== state.chunkFullCount || expandCache.me !== state.me) {
    expandCache = { revision: state.tilesRevision, chunks: state.chunkFullCount, me: state.me, value: guideGrowExpandTargets(state.tiles, state.me, state.homeTile) };
  }
  return expandCache.value;
};

/**
 * `towns`: the player's garrisoned Towns and bigger, nearest home first. `townScreenOpen`: a HUD v2 town or
 * Towns screen is up.
 */
export const guideGrowOf = (state: GuideGrowState, towns: ReadonlyArray<Point>, townScreenOpen: boolean): GuideGrow => {
  const first = towns[0];
  const town = first ? state.tiles.get(tileKey(first.x, first.y)) : undefined;
  const selected = state.selected;
  const selectedTown = selected ? towns.some((t) => t.x === selected.x && t.y === selected.y) : false;
  return {
    ...(first ? { town: first } : {}),
    expandTargets: expandTargetsOf(state),
    expandQueued: state.waypoint.some((entry) => entry.plan.expandCount >= 2),
    ...(town ? scanRing(state, town) : NO_RING),
    townViewed: selectedTown || (townScreenOpen && towns.length > 0)
  };
};

/** Test-only: drops the expand-target cache. */
export const resetGuideGrowForTests = (): void => {
  expandCache = undefined;
};
