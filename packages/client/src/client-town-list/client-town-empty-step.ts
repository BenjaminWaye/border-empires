// The Towns screen's next step when you hold no town (Playtest Run 7, 18 Dec: strategist and oldphone sat at
// 0 towns with idle manpower, saw only "No towns yet" and quit). Towns are only ever acquired, never founded
// (docs/game-mechanics.md §2): Expand To a neutral town then Garrison it, or attack one the Insurgents hold.
//
// Order: a neutral town first, since Expand To can't be lost, while a failed attack hands the launch tile to the
// defender and a House with no town may hold only a few tiles. A neutral town is priced by the waypoint planner the
// tile menu's Expand To uses (client-tile-action-neutral.ts) plus the Garrison after it. Only with no neutral town
// reachable is an Insurgent town offered, and only when the tile menu's own Launch Attack is enabled for it
// (bordering land or a linked dock: `attackAction`), with that menu's win chance and cost. With neither, the nearest
// unexplored ground (its menu has Explore); a landless House is pointed at Redeploy (client-landing-wait.ts).
//
// Cost: each scan runs a few bounded path searches, so it is redone at most every SCAN_INTERVAL_MS, or at once when
// your land count or landless state changes; the attack's win chance and the shortfalls are read fresh each render.
import { SETTLE_COST, WORLD_HEIGHT, WORLD_WIDTH, tileKey, wrapX, wrapY } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townIdentityForTile } from "../client-town-identity.js";
import { authoritativeIsInReach } from "../client-reach-authoritative/client-reach-authoritative.js";
import { planWaypoint } from "../client-waypoint-planner/client-waypoint-planner.js";

/** Nearest towns path-searched per scan. */
export const EMPTY_TOWNS_PLAN_CANDIDATES = 6;
/** Search node budget per town (the tile menu's own Expand To uses 200,000): a town further than this is skipped. */
export const EMPTY_TOWNS_SEARCH_BUDGET = 20_000;
export const EMPTY_TOWNS_SCAN_INTERVAL_MS = 10_000;
/** Own tiles sampled for "nearest to your land": a stride over them keeps the distance pass bounded. */
const OWN_TILE_SAMPLE = 64;

export type EmptyTownsStep =
  | {
      kind: "expand";
      x: number;
      y: number;
      name: string;
      expandManpower: number;
      expandGold: number;
      garrisonManpower: number;
      garrisonGold: number;
      /** Still missing at today's stock for Expand To plus Garrison; 0 when covered. */
      manpowerShort: number;
      goldShort: number;
    }
  | { kind: "attack"; x: number; y: number; name: string; winChance?: string; cost?: string }
  | { kind: "redeploy" }
  | { kind: "explore"; x: number; y: number };

/** The tile menu's Launch Attack for a tile: undefined when it is not offered or is greyed out. */
export type EmptyTownsAttackAction = (tile: Tile) => { detail?: string; cost?: string } | undefined;

export type EmptyTownsDeps = {
  attackAction?: EmptyTownsAttackAction;
  /** Asks the server for the attack preview (win chance), as opening the town's menu would. */
  requestAttackPreview?: (tile: Tile) => void;
  now?: number;
};

/** Scans, path searches run, and searches that hit their budget (a town possibly reachable but skipped). */
export const emptyTownsSearchStats = { scans: 0, searches: 0, capped: 0 };

type Found =
  | { kind: "expand"; x: number; y: number; name: string; expandManpower: number; expandGold: number }
  | { kind: "attack"; x: number; y: number; name: string }
  | { kind: "redeploy" }
  | { kind: "explore"; x: number; y: number }
  | undefined;

let cache: { key: string; at: number; found: Found } | undefined;

export const resetEmptyTownsStepCacheForTests = (): void => {
  cache = undefined;
  emptyTownsSearchStats.scans = 0;
  emptyTownsSearchStats.searches = 0;
  emptyTownsSearchStats.capped = 0;
};

const isInsurgent = (ownerId: string | undefined): boolean => Boolean(ownerId?.startsWith("barbarian"));
const gap = (a: number, b: number, size: number): number => Math.min(Math.abs(a - b), size - Math.abs(a - b));
const townName = (tile: Tile): string => townIdentityForTile(tile)?.name ?? `Town ${tile.x}, ${tile.y}`;

/** Wrapped Manhattan distance to the nearest sampled tile of your land. */
const distanceToLand = (own: ReadonlyArray<{ x: number; y: number }>) => (t: { x: number; y: number }): number => {
  let best = Number.POSITIVE_INFINITY;
  for (const o of own) best = Math.min(best, gap(t.x, o.x, WORLD_WIDTH) + gap(t.y, o.y, WORLD_HEIGHT));
  return best;
};

const sampleOwnTiles = (state: ClientState): Array<{ x: number; y: number }> => {
  const own: Array<{ x: number; y: number }> = [];
  for (const tile of state.tiles.values()) if (tile.ownerId === state.me) own.push(tile);
  if (own.length <= OWN_TILE_SAMPLE) return own;
  const stride = own.length / OWN_TILE_SAMPLE;
  return Array.from({ length: OWN_TILE_SAMPLE }, (_, i) => own[Math.floor(i * stride)]!);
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

const scan = (state: ClientState, deps: EmptyTownsDeps): Found => {
  emptyTownsSearchStats.scans += 1;
  if (state.houseLandless === true) return { kind: "redeploy" };
  const own = sampleOwnTiles(state);
  if (own.length === 0) return undefined;
  const distance = distanceToLand(own);
  const neutral: Tile[] = [];
  const insurgent: Tile[] = [];
  for (const tile of state.tiles.values()) {
    if (tile.terrain !== "LAND" || !townIdentityForTile(tile)) continue;
    // Remembered (fogged) towns count: Expand To works on them. An attack needs a live view of the target.
    if (!tile.ownerId) neutral.push(tile);
    else if (isInsurgent(tile.ownerId) && !tile.fogged) insurgent.push(tile);
  }
  const byDistance = (a: Tile, b: Tile): number => distance(a) - distance(b);
  const keyFor = (x: number, y: number): string => tileKey(x, y);
  const isInReach = authoritativeIsInReach(state, keyFor);
  let best: Extract<Found, { kind: "expand" }> | undefined;
  for (const tile of neutral.sort(byDistance).slice(0, EMPTY_TOWNS_PLAN_CANDIDATES)) {
    emptyTownsSearchStats.searches += 1;
    const plan = planWaypoint({ x: tile.x, y: tile.y }, { state, keyFor, isInReach, maxExpanded: EMPTY_TOWNS_SEARCH_BUDGET });
    if (plan.searchCapped) emptyTownsSearchStats.capped += 1;
    if (!plan.reachable) continue;
    if (best && (plan.totalManpower > best.expandManpower || (plan.totalManpower === best.expandManpower && plan.totalGold >= best.expandGold))) continue;
    best = { kind: "expand", x: tile.x, y: tile.y, name: townName(tile), expandManpower: plan.totalManpower, expandGold: plan.totalGold };
  }
  if (best) return best;
  const attackable = insurgent.sort(byDistance).slice(0, EMPTY_TOWNS_PLAN_CANDIDATES).find((tile) => deps.attackAction?.(tile));
  if (attackable) {
    deps.requestAttackPreview?.(attackable);
    return { kind: "attack", x: attackable.x, y: attackable.y, name: townName(attackable) };
  }
  const explore = nearestUnexplored(state, distance);
  return explore ? { kind: "explore", ...explore } : undefined;
};

/** The step for a player with no town, or undefined when there is nothing to point at. */
export const emptyTownsStep = (state: ClientState, deps: EmptyTownsDeps = {}, rescanned = false): EmptyTownsStep | undefined => {
  const now = deps.now ?? Date.now();
  const key = `${state.me}|${state.ownedT ?? ""}|${state.houseLandless === true}`;
  if (!cache || cache.key !== key || now - cache.at >= EMPTY_TOWNS_SCAN_INTERVAL_MS) cache = { key, at: now, found: scan(state, deps) };
  const found = cache.found;
  if (found?.kind === "expand") {
    const manpower = found.expandManpower + state.settleManpowerCost;
    const gold = found.expandGold + SETTLE_COST;
    return {
      ...found,
      garrisonManpower: state.settleManpowerCost,
      garrisonGold: SETTLE_COST,
      manpowerShort: Math.max(0, Math.ceil(manpower - state.manpower)),
      goldShort: Math.max(0, Math.ceil(gold - state.gold))
    };
  }
  if (found?.kind === "attack") {
    // Read fresh: the win chance arrives with the preview, and the attack can stop being available.
    const tile = state.tiles.get(tileKey(found.x, found.y));
    const attack = tile ? deps.attackAction?.(tile) : undefined;
    if (!attack) {
      // No longer offered (the town fell, or your bordering tile did): look again now, once.
      cache = undefined;
      return rescanned ? undefined : emptyTownsStep(state, deps, true);
    }
    return { ...found, ...(attack.detail ? { winChance: attack.detail } : {}), ...(attack.cost ? { cost: attack.cost } : {}) };
  }
  return found;
};
