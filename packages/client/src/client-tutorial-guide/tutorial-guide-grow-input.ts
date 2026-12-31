// Guide input for the "Grow your town" path (tutorial-guide-paths.ts): where
// to Expand To several tiles at once, which plots around the player's town to
// Garrison, whether a Farm Plot stands there, and whether the player has
// looked at the town's growth.
//
// Only the player's own land and tiles they already know are read. The town
// is the nearest garrisoned Town or bigger (the guide's build targets, nearest
// home first): a landing Settlement has no support ring yet.

import { garrisonBlockedByReach, supportRingCandidates, supportRingRadiusForTier, tileKey, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import { isFarmPlotTile } from "./tutorial-guide-farm-plot.js";

type Point = { x: number; y: number };

/** How far past the border the Expand To target sits, so one order claims several tiles. */
export const GUIDE_GROW_EXPAND_DISTANCE = 3;
/** The distance tried when nothing is that far out: the fewest tiles that tick the step. */
const GUIDE_GROW_EXPAND_FALLBACK = 2;
const MAX_TARGETS = 3;

export type GuideGrow = {
  /** The town to grow: the nearest garrisoned Town or bigger. */
  town?: Point;
  /** Neutral land GUIDE_GROW_EXPAND_DISTANCE tiles past the border, over known neutral land. */
  expandTargets: ReadonlyArray<Point>;
  /** No land left to claim inside reach, only past it, where it can't be garrisoned. */
  reachClaimed: boolean;
  /** No free land touches the player's own, in reach or not: an island all theirs. The only way on is a dock. */
  noLandLeft: boolean;
  /** An Expand To route claiming at least two tiles is queued. */
  expandQueued: boolean;
  /**
   * Tiles the player's land grew by since the Expand To step came up (guideGrowLandShown), 0 before. Two 1-tile
   * Expand To orders count as well as one longer route: first-15 playtest round 3, two diaries' single-tile
   * Expand To orders never ticked the step, and with no 3-tile line of known land nothing was marked.
   */
  landGained: number;
  /**
   * The town's support plots that are the player's frontier, with no garrison under way, inside reach: tap and Garrison.
   * A plot beyond reach can't be garrisoned (first-15 playtest round 4: a "Beyond your reach" plot was marked), so it is
   * neither a target nor something the step waits on.
   */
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
 * land, touching none of it: Expand To there walks the border out and claims every tile on the way. Inside `reach`:
 * the guide marked a forest the order then warned "can't garrison it" about (fast playtest run 3, pt-grandparent).
 * With none that far, one tile nearer, which still ticks the step: with nothing marked there was no "Show me" either
 * (fast playtest run 6, pt-grandparent).
 */
export const guideGrowExpandTargets = (tiles: ReadonlyMap<string, Tile>, me: string, home: Point | undefined, reach?: ReadonlySet<string>): Point[] => {
  const usual = expandTargetsAt(tiles, me, home, reach, GUIDE_GROW_EXPAND_DISTANCE);
  return usual.length > 0 ? usual : expandTargetsAt(tiles, me, home, reach, GUIDE_GROW_EXPAND_FALLBACK);
};

const expandTargetsAt = (tiles: ReadonlyMap<string, Tile>, me: string, home: Point | undefined, reach: ReadonlySet<string> | undefined, distance: number): Point[] => {
  const found = new Map<string, Point>();
  for (const tile of tiles.values()) {
    if (tile.ownerId !== me || tile.terrain !== "LAND") continue;
    for (const [dx, dy] of STRAIGHT) {
      let clear = true;
      for (let step = 1; step < distance && clear; step += 1) clear = isNeutralLand(at(tiles, tile.x + dx * step, tile.y + dy * step));
      const target = at(tiles, tile.x + dx * distance, tile.y + dy * distance);
      if (!clear || !isNeutralLand(target) || target.fogged || touchesOwn(tiles, target, me)) continue;
      if (reach && !reach.has(tileKey(target.x, target.y))) continue;
      found.set(tileKey(target.x, target.y), { x: target.x, y: target.y });
    }
  }
  return [...found.values()].sort(byDistanceFrom(home)).slice(0, MAX_TARGETS);
};

/**
 * Free land beside the player's own, docks included, which no line of two or three reaches: still land to claim.
 * Without `reach`, wherever it lies.
 */
const besideTargets = (tiles: ReadonlyMap<string, Tile>, me: string, home: Point | undefined, reach?: ReadonlySet<string>): Point[] =>
  [...tiles.values()]
    .filter((tile) => tile.terrain === "LAND" && !tile.ownerId && !tile.town && !tile.fogged && (!reach || reach.has(tileKey(tile.x, tile.y))) && touchesOwn(tiles, tile, me))
    .sort(byDistanceFrom(home))
    .slice(0, MAX_TARGETS)
    .map(({ x, y }) => ({ x, y }));

/** Tile keys with a garrison under way or queued. */
const garrisonsUnderway = (state: GuideGrowState): Set<string> => {
  const keys = new Set<string>();
  for (const entry of state.developmentQueue) if (entry.kind === "SETTLE") keys.add(entry.tileKey);
  return keys;
};

type RingScan = Pick<GuideGrow, "garrisonTargets" | "claimTargets" | "ringGarrisoned" | "farmPlotOwned">;

const scanRing = (state: GuideGrowState, town: Tile, reach: ReadonlySet<string> | undefined): RingScan => {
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
    else if (tile.ownershipState === "FRONTIER" && (!reach || !garrisonBlockedByReach(tile, reach.has(tileKey(tile.x, tile.y))))) garrisonTargets.push({ x: tile.x, y: tile.y });
  }
  return { garrisonTargets: garrisonTargets.slice(0, MAX_TARGETS), claimTargets: claimTargets.slice(0, MAX_TARGETS), ringGarrisoned, farmPlotOwned };
};

const NO_RING: RingScan = { garrisonTargets: [], claimTargets: [], ringGarrisoned: false, farmPlotOwned: false };

/** Nothing to point at and nothing done: no town, no targets. */
export const EMPTY_GUIDE_GROW: GuideGrow = { expandTargets: [], reachClaimed: false, noLandLeft: false, expandQueued: false, landGained: 0, ...NO_RING, townViewed: false };

/** Land tiles the player holds, frontier included. */
export const ownLandCount = (tiles: ReadonlyMap<string, Tile>, me: string): number => {
  let count = 0;
  for (const tile of tiles.values()) if (tile.ownerId === me && tile.terrain === "LAND") count += 1;
  return count;
};

// Both scans walk every tile, so they are cached per tiles revision and chunk load.
let expandCache: { revision: number; chunks: number; me: string; reach: ReadonlySet<string> | undefined; value: Point[]; reachClaimed: boolean; noLandLeft: boolean; land: number } | undefined;

const expandScanOf = (state: GuideGrowState, reach?: ReadonlySet<string>): { value: Point[]; reachClaimed: boolean; noLandLeft: boolean; land: number } => {
  if (!expandCache || expandCache.revision !== state.tilesRevision || expandCache.chunks !== state.chunkFullCount || expandCache.me !== state.me || expandCache.reach !== reach) {
    const straight = guideGrowExpandTargets(state.tiles, state.me, state.homeTile, reach);
    const inReach = straight.length > 0 || !reach ? straight : besideTargets(state.tiles, state.me, state.homeTile, reach);
    const landBeside = inReach.length > 0 || besideTargets(state.tiles, state.me, state.homeTile).length > 0;
    expandCache = {
      revision: state.tilesRevision,
      chunks: state.chunkFullCount,
      me: state.me,
      reach,
      value: inReach,
      // The reach border arrives after the first tiles: an empty one says nothing yet. Free land beside yours says the
      // map is here; asking for a whole line of it left the step stuck on a narrow coast (fast playtest run 15, pt-grandparent).
      reachClaimed: inReach.length === 0 && reach !== undefined && reach.size > 0 && landBeside,
      noLandLeft: !landBeside,
      land: ownLandCount(state.tiles, state.me)
    };
  }
  return expandCache;
};

// The player's land when the Expand To step came up: landGained counts from it. Page memory only: after a
// reload the count starts again from the land then.
let landBaseline: { me: string; land: number } | undefined;

/** Each guide render: `shown` while the Expand To step is the one up. Takes the baseline the first frame it is. */
export const guideGrowLandShown = (state: GuideGrowState, shown: boolean): void => {
  if (!shown) {
    landBaseline = undefined;
    return;
  }
  if (landBaseline?.me !== state.me) landBaseline = { me: state.me, land: expandScanOf(state).land };
};

/**
 * `towns`: the player's garrisoned Towns and bigger, nearest home first. `townScreenOpen`: a HUD v2 town or
 * Towns screen is up. `reach`: the player's reach border; unset (tests), targets aren't reach-checked.
 */
export const guideGrowOf = (state: GuideGrowState, towns: ReadonlyArray<Point>, townScreenOpen: boolean, reach?: ReadonlySet<string>): GuideGrow => {
  const first = towns[0];
  const town = first ? state.tiles.get(tileKey(first.x, first.y)) : undefined;
  const selected = state.selected;
  const selectedTown = selected ? towns.some((t) => t.x === selected.x && t.y === selected.y) : false;
  return {
    ...(first ? { town: first } : {}),
    expandTargets: expandScanOf(state, reach).value,
    reachClaimed: expandScanOf(state, reach).reachClaimed,
    noLandLeft: expandScanOf(state, reach).noLandLeft,
    expandQueued: state.waypoint.some((entry) => entry.plan.expandCount >= 2),
    landGained: landBaseline?.me === state.me ? Math.max(0, expandScanOf(state, reach).land - landBaseline.land) : 0,
    ...(town ? scanRing(state, town, reach) : NO_RING),
    townViewed: selectedTown || (townScreenOpen && towns.length > 0)
  };
};

/** Test-only: drops the expand-target cache. */
export const resetGuideGrowForTests = (): void => {
  expandCache = undefined;
  landBaseline = undefined;
};
