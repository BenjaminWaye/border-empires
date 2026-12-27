// The Towns screen's next step when you hold no town (Playtest Run 7, 18 Dec: strategist and oldphone sat at
// 0 towns with idle manpower, saw only "No towns yet" and quit). Towns are only ever acquired, never founded
// (docs/game-mechanics.md §2). The step offers, in order:
//   1. the cheapest reachable neutral town: Expand To (priced by the waypoint planner the tile menu's Expand To
//      uses, client-tile-action-neutral.ts), then Garrison (the town plus its support ring, priced as the town's
//      own Garrison button prices it, client-town-ring-garrison.ts). Remembered (fogged) towns count: Expand To
//      works on them. A search that ran out of budget is not "unreachable": with nothing priced, the nearest such
//      town is shown without a price;
//   2. Explore, on the nearest unexplored ground beside what you know;
//   3. Redeploy, for a landless House (client-landing-wait.ts).
// Attacks are not suggested: a failed one hands the launch tile to the defender, and a House with no town may hold
// only a few tiles.
//
// Each scan runs up to EMPTY_TOWNS_PLAN_CANDIDATES full path searches, so it runs at most every
// EMPTY_TOWNS_SCAN_INTERVAL_MS; between scans the target is re-checked cheaply (still known, still neutral, you
// still hold land). A scan that finds none of your land (tiles not loaded yet) is not kept.
import { SETTLE_COST, WORLD_HEIGHT, WORLD_WIDTH, tileKey, wrapX, wrapY } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townIdentityForTile } from "../client-town-identity.js";
import { authoritativeIsInReach } from "../client-reach-authoritative/client-reach-authoritative.js";
import { planWaypoint } from "../client-waypoint-planner/client-waypoint-planner.js";
import { townRingGarrisonTiles } from "../client-town-ring-garrison/client-town-ring-garrison.js";

/** Nearest neutral towns path-searched per scan, each with the planner's full budget (as the tile menu's Expand To). */
export const EMPTY_TOWNS_PLAN_CANDIDATES = 3;
export const EMPTY_TOWNS_SCAN_INTERVAL_MS = 10_000;
/** Own tiles sampled for "nearest to your land": a stride over them keeps the distance pass bounded. */
const OWN_TILE_SAMPLE = 64;

export type EmptyTownsExpandPrice = {
  expandManpower: number;
  expandGold: number;
  /** Garrison of the town alone; up to (1 + ringTiles) times this with its support ring. */
  garrisonManpower: number;
  garrisonGold: number;
  ringTiles: number;
  /** Still missing at today's stock for Expand To plus the town's own Garrison; 0 when covered. */
  manpowerShort: number;
  goldShort: number;
};

export type EmptyTownsStep =
  | ({ kind: "expand"; x: number; y: number; name: string } & ({ priced: true } & EmptyTownsExpandPrice | { priced: false }))
  | { kind: "redeploy" }
  | { kind: "explore"; x: number; y: number };

type Found =
  | { kind: "expand"; x: number; y: number; name: string; plan?: { manpower: number; gold: number } }
  | { kind: "redeploy" }
  | { kind: "explore"; x: number; y: number };

let cache: { key: string; at: number; found: Found | undefined } | undefined;

export const resetEmptyTownsStepCacheForTests = (): void => {
  cache = undefined;
};

const gap = (a: number, b: number, size: number): number => Math.min(Math.abs(a - b), size - Math.abs(a - b));
export const townName = (tile: Tile): string => townIdentityForTile(tile)?.name ?? `Town ${tile.x}, ${tile.y}`;
/** A town you know of that nobody held when you last saw it (fogged ones included). */
export const isNeutralTown = (tile: Tile | undefined): tile is Tile => Boolean(tile && tile.terrain === "LAND" && !tile.ownerId && townIdentityForTile(tile));

export const sampleOwnTiles = (state: Pick<ClientState, "tiles" | "me">): Array<{ x: number; y: number }> => {
  const own: Array<{ x: number; y: number }> = [];
  for (const tile of state.tiles.values()) if (tile.ownerId === state.me) own.push(tile);
  if (own.length <= OWN_TILE_SAMPLE) return own;
  const stride = own.length / OWN_TILE_SAMPLE;
  return Array.from({ length: OWN_TILE_SAMPLE }, (_, i) => own[Math.floor(i * stride)]!);
};

/** Wrapped Manhattan distance to the nearest sampled tile of your land. */
export const distanceToLand = (own: ReadonlyArray<{ x: number; y: number }>) => (t: { x: number; y: number }): number => {
  let best = Number.POSITIVE_INFINITY;
  for (const o of own) best = Math.min(best, gap(t.x, o.x, WORLD_WIDTH) + gap(t.y, o.y, WORLD_HEIGHT));
  return best;
};

const nearestUnexplored = (state: ClientState, distance: (t: { x: number; y: number }) => number): { x: number; y: number } | undefined => {
  let best: { x: number; y: number; d: number } | undefined;
  for (const tile of state.tiles.values()) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = wrapX(tile.x + dx, WORLD_WIDTH);
      const y = wrapY(tile.y + dy, WORLD_HEIGHT);
      if (state.discoveredTiles.has(`${x},${y}`)) continue;
      const d = distance({ x, y });
      if (!best || d < best.d) best = { x, y, d };
    }
  }
  return best ? { x: best.x, y: best.y } : undefined;
};

/** Undefined when none of your land is loaded yet: the caller must not keep that. */
const scan = (state: ClientState): { found: Found | undefined } | undefined => {
  if (state.houseLandless === true) return { found: { kind: "redeploy" } };
  const own = sampleOwnTiles(state);
  if (own.length === 0) return undefined;
  const distance = distanceToLand(own);
  const towns = [...state.tiles.values()].filter(isNeutralTown).sort((a, b) => distance(a) - distance(b)).slice(0, EMPTY_TOWNS_PLAN_CANDIDATES);
  const keyFor = (x: number, y: number): string => tileKey(x, y);
  const isInReach = authoritativeIsInReach(state, keyFor);
  let best: Found | undefined;
  let nearestCapped: Tile | undefined;
  for (const tile of towns) {
    const plan = planWaypoint({ x: tile.x, y: tile.y }, { state, keyFor, isInReach });
    if (!plan.reachable) {
      // Out of budget is "don't know", not "unreachable".
      if (plan.searchCapped) nearestCapped ??= tile;
      continue;
    }
    if (best?.kind === "expand" && best.plan && (plan.totalManpower > best.plan.manpower || (plan.totalManpower === best.plan.manpower && plan.totalGold >= best.plan.gold))) continue;
    best = { kind: "expand", x: tile.x, y: tile.y, name: townName(tile), plan: { manpower: plan.totalManpower, gold: plan.totalGold } };
  }
  if (best) return { found: best };
  if (nearestCapped) return { found: { kind: "expand", x: nearestCapped.x, y: nearestCapped.y, name: townName(nearestCapped) } };
  const explore = nearestUnexplored(state, distance);
  return { found: explore ? { kind: "explore", ...explore } : undefined };
};

/** Cheap check that a kept answer still holds: the town is still known and neutral, and you still hold land. */
const stillValid = (state: ClientState, found: Found | undefined): boolean => {
  if (found?.kind === "redeploy") return state.houseLandless === true;
  if (state.houseLandless === true || state.ownedT === 0) return false;
  return found?.kind !== "expand" || isNeutralTown(state.tiles.get(tileKey(found.x, found.y)));
};

const priced = (state: ClientState, town: Tile | undefined, plan: { manpower: number; gold: number }): EmptyTownsExpandPrice => {
  const ringTiles = town ? townRingGarrisonTiles(state, town).length : 0;
  const manpower = plan.manpower + state.settleManpowerCost;
  const gold = plan.gold + SETTLE_COST;
  return {
    expandManpower: plan.manpower,
    expandGold: plan.gold,
    garrisonManpower: state.settleManpowerCost,
    garrisonGold: SETTLE_COST,
    ringTiles,
    manpowerShort: Math.max(0, Math.ceil(manpower - state.manpower)),
    goldShort: Math.max(0, Math.ceil(gold - state.gold))
  };
};

/** The step for a player with no town, or undefined when there is nothing to point at. */
export const emptyTownsStep = (state: ClientState, now: number = Date.now()): EmptyTownsStep | undefined => {
  const key = `${state.me}|${state.houseLandless === true}`;
  if (!cache || cache.key !== key || now - cache.at >= EMPTY_TOWNS_SCAN_INTERVAL_MS || !stillValid(state, cache.found)) {
    const result = scan(state);
    cache = result ? { key, at: now, found: result.found } : undefined;
  }
  const found = cache?.found;
  if (found?.kind !== "expand") return found;
  const { plan, ...where } = found;
  if (!plan) return { ...where, priced: false };
  return { ...where, priced: true, ...priced(state, state.tiles.get(tileKey(found.x, found.y)), plan) };
};
