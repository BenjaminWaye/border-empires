// @vitest-environment happy-dom
// Third review of PR 3383: an attack takes minutes to fill its flag and march, and the approval has to follow it through
// reorders, reconnects and other marches on the same tile. One yes is never fought twice.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WaypointWireStep } from "@border-empires/shared";
import { armMusterTransit, fireDueMusterTransits } from "../client-muster-transit/client-muster-transit.js";
import { bindClientNetwork } from "../client-network/client-network.js";
import { moveWaypointToFront } from "../client-queue-reorder/client-queue-reorder.js";
import { topUpFromWaypoint } from "../client-queue-logic/client-queue-logic.js";
import { createInitialState, type ClientState, type ClientWaypoint } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { persistWaypointQueueForPlayer, restorePersistedWaypointQueueForPlayer, waypointEnqueueFor } from "../client-waypoint-planner/client-waypoint-persistence.js";
import { noteWaypointAttackAccepted, syncWaypointsOnInit } from "./client-waypoint-server-sync.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const land = (x: number, y: number, ownerId?: string): Tile => ({ x, y, terrain: "LAND", ...(ownerId ? { ownerId, ownershipState: "SETTLED" } : {}) }) as Tile;
const send = (): boolean => true;
const tick = (state: ClientState, times: number): void => { for (let i = 0; i < times; i += 1) topUpFromWaypoint(state, keyFor, () => {}, send); };
const march = (x: number, y: number): ClientWaypoint =>
  ({ target: { x, y }, plan: { reachable: true, path: [], steps: [], expandCount: 0, attackCount: 1 }, plannedAt: 5, attackApproval: { remaining: 1, ownerIds: ["ai-3"] } }) as unknown as ClientWaypoint;
const at = (state: ClientState, x: number): ClientWaypoint => state.waypoint.find((entry) => entry.target.x === x)!;
const attacks = (state: ClientState, waypoint: ClientWaypoint): WaypointWireStep[] =>
  (waypointEnqueueFor(waypoint, state).steps as WaypointWireStep[]).filter((step) => step.action === "ATTACK");

/** Ours at 9-10, the rival at 11, open land to 13; (9, 9) is open too. */
const world = (...waypoints: ClientWaypoint[]): ClientState => {
  const state = createInitialState();
  Object.assign(state, { me: "me", manpower: 10_000, gold: 10_000, waypoint: waypoints });
  for (let x = 8; x <= 14; x += 1) for (let y = 8; y <= 11; y += 1) state.tiles.set(keyFor(x, y), { x, y, terrain: "SEA" } as Tile);
  for (const tile of [land(9, 10, "me"), land(10, 10, "me"), land(11, 10, "ai-3"), land(12, 10), land(13, 10), land(9, 9)]) state.tiles.set(keyFor(tile.x, tile.y), tile);
  state.serverReach = new Set(["9,10", "10,10", "11,10", "12,10", "13,10", "9,9"]);
  state.serverReachRevision = 1;
  return state;
};
/** The head's order leaves the queue and waits for its flag to fill. */
const muster = (state: ClientState): void => {
  tick(state, 1);
  expect(state.actionQueue).toHaveLength(1);
  state.actionQueue = [];
  state.queuedTargetKeys.clear();
  state.pendingMusterAttacks.push({ targetX: 11, targetY: 10, fromX: 10, fromY: 10, musterTileKey: "10,10" } as never);
};
const accept = (state: ClientState): void => {
  state.pendingMusterAttacks = [];
  noteWaypointAttackAccepted(state, 11, 10, send);
};

beforeEach(() => {
  const storage = new Map<string, string>();
  const stub = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) };
  vi.stubGlobal("localStorage", stub);
  vi.stubGlobal("sessionStorage", stub);
});
afterEach(() => vi.unstubAllGlobals());

describe("the approval follows its attack", () => {
  it("is used up after another march was moved to the front", () => {
    const state = world(march(13, 10), { ...march(9, 9), attackApproval: { remaining: 0 } });
    muster(state);
    moveWaypointToFront(state, 9, 9, { pushFeed: () => {}, renderHud: () => {}, sendGameMessage: send });
    accept(state);
    expect(at(state, 13).attackApproval!.remaining).toBe(0);
    expect(attacks(state, at(state, 13))).toEqual([]);
  });

  it("does not order the attack again when its own march is moved to the front", () => {
    const state = world(march(13, 10), march(9, 9));
    muster(state);
    state.waypoint.reverse();
    moveWaypointToFront(state, 13, 10, { pushFeed: () => {}, renderHud: () => {}, sendGameMessage: send });
    state.waypoint.pop();
    tick(state, 20);
    expect(state.actionQueue).toEqual([]);
    // Nor taken for a lost order: it is still filling its flag.
    expect(state.waypoint[0]!.attackApproval!.remaining).toBe(1);
  });

  it("charges the march that ordered it when two share the tile", () => {
    const state = world(march(13, 10), march(12, 10));
    muster(state);
    accept(state);
    state.waypoint.reverse();
    muster(state);
    state.waypoint.reverse();
    accept(state);
    expect(at(state, 12).attackApproval!.remaining).toBe(0);
  });

  it("keeps the approval until the server accepts", () => {
    const state = world(march(13, 10));
    muster(state);
    expect(state.waypoint[0]!.attackApproval!.remaining).toBe(1);
    accept(state);
    expect(state.waypoint[0]).toMatchObject({ attackApproval: { remaining: 0 }, sentAttackKey: "11,10" });
  });

  it("is used up by the server's answer on the socket", () => {
    const state = world(march(13, 10));
    muster(state);
    const listeners: Array<(event: { data: string }) => void> = [];
    const ws = { OPEN: 1, readyState: 1, addEventListener: (type: string, listener: never) => void (type === "message" && listeners.push(listener)) };
    bindClientNetwork(new Proxy({ state, ws, keyFor, wsUrl: "ws://localhost/ws", sendGameMessage: send } as Record<string, unknown>, { get: (deps, name: string) => (name in deps ? deps[name] : vi.fn()) }) as never);
    for (const listener of listeners) listener({ data: JSON.stringify({ type: "ACTION_ACCEPTED", actionType: "ATTACK", commandId: "c", target: { x: 11, y: 10 }, origin: { x: 10, y: 10 }, resolvesAt: Date.now() + 3000 }) });
    expect(state.waypoint[0]!.attackApproval!.remaining).toBe(0);
  });

  it("hands the server no attack on land already won", () => {
    const state = world(march(13, 10));
    muster(state);
    state.tiles.set("11,10", land(11, 10, "me"));
    expect(attacks(state, state.waypoint[0]!)).toEqual([]);
    expect((waypointEnqueueFor(state.waypoint[0]!, state).steps as unknown[]).length).toBe(2);
  });
});

describe("the approval across a dropped connection", () => {
  it("calls off an order the server already fought", () => {
    const state = world(march(13, 10));
    muster(state);
    const steps: WaypointWireStep[] = [{ origin: { x: 10, y: 10 }, target: { x: 11, y: 10 }, action: "ATTACK", ownerId: "ai-3" }];
    syncWaypointsOnInit(state, [{ x: 13, y: 10, queuedAt: 1, plannedAt: 5, steps, cursor: 1 }], send);
    expect(state.pendingMusterAttacks).toEqual([]);
    tick(state, 10);
    expect(state.actionQueue).toEqual([]);
    expect(state.waypoint[0]!.pausedForAttack).toBe(true);
  });

  it("asks again for a march the server no longer has", () => {
    // The server leaves an empty queue out of the INIT.
    for (const queue of [undefined, []]) {
      const state = world(march(13, 10));
      persistWaypointQueueForPlayer("me", state.waypoint);
      syncWaypointsOnInit(state, queue, send);
      expect(state.waypoint[0]!.attackApproval!.remaining).toBe(0);
      // And a reload does not bring the yes back.
      const next = world();
      next.waypoint = restorePersistedWaypointQueueForPlayer("me", { state: next, keyFor });
      expect(next.waypoint[0]!.attackApproval!.remaining).toBe(0);
    }
  });

  it("holds a company that arrives while we are offline", () => {
    const state = world();
    armMusterTransit(state, { musterX: 10, musterY: 10, fromX: 10, fromY: 10, toX: 11, toY: 10, transitTiles: 0, manpower: 10, commandId: "c", clientSeq: 1 });
    const sendDeferredAttack = vi.fn();
    const fire = (connection: ClientState["connection"]): void => {
      state.connection = connection;
      fireDueMusterTransits(state, { keyFor, sendDeferredAttack, requestViewRefresh: () => {} });
    };
    fire("disconnected");
    fire("connected");
    expect(sendDeferredAttack).not.toHaveBeenCalled();
    fire("initialized");
    expect(sendDeferredAttack).toHaveBeenCalledTimes(1);
  });
});
