// When a march reaches its target. Players only ever read how long the regiments take to reach the flag ("here in
// 6s") and took it for the fight (six-player playtest 2026-12-29: Mark waited three minutes on it, Jay sent most of
// his manpower not knowing when it lands). The server walks a march tile by tile (runtime-muster-march.ts): each
// step is the walk from the flag to the tile before it (musterTransitMs) plus that tile's own claim or fight. An army of
// regiments takes its flag along onto every tile it takes, and regroups on those it won in battle (2026-12-31).
import { ARMY_OPEN_LAND_PACE, COMBAT_LOCK_MS, REGIMENT_REGROUP_MS, MUSTER_TRANSIT_MAX_TILES, MUSTER_TRANSIT_MS_PER_TILE, frontierClaimDurationMsAt } from "@border-empires/shared";
import { marchRoutePath } from "../client-march-attack-actions/client-march-route.js";
import { expandManpowerCostForTarget } from "../client-expand-price/client-expand-price.js";
import { marchClaimTiles } from "../client-march-attack-actions/client-march-claim-cost.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { marchManpowerWaitMs } from "./client-march-manpower-wait.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

type Point = { x: number; y: number };
export type MarchArrivalState = Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "dockPairs" | "activeAetherBridges" | "manpower" | "manpowerRegenPerMinute" | "nextManpowerBatchAmount" | "nextManpowerBatchAmountAt" | "expandPriceAnchors" | "expandDistanceCostMult">>;

/** Flags look for their next step once a second. */
const NEXT_STEP_MS = 1_000;

/** Until the march starts on the last tile of `path`, the target. Land already owned is walked at no cost of its own. */
export const marchPathMs = (path: readonly Point[], me: string, tileAt: (x: number, y: number) => Pick<Tile, "ownerId" | "ownershipState"> | undefined, regroups = flagsFillFromRegimentsOnly()): number => {
  let total = 0;
  let flagAt = -1;
  path.forEach((step, index) => {
    const walkMs = Math.min(MUSTER_TRANSIT_MAX_TILES, Math.max(1, index - flagAt - 1)) * MUSTER_TRANSIT_MS_PER_TILE;
    if (index === path.length - 1) {
      total += walkMs;
      return;
    }
    const tile = tileAt(step.x, step.y);
    if (tile?.ownerId === me) return;
    // Open land, a rival's too, is walked over without a stop, at twice the pace.
    const battle = tile?.ownerId !== undefined && tile.ownershipState !== "FRONTIER";
    const takeMs = tile?.ownerId ? COMBAT_LOCK_MS : frontierClaimDurationMsAt(step.x, step.y);
    total += walkMs + NEXT_STEP_MS + (regroups && !battle ? Math.round(takeMs * ARMY_OPEN_LAND_PACE) : takeMs);
    if (!regroups) return;
    flagAt = index;
    if (battle) total += REGIMENT_REGROUP_MS;
  });
  return total;
};

/** Undefined without a land route. */
export const marchArrivalMs = (state: MarchArrivalState, flag: Point, target: Point, nowMs = Date.now()): number | undefined => {
  const path = marchRoutePath({ me: state.me, tiles: state.tiles, dockPairs: state.dockPairs ?? [], activeAetherBridges: state.activeAetherBridges ?? [] }, flag, target, nowMs);
  return path && path.length > 0 ? marchPathMs(path, state.me, (x, y) => state.tiles.get(`${x},${y}`)) : undefined;
};

/** Follows an arrival time when nobody has seen part of the way: mountains there send the march round. */
export const UNEXPLORED_ON_THE_WAY = "unexplored land on the way";

/**
 * True when the march's way crosses land the player never saw. The route takes it for open ground, so its time and
 * tiles went up as the army met a ridge ("~8 min, 16 tiles", then "~8 min, 20 tiles" eight minutes on: six-player
 * playtest 2027-01-01, pt-predator).
 */
export const marchCrossesUnexplored = (state: MarchArrivalState, flag: Point, target: Point, nowMs = Date.now()): boolean =>
  marchRoutePath({ me: state.me, tiles: state.tiles, dockPairs: state.dockPairs ?? [], activeAetherBridges: state.activeAetherBridges ?? [] }, flag, target, nowMs)?.some(({ x, y }) => !state.tiles.has(`${x},${y}`)) ?? false;

/** The tile the march's last fight is launched from: the one before the target on its way. */
export const marchLaunchTile = (state: MarchArrivalState, flag: Point, target: Point, nowMs = Date.now()): Point | undefined => {
  const path = marchRoutePath({ me: state.me, tiles: state.tiles, dockPairs: state.dockPairs ?? [], activeAetherBridges: state.activeAetherBridges ?? [] }, flag, target, nowMs);
  return path?.length ? path[path.length - 2] ?? flag : undefined;
};

/** "~40s", "~4 min", "~1 h 10 min": rounded, since fights on the way can be lost and tried again. */
export const aboutTimeText = (ms: number): string => {
  const seconds = Math.max(5, Math.round(ms / 5_000) * 5);
  if (seconds < 90) return `~${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `~${minutes} min`;
  return `~${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
};

const CACHE_MS = 5_000;
let cached = new Map<string, { at: number; ms: number | undefined; claims: number; unexplored: boolean }>();

/** Ends the time when the pool can't pay for the land on the way, and when it could isn't known (six-player playtest 2026-12-30, Mark: "Reaches (20, 60) in ~2 min" with 7 manpower for 210 of land). It replaced the time at first, and then nobody could tell when the fight would be (the same round, Jay). */
export const MARCH_SHORT_OF_MANPOWER = " or more";
/** Ends a time that counts the wait for the refills that pay for the way. */
export const MARCH_WAITS_FOR_MANPOWER = ", waiting for manpower";

/** What the land still to claim on the way costs the pool; 0 while the prices are not known. */
const claimsCost = (state: MarchArrivalState, flag: Point, target: Point): number => {
  const { expandPriceAnchors, expandDistanceCostMult } = state;
  if (!expandPriceAnchors || expandDistanceCostMult === undefined) return 0;
  return marchClaimTiles(state, flag, target, (x, y) => `${x},${y}`).reduce((sum, tile) => sum + Math.ceil(expandManpowerCostForTarget({ expandPriceAnchors, expandDistanceCostMult }, tile)), 0);
};

/** The same for a march under way, for rows redrawn every second: the route is searched again every few seconds. */
export const marchArrivalText = (state: MarchArrivalState, flag: Point & { regroupUntil?: number | undefined }, target: Point, nowMs = Date.now()): string => {
  const key = `${flag.x},${flag.y}>${target.x},${target.y}`;
  let entry = cached.get(key);
  if (!entry || nowMs - entry.at >= CACHE_MS || nowMs < entry.at) {
    // Marches that ended leave with the entries nobody asked for lately.
    cached = new Map([...cached].filter(([, e]) => nowMs - e.at < CACHE_MS * 4));
    entry = { at: nowMs, ms: marchArrivalMs(state, flag, target, nowMs), claims: claimsCost(state, flag, target), unexplored: marchCrossesUnexplored(state, flag, target, nowMs) };
    cached.set(key, entry);
  }
  if (entry.ms === undefined) return "";
  const wait = marchManpowerWaitMs(state, entry.claims, nowMs);
  const about = aboutTimeText(entry.ms + Math.max(0, (flag.regroupUntil ?? 0) - nowMs) + (wait ?? 0));
  if (wait === undefined) return `${about}${MARCH_SHORT_OF_MANPOWER}`;
  if (wait > 0) return `${about}${MARCH_WAITS_FOR_MANPOWER}`;
  return entry.unexplored ? `${about}, ${UNEXPLORED_ON_THE_WAY}` : about;
};

type MarchingFlag = Point & { mode: string; targetX?: number | undefined; targetY?: number | undefined; regiments?: readonly unknown[] | undefined; regroupUntil?: number | undefined };

/** The arrival of a flag on the march. A flag of regiments with none on it goes nowhere until they come. */
export const flagArrivalText = (state: MarchArrivalState, flag: MarchingFlag, nowMs = Date.now()): string =>
  flag.mode !== "MARCH" || flag.targetX === undefined || flag.targetY === undefined || flag.regiments?.length === 0
    ? ""
    : marchArrivalText(state, flag, { x: flag.targetX, y: flag.targetY }, nowMs);

/** Adds the arrival to the marching flags of a list (tracker, Manpower panel). */
export const withMarchArrival = <T extends MarchingFlag>(state: MarchArrivalState, flags: readonly T[], nowMs = Date.now()): Array<T & { arrival?: string }> =>
  flags.map((flag) => {
    const arrival = flagArrivalText(state, flag, nowMs);
    return arrival ? { ...flag, arrival } : flag;
  });
