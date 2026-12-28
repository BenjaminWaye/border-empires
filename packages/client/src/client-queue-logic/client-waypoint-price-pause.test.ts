// @vitest-environment happy-dom
// Fast playtest run 2 (2026-12-28, pt-explorer): "Nobody told me the route had changed or asked me."
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState, type ClientState } from "../client-state/client-state.js";
import type { Tile, TileMenuView } from "../client-types.js";
import { approveWaypointAttack } from "../client-waypoint-attack-approval/client-waypoint-approve-action.js";
import { injectWaypointActions } from "../client-waypoint-menu-actions/client-waypoint-menu-actions.js";
import { persistWaypointQueueForPlayer, restorePersistedWaypointQueueForPlayer, waypointEnqueueFor } from "../client-waypoint-planner/client-waypoint-persistence.js";
import { planWaypoint } from "../client-waypoint-planner/client-waypoint-planner.js";
import { topUpFromWaypoint } from "./client-queue-logic.js";
import { waypointPriceJumped } from "./client-waypoint-price-pause.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const TARGET = { x: 26, y: 20 };

/** Ours at (20, 20), five open tiles east to the target, and a long way round by the south. */
const world = (): ClientState => {
  const state = createInitialState();
  Object.assign(state, { me: "me", manpower: 10_000, gold: 10_000 });
  const reach = new Set<string>();
  const put = (x: number, y: number, terrain: "LAND" | "SEA", ownerId?: string): void => {
    state.tiles.set(keyFor(x, y), { x, y, terrain, ...(ownerId ? { ownerId, ownershipState: "SETTLED" } : {}) } as Tile);
    if (terrain === "LAND") reach.add(keyFor(x, y));
  };
  for (let x = 14; x <= 32; x += 1) for (let y = 14; y <= 44; y += 1) put(x, y, "SEA");
  for (let x = 21; x <= 26; x += 1) put(x, 20, "LAND");
  for (let y = 21; y <= 38; y += 1) { put(20, y, "LAND"); put(26, y, "LAND"); }
  for (let x = 20; x <= 26; x += 1) put(x, 39, "LAND");
  put(20, 20, "LAND", "me");
  state.serverReach = reach;
  state.serverReachRevision = 1;
  const plan = planWaypoint(TARGET, { state, keyFor, isInReach: () => true });
  state.waypoint = [{ target: TARGET, plan, quotedManpower: plan.totalManpower, plannedAt: 5 }];
  return state;
};
/** The drone shows the straight way is sea. */
const flood = (state: ClientState): void => { state.tiles.set(keyFor(23, 20), { x: 23, y: 20, terrain: "SEA" } as Tile); };
const tick = (state: ClientState, feed = vi.fn()) => { topUpFromWaypoint(state, keyFor, feed, () => true); return feed; };

beforeEach(() => {
  const storage = new Map<string, string>();
  const stub = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) };
  vi.stubGlobal("localStorage", stub);
  vi.stubGlobal("sessionStorage", stub);
});
afterEach(() => vi.unstubAllGlobals());

describe("Expand To keeps to the price agreed", () => {
  it("walks the route it was approved for", () => {
    const state = world();
    tick(state);
    expect(state.actionQueue).toHaveLength(1);
    expect(state.waypoint[0]!.pausedForPrice).toBe(false);
  });

  it("claims nothing and asks once when the way turns out far longer, and walks none of it while away", () => {
    const state = world();
    const quoted = state.waypoint[0]!.quotedManpower!;
    flood(state);
    const feed = tick(state);
    tick(state, feed);
    expect(state.actionQueue).toEqual([]);
    expect(feed).toHaveBeenCalledTimes(1);
    expect(feed).toHaveBeenCalledWith(expect.stringContaining(`not ${quoted}. Approve or cancel it on its tile.`), "info", "warn");
    expect(waypointEnqueueFor(state.waypoint[0]!, state).steps).toEqual([]);
    const view = { actions: [], tabs: [] } as unknown as TileMenuView;
    injectWaypointActions(view, { ...TARGET, terrain: "LAND" } as Tile, state);
    expect(view.actions.slice(0, 2).map((action) => action.label)).toEqual(["Approve new route", "Cancel Waypoint"]);
  });

  it("goes the long way once approved", () => {
    const state = world();
    flood(state);
    tick(state);
    approveWaypointAttack(TARGET, { state, keyFor, pushFeed: () => {}, processActionQueue: () => { tick(state); return true; }, renderHud: () => {}, sendGameMessage: () => true });
    expect(state.actionQueue).toHaveLength(1);
    expect(state.waypoint[0]!.pausedForPrice).toBe(false);
  });

  it("still asks after a reload", () => {
    const state = world();
    persistWaypointQueueForPlayer("me", state.waypoint);
    flood(state);
    state.waypoint = restorePersistedWaypointQueueForPlayer("me", { state, keyFor });
    tick(state);
    expect(state.actionQueue).toEqual([]);
    expect(state.waypoint[0]!.pausedForPrice).toBe(true);
  });

  it("lets a small detour through", () => {
    expect(waypointPriceJumped(60, 150)).toBe(false);
    expect(waypointPriceJumped(890, 1_100)).toBe(false);
    expect(waypointPriceJumped(890, 2_885)).toBe(true);
  });
});
