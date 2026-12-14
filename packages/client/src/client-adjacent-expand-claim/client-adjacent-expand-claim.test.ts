import { beforeEach, describe, expect, it } from "vitest";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { EXPAND_MANPOWER_COST } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { WAYPOINT_QUEUE_CLIENT_CAP } from "../client-waypoint-planner/client-waypoint-persistence.js";
import { enqueueAdjacentExpandWaypoint, waypointBlockReasonMessage } from "./client-adjacent-expand-claim.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const baseState = (overrides: Partial<ClientState> = {}): ClientState =>
  ({
    me: "player-1",
    waypoint: [],
    dockPairs: [],
    allies: [],
    activeTruces: [],
    manpower: 999,
    expandManpowerCost: EXPAND_MANPOWER_COST,
    expandPriceAnchors: [],
    expandDistanceCostMult: 1,
    feed: [],
    tiles: new Map([
      [keyFor(5, 5), { x: 5, y: 5, ownerId: "player-1", terrain: "LAND" }],
      [keyFor(6, 5), { x: 6, y: 5, ownerId: undefined, terrain: "LAND" }]
    ]),
    ...overrides
  }) as unknown as ClientState;

describe("enqueueAdjacentExpandWaypoint", () => {
  beforeEach(() => resetActionMarkers());

  // 2026-11-14 playtest: a click queued behind older waypoints looked like it did nothing.
  // 2026-12-13 owner: the warn-tone "Expansion queued" popup read like an error; show it on the map instead.
  it("marks the tile with its queue place, without an alert popup, when earlier expansions are ahead of it", () => {
    const earlier = { target: { x: 9, y: 9 }, plan: { reachable: true, steps: [] }, planId: "old", plannedAt: 0 };
    const state = baseState({ waypoint: [earlier] as never });
    enqueueAdjacentExpandWaypoint(state, 6, 5, keyFor, () => true, () => false);
    expect(state.captureAlert).toBeUndefined();
    expect(pendingActionMarkers()).toEqual([expect.objectContaining({ x: 6, y: 5, label: "Queued #2" })]);
  });

  it("stays quiet when the claim is the only one queued", () => {
    const state = baseState();
    enqueueAdjacentExpandWaypoint(state, 6, 5, keyFor, () => true, () => false);
    expect(state.captureAlert).toBeUndefined();
    expect(pendingActionMarkers()).toHaveLength(0);
  });

  it("pushes a durable single-step waypoint entry and mirrors it to the server via WAYPOINT_ENQUEUE, instead of only queueing in memory", () => {
    const state = baseState();
    const sent: unknown[] = [];
    const sendGameMessage = (payload: unknown): boolean => {
      sent.push(payload);
      return true;
    };

    const blockReason = enqueueAdjacentExpandWaypoint(state, 6, 5, keyFor, sendGameMessage, () => false);

    expect(blockReason).toBeUndefined();
    expect(state.waypoint).toHaveLength(1);
    expect(state.waypoint[0]?.target).toEqual({ x: 6, y: 5 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: "WAYPOINT_ENQUEUE", x: 6, y: 5 });
  });

  it("calls processActionQueue after enqueueing, and un-silences the capture only if THIS target became the active one", () => {
    const state = baseState();
    const sendGameMessage = (): boolean => true;
    let drained = false;
    // Simulates processActionQueue's synchronous dispatch making this
    // target the active capture, silenced by default (the same as
    // client-queue-logic.ts's dispatch does for any neutral EXPAND).
    const processActionQueue = (): boolean => {
      drained = true;
      state.capture = { startAt: 0, resolvesAt: 1000, target: { x: 6, y: 5 }, actionType: "EXPAND", silent: true } as never;
      return true;
    };

    enqueueAdjacentExpandWaypoint(state, 6, 5, keyFor, sendGameMessage, processActionQueue);

    expect(drained).toBe(true);
    expect(state.capture).toMatchObject({ target: { x: 6, y: 5 }, silent: false });
  });

  it("leaves an unrelated in-flight capture untouched when processActionQueue is a no-op", () => {
    const state = baseState();
    const sendGameMessage = (): boolean => true;
    // Simulates processActionQueue bailing out early (something else
    // already in flight) -- must not misattribute that other capture to
    // this click's target.
    state.capture = { startAt: 0, resolvesAt: 1000, target: { x: 99, y: 99 }, actionType: "EXPAND" } as never;
    const processActionQueue = (): boolean => false;

    enqueueAdjacentExpandWaypoint(state, 6, 5, keyFor, sendGameMessage, processActionQueue);

    expect(state.capture).toMatchObject({ target: { x: 99, y: 99 } });
  });

  it("does not enqueue, send, or drain for an unreachable target", () => {
    // No owned tile anywhere in state, so there is no possible origin to
    // path an expand from -- planWaypoint must report unreachable.
    const state = baseState({ tiles: new Map([[keyFor(6, 5), { x: 6, y: 5, ownerId: undefined, terrain: "LAND" }]]) } as never);
    const sent: unknown[] = [];
    const sendGameMessage = (payload: unknown): boolean => {
      sent.push(payload);
      return true;
    };
    let drained = false;
    const processActionQueue = (): boolean => {
      drained = true;
      return false;
    };

    const blockReason = enqueueAdjacentExpandWaypoint(state, 6, 5, keyFor, sendGameMessage, processActionQueue);

    expect(blockReason).toBe("NO_OWNED_TERRITORY");
    expect(state.waypoint).toHaveLength(0);
    expect(sent).toHaveLength(0);
    expect(drained).toBe(false);
  });

  // Regression: clicking an adjacent neutral tile with insufficient
  // manpower used to queue a durable waypoint anyway (the planner only
  // checks path/ownership, never affordability) and give no immediate
  // feedback -- the click looked like it did nothing, unlike the matching
  // insufficient-gold click, which already showed a prominent alert right
  // away. Manpower now gets the same upfront, visible rejection.
  it("shows an insufficient-manpower alert and does not queue when manpower is below EXPAND_MANPOWER_COST", () => {
    const state = baseState({ manpower: 0 });
    const sent: unknown[] = [];
    const sendGameMessage = (payload: unknown): boolean => {
      sent.push(payload);
      return true;
    };
    let drained = false;
    const processActionQueue = (): boolean => {
      drained = true;
      return false;
    };

    const blockReason = enqueueAdjacentExpandWaypoint(state, 6, 5, keyFor, sendGameMessage, processActionQueue);

    expect(blockReason).toBeUndefined();
    expect(state.waypoint).toHaveLength(0);
    expect(sent).toHaveLength(0);
    expect(drained).toBe(false);
    expect(state.captureAlert).toMatchObject({ title: "Insufficient manpower" });
    expect(state.captureAlert?.detail).toContain(String(EXPAND_MANPOWER_COST));
  });

  // Regression: this push path bypassed the cap check that
  // setWaypointForSelected (client-waypoint-action-handlers.ts) applies,
  // so a run of adjacent "Expand Here" clicks could grow state.waypoint
  // past WAYPOINT_QUEUE_CLIENT_CAP (20) -- past what the map-overlay flag
  // pool (client-map-3d.ts's `waypointFlags`) is sized for, so queue
  // position 21+ had a real, server-synced entry (visible in the tile's
  // progress tab) but no visible marker on the map at all.
  it("does not enqueue past WAYPOINT_QUEUE_CLIENT_CAP and shows the same 'queue is full' alert setWaypointForSelected does", () => {
    const state = baseState({
      waypoint: Array.from({ length: WAYPOINT_QUEUE_CLIENT_CAP }, (_, i) => ({
        target: { x: i, y: 0 },
        plan: { reachable: true, steps: [] },
        planId: `plan-${i}`,
        plannedAt: 0
      }))
    } as never);
    const sent: unknown[] = [];
    const sendGameMessage = (payload: unknown): boolean => {
      sent.push(payload);
      return true;
    };
    let drained = false;
    const processActionQueue = (): boolean => {
      drained = true;
      return false;
    };

    const blockReason = enqueueAdjacentExpandWaypoint(state, 6, 5, keyFor, sendGameMessage, processActionQueue);

    expect(blockReason).toBeUndefined();
    expect(state.waypoint).toHaveLength(WAYPOINT_QUEUE_CLIENT_CAP);
    expect(sent).toHaveLength(0);
    expect(drained).toBe(false);
    expect(state.captureAlert).toMatchObject({ title: "Action blocked" });
    expect(state.captureAlert?.detail).toContain(`${WAYPOINT_QUEUE_CLIENT_CAP}/${WAYPOINT_QUEUE_CLIENT_CAP}`);
  });

  // Regression: a rejected click (e.g. no path from owned territory) used
  // to fail completely silently -- the caller (client-action-flow.ts)
  // ignored the return value entirely, so nothing on screen distinguished
  // it from success. waypointBlockReasonMessage is what the caller now
  // shows via showVisibleActionWarning for every WaypointBlockReason.
  it("has a human-readable message for every possible block reason", () => {
    const reasons: Array<Parameters<typeof waypointBlockReasonMessage>[0]> = [
      "NO_PATH",
      "TARGET_OWN",
      "TARGET_BARRIER",
      "TARGET_ALLIED",
      "TARGET_TRUCED",
      "NO_OWNED_TERRITORY"
    ];
    for (const reason of reasons) {
      expect(waypointBlockReasonMessage(reason).trim().length).toBeGreaterThan(0);
    }
  });
});
