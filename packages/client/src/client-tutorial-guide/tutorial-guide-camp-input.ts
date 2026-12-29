// Guide input for the last chapter, "First battle" (owner decision 2026-11-28):
// the guide sends the scout drone to the nearest Insurgent camp, then walks the
// player through mustering, the odds, the attack and taking the camp.
//
// The camp the chapter is about is the server's camp lead (state.guideCampLead,
// the nearest live camp the player has never seen; its guided flight is free)
// while that tile is still fog, else the nearest live camp on the client's map
// near home. It is remembered per player, so the chapter can tell the camp
// fell to the player after the tile stops being a camp. The tile scan is cached
// per tiles revision, as the rest of the guide input is (tutorial-guide-input.ts).

import { REGIMENT_SIZE, tileKey, WORLD_HEIGHT, WORLD_WIDTH, wrappedChebyshevDistance, wrapX, wrapY } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { isPlanetaryDefenseCampTile } from "../client-planetary-defense-style.js";
import { expandManpowerCostForTarget } from "../client-expand-price/client-expand-price.js";
import { marchClaimTilesOnRoute } from "../client-march-attack-actions/client-march-claim-cost.js";
import { landIsExposed } from "../client-regiments/client-regiments-flag-exposed.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { marchRouteStepsFromTarget } from "../client-march-attack-actions/client-march-route.js";
import { marchStoppedFlagFor } from "../client-march-attack-actions/client-march-stopped.js";

type Point = { x: number; y: number };

/** How far from home (wrapped Chebyshev) a camp on the map counts: the simulation's camp lead search radius. */
export const GUIDE_CAMP_RANGE_TILES = 35;
const MAX_FLAG_TILES = 3;
const FLAG_TILES_CHECKED = 40;

export type GuideCamp = {
  /** The camp the chapter is about, if any. */
  target?: Point;
  /** The target is the server's lead and still fog: the chapter asks for the free drone flight. */
  inFog: boolean;
  /** The target camp is on the player's map (live, or remembered under fog). */
  sighted: boolean;
  /** The player holds the camp tile the chapter pointed at. */
  won: boolean;
  /** The camp touches the player's land: Launch Attack works; otherwise March Attack from a flag. */
  bordersMine: boolean;
  /** The camp tile is selected: its tile menu shows the attack odds. */
  selected: boolean;
  /** The player's flag-free land nearest the camp: where the first flag goes. */
  flagTiles: ReadonlyArray<Point>;
  /**
   * The player could march to the camp over land they know of (campLandRoute), and no march on it has stopped for
   * want of a route. Without it the chapter's march steps wait with NO_LAND_ROUTE_NOTE instead of repeating
   * "March Attack from your flag" (round 2, pt-oldphone).
   */
  landRoute: boolean;
  /**
   * Regiments on: the land on the way and one regiment cost more than the player can ever hold. The march steps wait
   * (six-player playtest 2026-12-29, pt-warlord: sent at a camp needing 1,865 manpower of land with room for 1,230).
   */
  tooDear?: true;
  /** One of the player's flags is already on its way to the camp. */
  marching: boolean;
};

export type GuideCampState = Pick<
  ClientState,
  "tiles" | "tilesRevision" | "chunkFullCount" | "me" | "homeTile" | "guideCampLead" | "discoveredTiles" | "selected" | "dockPairs" | "activeAetherBridges" | "manpowerCap" | "expandPriceAnchors" | "expandDistanceCostMult"
>;

/**
 * True when the player could march to `camp` over what they know: the march route flood (client-march-route.ts:
 * known sea and mountains block, unexplored ground counts as passable, dock links and live bridges cross) reaches
 * their own land, and no march on it has already stopped short. Only the player's knowledge is used.
 */
export const campLandRoute = (state: GuideCampState, camp: Point, nowMs = Date.now()): boolean => {
  if (marchStoppedFlagFor(state, camp, nowMs)) return false;
  let reached: number | undefined;
  marchRouteStepsFromTarget(state, camp, nowMs, undefined, {
    reached: (key, steps) => {
      const tile = state.tiles.get(key);
      if (reached === undefined && tile?.ownerId === state.me && tile.terrain === "LAND") reached = steps;
    },
    doneAtSteps: () => reached
  });
  return reached !== undefined;
};

/** True when the march on `camp` can be paid from a full pool: the land it claims from the player's nearest land, and one regiment. */
export const campAffordable = (state: GuideCampState, camp: Point): boolean => {
  if (!flagsFillFromRegimentsOnly() || state.manpowerCap <= 0) return true;
  const from = flagTilesToward(state.tiles.values(), state.me, camp)[0];
  if (!from) return true;
  const land = marchClaimTilesOnRoute(state, from, camp, tileKey).reduce((sum, tile) => sum + Math.ceil(expandManpowerCostForTarget(state, tile)), 0);
  return land + REGIMENT_SIZE <= state.manpowerCap;
};

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1]
] as const;

const distance = (a: Point, b: Point): number => wrappedChebyshevDistance(a.x, a.y, b.x, b.y);

/** Known camps checked for a land route, nearest first, before falling back to the nearest: each check is a flood. */
const LAND_ROUTE_CHECKS = 3;

/**
 * The live camp tile on the client's map nearest home, within GUIDE_CAMP_RANGE_TILES: the nearest of the first few
 * that `hasLandRoute` accepts, else the nearest.
 */
export const nearestKnownCamp = (tiles: Iterable<Tile>, home: Point | undefined, hasLandRoute: (camp: Point) => boolean = () => true): Point | undefined => {
  if (!home) return undefined;
  const camps: Array<{ x: number; y: number; d: number }> = [];
  for (const tile of tiles) {
    if (!isPlanetaryDefenseCampTile(tile)) continue;
    const d = distance(tile, home);
    if (d <= GUIDE_CAMP_RANGE_TILES) camps.push({ x: tile.x, y: tile.y, d });
  }
  camps.sort((a, b) => a.d - b.d || a.x - b.x || a.y - b.y);
  const routed = camps.slice(0, LAND_ROUTE_CHECKS).find((camp) => hasLandRoute(camp));
  const best = routed ?? camps[0];
  return best ? { x: best.x, y: best.y } : undefined;
};

/** The player's own land with no flag on it, nearest `camp` first; `exposed` land (an enemy beside it, no garrison) only when there is no other. */
export const flagTilesToward = (tiles: Iterable<Tile>, me: string, camp: Point, exposed: (tile: Tile) => boolean = () => false): Point[] => {
  const free: Array<Point & { d: number; tile: Tile }> = [];
  for (const tile of tiles) {
    if (tile.ownerId !== me || tile.terrain !== "LAND" || tile.muster || tile.optimisticPending) continue;
    free.push({ x: tile.x, y: tile.y, d: distance(tile, camp), tile });
  }
  free.sort((a, b) => a.d - b.d);
  // Only the nearest few are looked at: each look reads eight neighbours.
  const near = free.slice(0, FLAG_TILES_CHECKED);
  const safe = near.filter(({ tile }) => !exposed(tile));
  return (safe.length > 0 ? safe : near)
    .slice(0, MAX_FLAG_TILES)
    .map(({ x, y }) => ({ x, y }));
};

/** One of the player's flags marches on `camp`. */
export const flagMarchingOn = (tiles: Iterable<Tile>, me: string, camp: Point): boolean => {
  for (const { muster } of tiles) {
    if (muster?.ownerId === me && muster.mode === "MARCH" && muster.targetX === camp.x && muster.targetY === camp.y) return true;
  }
  return false;
};

const bordersMine = (tiles: ReadonlyMap<string, Tile>, camp: Point, me: string): boolean =>
  NEIGHBOURS.some(([dx, dy]) => tiles.get(tileKey(wrapX(camp.x + dx, WORLD_WIDTH), wrapY(camp.y + dy, WORLD_HEIGHT)))?.ownerId === me);

// The camp the chapter last pointed at, per player: it stays the target after it falls, so `won` can see it.
let remembered: { me: string; camp: Point } | undefined;
// Both scans walk every known tile: cached per tiles revision (and per target for the flag tiles).
let scanCache: {
  tiles: ReadonlyMap<string, Tile>; revision: number; chunks: number; me: string; known: Point | undefined;
  flags?: { key: string; tiles: Point[]; marching: boolean }; routes: Map<string, boolean>; affordable: Map<string, boolean>; cap: number;
} | undefined;

const freshScan = (state: GuideCampState): NonNullable<typeof scanCache> => {
  if (!scanCache || scanCache.tiles !== state.tiles || scanCache.revision !== state.tilesRevision || scanCache.chunks !== state.chunkFullCount || scanCache.me !== state.me || scanCache.cap !== state.manpowerCap) {
    const routes = new Map<string, boolean>();
    scanCache = { tiles: state.tiles, revision: state.tilesRevision, chunks: state.chunkFullCount, me: state.me, routes, affordable: new Map(), cap: state.manpowerCap, known: undefined };
    scanCache.known = nearestKnownCamp(state.tiles.values(), state.homeTile, (camp) => campWithinMeans(state, camp));
  }
  return scanCache;
};

/** campLandRoute, cached per tiles revision and camp (bounded by the camps in range). */
const landRouteOf = (state: GuideCampState, camp: Point): boolean => {
  const routes = scanCache?.routes;
  const key = tileKey(camp.x, camp.y);
  const hit = routes?.get(key);
  if (hit !== undefined) return hit;
  const result = campLandRoute(state, camp);
  routes?.set(key, result);
  return result;
};

/** The player can march there and pay for it; cached like the route it follows. */
const campWithinMeans = (state: GuideCampState, camp: Point): boolean => {
  if (!landRouteOf(state, camp)) return false;
  const key = tileKey(camp.x, camp.y);
  const hit = scanCache?.affordable.get(key);
  if (hit !== undefined) return hit;
  const result = campAffordable(state, camp);
  scanCache?.affordable.set(key, result);
  return result;
};

const flagsOf = (state: GuideCampState, camp: Point): { tiles: Point[]; marching: boolean } => {
  const scan = freshScan(state);
  const key = tileKey(camp.x, camp.y);
  if (scan.flags?.key !== key) {
    scan.flags = { key, tiles: flagTilesToward(state.tiles.values(), state.me, camp, (tile) => landIsExposed(state, tile)), marching: flagMarchingOn(state.tiles.values(), state.me, camp) };
  }
  return scan.flags;
};

const leadInFog = (state: GuideCampState): Point | undefined => {
  const lead = state.guideCampLead;
  if (!lead) return undefined;
  const key = tileKey(lead.x, lead.y);
  return state.discoveredTiles.has(key) || state.tiles.has(key) ? undefined : lead;
};

export const guideCampOf = (state: GuideCampState): GuideCamp => {
  if (remembered && remembered.me !== state.me) remembered = undefined;
  const fog = leadInFog(state);
  const rememberedTile = remembered ? state.tiles.get(tileKey(remembered.camp.x, remembered.camp.y)) : undefined;
  // Keep the camp already pointed at while it stands or has just become the player's; otherwise the nearest one.
  // A standing camp with no land route, or one the player could never pay for, gives way to a known camp that can be
  // marched on (a march on it stopped short), unless a flag is already on its way there.
  const scan = freshScan(state);
  const standing = remembered && (isPlanetaryDefenseCampTile(rememberedTile) || rememberedTile?.ownerId === state.me) ? remembered.camp : undefined;
  const switchTo = standing && rememberedTile?.ownerId !== state.me && scan.known && tileKey(scan.known.x, scan.known.y) !== tileKey(standing.x, standing.y) &&
    !campWithinMeans(state, standing) && campWithinMeans(state, scan.known) && !(landRouteOf(state, standing) && flagsOf(state, standing).marching) ? scan.known : undefined;
  const keep = switchTo ? undefined : standing;
  const target = switchTo ?? keep ?? fog ?? scan.known;
  if (!target) return { inFog: false, sighted: false, won: false, bordersMine: false, selected: false, flagTiles: [], landRoute: false, marching: false };
  remembered = { me: state.me, camp: target };
  const tile = state.tiles.get(tileKey(target.x, target.y));
  const won = tile?.ownerId === state.me;
  const marching = !won && flagsOf(state, target).marching;
  const tooDear = !won && !marching && isPlanetaryDefenseCampTile(tile) && landRouteOf(state, target) && !campWithinMeans(state, target);
  return {
    target,
    inFog: !keep && fog !== undefined,
    sighted: won || isPlanetaryDefenseCampTile(tile),
    won,
    bordersMine: bordersMine(state.tiles, target, state.me),
    selected: state.selected?.x === target.x && state.selected.y === target.y,
    flagTiles: won ? [] : flagsOf(state, target).tiles,
    marching,
    landRoute: won || landRouteOf(state, target),
    ...(tooDear ? { tooDear: true as const } : {})
  };
};

/** Test-only: forgets the remembered camp and the scan. */
export const resetGuideCampForTests = (): void => {
  remembered = undefined;
  scanCache = undefined;
};
