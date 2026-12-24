// @vitest-environment happy-dom
// Regression (fix check 2026-12-24, pt-explorer): Expand To asked about 1 attack, and that one yes then covered every
// attack the re-planned route came up with: 12, against a House that had taken the land since.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WaypointWireStep } from "@border-empires/shared";
import { selectBarButtons } from "../client-hud-v2/client-hud-v2-action-bar.js";
import { topUpFromWaypoint } from "../client-queue-logic/client-queue-logic.js";
import { createInitialState, type ClientState } from "../client-state/client-state.js";
import type { Tile, TileMenuView } from "../client-types.js";
import { handleWaypointAction } from "../client-waypoint-action-handlers.js";
import { injectWaypointActions } from "../client-waypoint-menu-actions/client-waypoint-menu-actions.js";
import { persistWaypointQueueForPlayer, restorePersistedWaypointQueueForPlayer, syncWaypointQueueToServer } from "../client-waypoint-planner/client-waypoint-persistence.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const noop = (): void => {};
const land = (x: number, ownerId?: string): Tile => ({ x, y: 10, terrain: "LAND", ...(ownerId ? { ownerId, ownershipState: "SETTLED" } : {}) }) as Tile;

beforeEach(() => {
  const storage = new Map<string, string>();
  const stub = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) };
  vi.stubGlobal("localStorage", stub);
  vi.stubGlobal("sessionStorage", stub);
});
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; });

/** A one-tile corridor in the sea: mine at 10, a rival at 11, the empty target at 13. */
const corridor = (): ClientState => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 10_000;
  state.gold = 10_000;
  for (let x = 8; x <= 14; x += 1) for (let y = 9; y <= 11; y += 1) state.tiles.set(keyFor(x, y), { x, y, terrain: "SEA" } as Tile);
  for (const tile of [land(9, "me"), land(10, "me"), land(11, "ai-3"), land(12), land(13)]) state.tiles.set(keyFor(tile.x, 10), tile);
  state.serverReach = new Set([9, 10, 11, 12, 13].map((x) => keyFor(x, 10)));
  state.serverReachRevision = 1;
  return state;
};
const act = (state: ClientState, actionId: string, send: (payload: unknown) => boolean = () => true) =>
  handleWaypointAction({ state, selected: { x: 13, y: 10 }, actionId, keyFor, pushFeed: noop, renderHud: noop, hideTileActionMenu: noop, showCaptureAlert: noop, processActionQueue: () => false, sendGameMessage: send });
const confirm = (): void => document.querySelector<HTMLButtonElement>("[data-pact-go]")!.click();
/** The attack queue took the step and it is over. */
const drain = (state: ClientState): string[] => {
  const sent = state.actionQueue.map((entry) => keyFor(entry.x, entry.y));
  state.actionQueue = [];
  state.queuedTargetKeys.clear();
  return sent;
};
const setOwner = (state: ClientState, x: number, ownerId: string): void => void state.tiles.set(keyFor(x, 10), land(x, ownerId));
const approved = (): ClientState => {
  const state = corridor();
  act(state, "expand_here");
  confirm();
  return state;
};

describe("a march attacks only what was approved", () => {
  it("attacks once on a quote of one, then waits when the way there needs a second", () => {
    const state = approved();
    const feed = vi.fn();
    topUpFromWaypoint(state, keyFor, feed);
    expect(drain(state)).toEqual(["11,10"]);
    // Won, but the rival has taken the next tile meanwhile.
    setOwner(state, 11, "me");
    setOwner(state, 12, "ai-3");
    topUpFromWaypoint(state, keyFor, feed);
    expect(drain(state)).toEqual([]);
    expect(state.waypoint[0]!.pausedForAttack).toBe(true);
    expect(feed).toHaveBeenCalledWith(expect.stringMatching(/\(12, 10\): it needs another attack on .*Approve or cancel/), "combat", "warn");
  });

  it("waits when a fight is beaten back and costs the launch tile", () => {
    const state = approved();
    topUpFromWaypoint(state, keyFor, noop);
    drain(state);
    setOwner(state, 10, "ai-3");
    topUpFromWaypoint(state, keyFor, noop);
    expect(drain(state)).toEqual([]);
    expect(state.waypoint[0]!.pausedForAttack).toBe(true);
  });

  it("waits when the approved tile changes hands before the attack", () => {
    const state = approved();
    setOwner(state, 11, "ai-7");
    topUpFromWaypoint(state, keyFor, noop);
    expect(drain(state)).toEqual([]);
    expect(state.waypoint[0]!.pausedForAttack).toBe(true);
  });

  it("does not ask again about the attack it has already sent", () => {
    const state = approved();
    topUpFromWaypoint(state, keyFor, noop);
    drain(state);
    topUpFromWaypoint(state, keyFor, noop);
    expect(state.waypoint[0]!.pausedForAttack).toBeFalsy();
  });
});

describe("approving a waiting march", () => {
  const parked = (): ClientState => {
    const state = approved();
    setOwner(state, 11, "ai-7");
    topUpFromWaypoint(state, keyFor, noop);
    return state;
  };

  // The feed said to approve, and the tile offered only Cancel.
  it("leads the tile's bar with Approve attack, Cancel beside it", () => {
    const state = parked();
    const view: TileMenuView = { title: "", subtitle: "", tabs: ["overview"], overviewLines: [], actions: [], buildings: [], crystal: [] };
    injectWaypointActions(view, land(13), state);
    const bar = selectBarButtons(view as never).flatMap((button) => (button.kind === "action" ? [{ id: button.action.id, primary: button.primary }] : []));
    expect(bar).toEqual([{ id: "approve_waypoint_attack", primary: true }, { id: "cancel_waypoint", primary: false }]);
  });

  it("asks with the new owner, then attacks and updates the server's copy", () => {
    const state = parked();
    const send = vi.fn().mockReturnValue(true);
    act(state, "approve_waypoint_attack", send);
    expect(state.waypoint[0]!.pausedForAttack).toBe(true);
    confirm();
    expect(state.waypoint[0]).toMatchObject({ pausedForAttack: false, attackApproval: { remaining: 1, ownerIds: ["ai-7"] } });
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "WAYPOINT_ENQUEUE", x: 13, y: 10 }));
    topUpFromWaypoint(state, keyFor, noop);
    expect(drain(state)).toEqual(["11,10"]);
  });
});

describe("the approval across a reload", () => {
  const reload = (state: ClientState): ClientState => {
    const next = corridor();
    next.tiles = state.tiles;
    next.waypoint = restorePersistedWaypointQueueForPlayer("me", { state: next, keyFor });
    return next;
  };

  it("keeps an attack still filling its flag approved, and a finished one spent", () => {
    const state = approved();
    topUpFromWaypoint(state, keyFor, noop);
    persistWaypointQueueForPlayer("me", state.waypoint);
    expect(reload(state).waypoint[0]!.attackApproval).toEqual({ remaining: 1, ownerIds: ["ai-3"] });
    drain(state);
    topUpFromWaypoint(state, keyFor, noop);
    expect(reload(state).waypoint[0]!.attackApproval).toEqual({ remaining: 0, ownerIds: ["ai-3"] });
  });

  it("never hands the server an attack that was not approved", () => {
    const state = approved();
    delete state.waypoint[0]!.attackApproval;
    const send = vi.fn().mockReturnValue(true);
    syncWaypointQueueToServer(state, send);
    const steps = send.mock.calls.flatMap(([payload]) => (payload as { steps?: WaypointWireStep[] }).steps ?? []);
    expect(steps.some((step) => step.action === "ATTACK")).toBe(false);
  });
});
