// @vitest-environment happy-dom
// Fast playtest run 2 (2026-12-28, pt-explorer): "Nobody told me the route had changed or asked me."
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState, type ClientState } from "../client-state/client-state.js";
import type { Tile, TileMenuView } from "../client-types.js";
import { approveWaypointAttack } from "../client-waypoint-attack-approval/client-waypoint-approve-action.js";
import { injectWaypointActions } from "../client-waypoint-menu-actions/client-waypoint-menu-actions.js";
import { persistWaypointQueueForPlayer, restorePersistedWaypointQueueForPlayer, waypointEnqueueFor, type ServerWaypointQueueWireEntry } from "../client-waypoint-planner/client-waypoint-persistence.js";
import { planWaypoint } from "../client-waypoint-planner/client-waypoint-planner.js";
import { waypointQueueStatus } from "../client-hud-v2/client-hud-v2-waypoint-status.js";
import { topUpFromWaypoint } from "./client-queue-logic.js";
import { routeChangeReason } from "./client-waypoint-route-change.js";
import { pauseWaypointForHigherPrice, waypointPriceJumped } from "./client-waypoint-price-pause.js";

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
    expect(feed).toHaveBeenCalledWith(expect.stringContaining(`is now ${state.waypoint[0]!.plan.steps.length} tiles and costs ${state.waypoint[0]!.plan.totalManpower} manpower, not ${quoted}. Approve or cancel it on its tile.`), "info", "warn");
    expect(waypointEnqueueFor(state.waypoint[0]!, state).steps).toEqual([]);
    const view = { actions: [], tabs: [] } as unknown as TileMenuView;
    injectWaypointActions(view, { ...TARGET, terrain: "LAND" } as Tile, state);
    expect(view.actions.slice(0, 2).map((action) => action.label)).toEqual([`Approve new route · ${state.waypoint[0]!.plan.totalManpower.toLocaleString("en-US")} manpower`, "Cancel Waypoint"]);
  });

  // Fast playtest run 10 (pt-oldphone): 385 became 640, "but never said why".
  it("says what changed on the route it agreed to", () => {
    const line = (change: (state: ClientState) => void): string => {
      const state = world();
      state.playerNames.set("ash", "House Ash");
      tick(state);
      state.actionQueue = [];
      change(state);
      const feed = tick(state);
      return String(feed.mock.calls[0]?.[0]);
    };
    expect(line(flood)).toContain("is waiting: there is sea on the way. The rest of the way is now");
    expect(line((state) => {
      for (let x = 22; x <= 25; x += 1) state.tiles.set(keyFor(x, 20), { x, y: 20, terrain: "MOUNTAIN" } as Tile);
    })).toContain("is waiting: there is a mountain on the way.");
    const steps = world().waypoint[0]!.plan.steps;
    const rival = world();
    rival.playerNames.set("ash", "House Ash");
    rival.tiles.set(keyFor(23, 20), { x: 23, y: 20, terrain: "LAND", ownerId: "ash" } as Tile);
    expect(routeChangeReason(rival, steps)).toBe("House Ash holds land on the way");
    const beaten = world();
    beaten.tiles.set(keyFor(20, 20), { x: 20, y: 20, terrain: "LAND" } as Tile);
    expect(routeChangeReason(beaten, steps)).toBe("you lost the land it started from");
    expect(routeChangeReason(world(), steps)).toBeUndefined();
  });

  it("keeps the reason for a march that waited its turn, and through a small detour", () => {
    const entry = (agreed: number, needed: number, steps: number): Parameters<typeof pauseWaypointForHigherPrice>[0] => {
      const plan = world().waypoint[0]!.plan;
      return { target: TARGET, quotedManpower: agreed, agreedSteps: plan.steps, plan: { ...plan, steps: plan.steps.slice(0, steps), totalManpower: needed } };
    };
    const seen: number[] = [];
    const reasonFor = (agreed: { length: number } | undefined): string => { seen.push(agreed?.length ?? 0); return "House Ash holds land on the way"; };
    const full = world().waypoint[0]!.plan.steps.length;
    const march = entry(225, 310, 2); // dearer, but within the slack: it walks on
    const feed = vi.fn();
    expect(pauseWaypointForHigherPrice(march, feed, true, reasonFor)).toBe(false);
    march.plan = { ...march.plan, totalManpower: 330 };
    expect(pauseWaypointForHigherPrice(march, feed, true, reasonFor)).toBe(true);
    expect(seen).toEqual([full]);
    expect(feed).toHaveBeenCalledWith(expect.stringContaining("is waiting: House Ash holds land on the way."), "info", "warn");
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

  /** What the server hands back at login: the order as it was last sent, on a device with no record of its own. */
  const fromServer = (state: ClientState, over: object = {}) => {
    sessionStorage.removeItem("border-empires-waypoint-queue-v1");
    const { type: _type, ...sent } = waypointEnqueueFor(state.waypoint[0]!, state);
    return restorePersistedWaypointQueueForPlayer("me", { state, keyFor }, [{ ...sent, queuedAt: 1, ...over } as unknown as ServerWaypointQueueWireEntry]);
  };

  it.each([["the server still has steps", {}], ["the server stopped at the sea", { stalled: true }]])("still asks on another device or after closing the app: %s", (_name, over) => {
    const state = world();
    state.waypoint = fromServer(state, over);
    flood(state);
    tick(state);
    expect(state.actionQueue).toEqual([]);
    expect(state.waypoint[0]!.pausedForPrice).toBe(true);
  });

  it("does not take the base prices shown before the first PLAYER_UPDATE for the price agreed", () => {
    const state = world();
    const anchors = [{ x: 120, y: 20 }]; // a long way off, so every tile is dear
    state.expandPriceAnchors = anchors;
    state.waypoint[0]!.quotedManpower = planWaypoint(TARGET, { state, keyFor, isInReach: () => true }).totalManpower;
    expect(state.waypoint[0]!.quotedManpower).toBeGreaterThan(1_000);
    state.expandPriceAnchors = [];
    state.waypoint = fromServer(state);
    tick(state);
    state.actionQueue = [];
    delete state.waypoint[0]!.lastEnqueuedKey;
    state.expandPriceAnchors = anchors;
    const feed = tick(state);
    expect(state.waypoint[0]!.pausedForPrice).toBe(false);
    expect(feed).not.toHaveBeenCalledWith(expect.stringContaining("now costs"), "info", "warn");
  });

  it("says it waits for a yes, not for manpower, and has nothing to approve once there is no way at all", () => {
    const state = world();
    state.waypoint[0]!.pausedForManpower = true;
    flood(state);
    tick(state);
    expect(waypointQueueStatus(state.waypoint[0]!, 0).status).toBe("Waiting · approve the new route");
    state.tiles.set(keyFor(23, 39), { x: 23, y: 39, terrain: "SEA" } as Tile);
    tick(state);
    expect(state.waypoint[0]!.pausedForPrice).toBe(false);
    expect(state.waypoint[0]!.blockedReason).toBeDefined();
  });

  it("lets a small detour through", () => {
    expect(waypointPriceJumped(60, 150)).toBe(false);
    expect(waypointPriceJumped(890, 1_100)).toBe(false);
    expect(waypointPriceJumped(890, 2_885)).toBe(true);
  });
});
