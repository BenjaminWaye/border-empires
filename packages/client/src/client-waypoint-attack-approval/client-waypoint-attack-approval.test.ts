// @vitest-environment happy-dom
// Regression (fix check 2026-12-24, pt-explorer): Expand To asked about 1 attack, and that one yes then covered every
// attack the re-planned route came up with: 12, against a House that had taken the land since.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WaypointWireStep } from "@border-empires/shared";
import { enqueueRelayBeaconFrontierWaypoint } from "../client-adjacent-expand-claim/client-adjacent-expand-claim.js";
import { selectBarButtons } from "../client-hud-v2/client-hud-v2-action-bar.js";
import { topUpFromWaypoint } from "../client-queue-logic/client-queue-logic.js";
import { createInitialState, type ClientState } from "../client-state/client-state.js";
import type { Tile, TileMenuView } from "../client-types.js";
import { handleWaypointAction } from "../client-waypoint-action-handlers.js";
import { injectWaypointActions } from "../client-waypoint-menu-actions/client-waypoint-menu-actions.js";
import { noteWaypointAttackAccepted, syncWaypointsOnInit } from "./client-waypoint-server-sync.js";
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
/** The server accepted the step, and it is over. */
const drain = (state: ClientState, send?: (payload: unknown) => boolean): string[] => {
  for (const { x, y } of state.actionQueue) if (state.tiles.get(keyFor(x, y))?.ownerId) noteWaypointAttackAccepted(state, x, y, send);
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
    expect(feed).toHaveBeenCalledWith(expect.stringMatching(/^Expand To stopped: .+ now holds \(12, 10\) on the way\. .*approve the attack or cancel/), "combat", "warn");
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

/** The queued attack waits for its flag to fill. */
const muster = (state: ClientState): void => {
  state.actionQueue = [];
  state.queuedTargetKeys.clear();
  state.pendingMusterAttacks.push({ targetX: 11, targetY: 10, fromX: 10, fromY: 10, musterTileKey: "10,10" } as never);
};
const tick = (state: ClientState, times: number, send?: (payload: unknown) => boolean): void => { for (let i = 0; i < times; i += 1) topUpFromWaypoint(state, keyFor, noop, send); };
type Enqueue = { type: string; steps?: WaypointWireStep[]; plannedAt?: number };
const attackSteps = (payload: unknown): WaypointWireStep[] => ((payload as Enqueue).steps ?? []).filter((step) => step.action === "ATTACK");

// Review of PR 3383: the yes has to hold on every path to a fight, not only the plain online one.
describe("the approval through a slow or lost attack", () => {
  it("offers Approve when the same tile is beaten back and needs another attack", () => {
    const state = approved();
    tick(state, 1);
    drain(state);
    tick(state, 8);
    expect(drain(state)).toEqual([]);
    expect(state.waypoint[0]!.pausedForAttack).toBe(true);
  });

  it("attacks the same tile again while the approval covers a second attack", () => {
    const state = approved();
    state.waypoint[0]!.attackApproval = { remaining: 2, ownerIds: ["ai-3"] };
    tick(state, 1);
    drain(state);
    tick(state, 8);
    expect(drain(state)).toEqual(["11,10"]);
  });

  it("keeps the attack approved, and never sends it twice, while its flag fills", () => {
    const state = approved();
    tick(state, 1);
    muster(state);
    tick(state, 20);
    expect(state.actionQueue).toEqual([]);
    expect(state.waypoint[0]).toMatchObject({ attackApproval: { remaining: 1 }, plan: { reachable: true } });
    expect(state.waypoint[0]!.pausedForAttack).toBeFalsy();
  });

  it("lets the expansions behind a waiting march go first", () => {
    const state = approved();
    setOwner(state, 11, "ai-7");
    state.tiles.set("9,9", { x: 9, y: 9, terrain: "LAND" } as Tile);
    state.serverReach = new Set([...state.serverReach!, "9,9"]);
    state.waypoint.push({ target: { x: 9, y: 9 }, plan: state.waypoint[0]!.plan });
    tick(state, 2);
    expect(drain(state)).toEqual(["9,9"]);
    expect(state.waypoint.find((entry) => entry.target.x === 13)!.pausedForAttack).toBe(true);
    // Second in line, its tile still offers the answer the feed asks for.
    const view: TileMenuView = { title: "", subtitle: "", tabs: ["overview"], overviewLines: [], actions: [], buildings: [], crystal: [] };
    expect(state.waypoint[0]!.target).toEqual({ x: 9, y: 9 });
    injectWaypointActions(view, land(13), state);
    expect(view.actions.map((action) => action.id).slice(0, 2)).toEqual(["approve_waypoint_attack", "cancel_waypoint"]);
  });

  it("re-checks every waiting march in turn, so a cleared path resumes", () => {
    vi.useFakeTimers();
    const state = approved();
    setOwner(state, 11, "ai-7");
    state.tiles.set("9,9", { x: 9, y: 9, terrain: "LAND", ownerId: "ai-7" } as Tile);
    state.serverReach = new Set([...state.serverReach!, "9,9"]);
    state.waypoint.push({ target: { x: 9, y: 9 }, plan: state.waypoint[0]!.plan });
    tick(state, 2);
    expect(state.waypoint.every((entry) => entry.pausedForAttack)).toBe(true);
    // The one behind the head gets a clear path.
    expect(state.waypoint[0]!.target).toEqual({ x: 9, y: 9 });
    state.tiles.set("11,10", land(11));
    for (let i = 0; i < 4; i += 1) { vi.advanceTimersByTime(11_000); tick(state, 1); }
    vi.useRealTimers();
    expect(drain(state)).toEqual(["11,10"]);
  });

  it("asks again after a cancelled attack, instead of ordering it anew, also with others in line", () => {
    for (const others of [0, 1]) {
      const state = approved();
      if (others) state.waypoint.push({ target: { x: 9, y: 9 }, plan: state.waypoint[0]!.plan });
      tick(state, 1);
      state.actionQueue = [];
      state.queuedTargetKeys.clear();
      tick(state, 30);
      expect(state.actionQueue).toEqual([]);
      expect(state.waypoint.find((entry) => entry.target.x === 13)).toMatchObject({ pausedForAttack: true, attackApproval: { remaining: 0 } });
    }
  });
});

describe("the House the yes named", () => {
  it("asks again when another House takes the land while the question is open", () => {
    const state = corridor();
    act(state, "expand_here");
    setOwner(state, 11, "ai-7");
    confirm();
    expect(state.waypoint).toHaveLength(0);
    confirm();
    expect(state.waypoint[0]!.attackApproval).toEqual({ remaining: 1, ownerIds: ["ai-7"] });
  });

  it("does not count a chase's fights with Insurgents against an approved attack", () => {
    const state = approved();
    Object.assign(state.waypoint[0]!, { trackBarbarian: true });
    setOwner(state, 11, "barbarian-1");
    setOwner(state, 13, "barbarian-1");
    tick(state, 1);
    expect(drain(state)).toEqual(["11,10"]);
    expect(state.waypoint[0]!.attackApproval).toEqual({ remaining: 1, ownerIds: ["ai-3"] });
  });
});

describe("one approval for this tab and the server's replay", () => {
  const sends = () => {
    const sent: unknown[] = [];
    return { sent, send: (payload: unknown) => { sent.push(payload); return true; } };
  };

  it("takes a fought attack out of the server's copy", () => {
    const state = approved();
    const { sent, send } = sends();
    tick(state, 1, send);
    const before = state.waypoint[0]!.plannedAt!;
    drain(state, send);
    // Sent with the attack itself, not after the fight. The claims behind it stay, for when it is won.
    expect(sent.at(-1)).toMatchObject({ type: "WAYPOINT_ENQUEUE", x: 13, y: 10 });
    expect((sent.at(-1) as Enqueue).steps!.map((step) => [step.action, step.target.x])).toEqual([["EXPAND", 12], ["EXPAND", 13]]);
    expect((sent.at(-1) as Enqueue).plannedAt).toBeGreaterThan(before);
  });

  it("outdates the server's copy even when it was planned on a device with a faster clock", () => {
    const state = approved();
    const ahead = Date.now() + 60_000;
    state.waypoint[0]!.plannedAt = ahead;
    tick(state, 1);
    drain(state);
    expect(state.waypoint[0]!.plannedAt).toBeGreaterThan(ahead);
  });

  it("names the House on the attack it hands over", () => {
    const state = corridor();
    const { sent, send } = sends();
    act(state, "expand_here", send);
    confirm();
    expect(attackSteps(sent.at(-1))).toEqual([expect.objectContaining({ ownerId: "ai-3" })]);
  });

  it("does not repeat an attack the server fought while the tab was away", () => {
    const state = approved();
    const steps: WaypointWireStep[] = [{ origin: { x: 10, y: 10 }, target: { x: 11, y: 10 }, action: "ATTACK", ownerId: "ai-3" }];
    const entry = { x: 13, y: 10, queuedAt: 1, plannedAt: state.waypoint[0]!.plannedAt!, steps, cursor: 1 };
    syncWaypointsOnInit(state, [entry], () => true);
    expect(state.waypoint[0]!.attackApproval!.remaining).toBe(0);
    // The same after a reload.
    const next = corridor();
    persistWaypointQueueForPlayer("me", approved().waypoint);
    next.waypoint = restorePersistedWaypointQueueForPlayer("me", { state: next, keyFor }, [entry]);
    expect(next.waypoint[0]!.attackApproval!.remaining).toBe(0);
  });

  it("keeps the approved House on another device, even after the land changes hands", () => {
    const next = corridor();
    setOwner(next, 11, "ai-7");
    const steps: WaypointWireStep[] = [{ origin: { x: 10, y: 10 }, target: { x: 11, y: 10 }, action: "ATTACK", ownerId: "ai-3" }];
    next.waypoint = restorePersistedWaypointQueueForPlayer("me", { state: next, keyFor }, [{ x: 13, y: 10, queuedAt: 1, steps, cursor: 0, stalled: true }]);
    tick(next, 1);
    expect(next.waypoint[0]!.pausedForAttack).toBe(true);
  });

  it("never sends an unapproved attack from the INIT backfill or a Relay Beacon", () => {
    const state = corridor();
    const { sent, send } = sends();
    expect(enqueueRelayBeaconFrontierWaypoint(state, 13, 10, keyFor, send, () => false)).toBeUndefined();
    syncWaypointsOnInit(state, [], send);
    expect(sent.filter((payload) => (payload as Enqueue).type === "WAYPOINT_ENQUEUE")).toHaveLength(2);
    expect(sent.flatMap(attackSteps)).toEqual([]);
    // Sent as no steps, not left out: a target-only order lets the server attack Insurgents on its own.
    expect((sent.at(-1) as Enqueue).steps).toEqual([]);
  });
});
