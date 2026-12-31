import { describe, expect, it, vi } from "vitest";
import { EXPAND_MANPOWER_COST } from "@border-empires/shared";

import { createInitialState } from "../client-state/client-state.js";
import { processActionQueue } from "./client-queue-logic.js";
import type { RealtimeSocket } from "../client-socket-types.js";
import type { Tile } from "../client-types.js";

const makeTile = (overrides: Partial<Tile>): Tile => ({
  x: 0,
  y: 0,
  terrain: "LAND",
  fogged: false,
  ...overrides
});

describe("EXPAND optimistic manpower regression", () => {
  it("deducts manpower optimistically when an EXPAND is dispatched", () => {
    // Regression: the client never decremented state.manpower for EXPAND
    // (unlike SETTLE, which already did), so the HUD showed no change until
    // the next server snapshot -- even though the server now charges the
    // cost immediately on accept too.
    const state = createInitialState();
    state.authSessionReady = true;
    state.me = "me";
    state.gold = 999;
    state.manpower = 999;
    state.selected = { x: 11, y: 18 };
    state.actionQueue = [{ x: 12, y: 18, retries: 0 }];
    state.queuedTargetKeys = new Set<string>(["12,18"]);

    const origin = makeTile({ x: 11, y: 18, ownerId: "me", ownershipState: "FRONTIER" });
    const target = makeTile({ x: 12, y: 18 });
    state.tiles.set("11,18", origin);
    state.tiles.set("12,18", target);

    const started = processActionQueue(state, {
      ws: { OPEN: 1, readyState: 1, send: vi.fn() } as unknown as RealtimeSocket,
      authSessionReady: true,
      keyFor: (x, y) => `${x},${y}`,
      isAdjacent: () => true,
      isTileOwnedByAlly: () => false,
      pickOriginForTarget: () => origin,
      notifyInsufficientGoldForFrontierAction: vi.fn(),
      sendSetMuster: vi.fn(),
      applyOptimisticTileState: vi.fn(),
      pushFeed: vi.fn(),
      renderHud: vi.fn()
    });

    expect(started).toBe(true);
    expect(state.manpower).toBe(999 - EXPAND_MANPOWER_COST);
  });

  // Expand To is priced per target tile by distance from the nearest settled town, AFC or dock
  // (runtime-frontier-command.ts). The pre-send check and the optimistic deduction must use that
  // tile's price, not the base price, or a far claim sends and is refused (or the gauge reads high).
  const dispatchExpandTo = (manpower: number, targetX: number) => {
    const state = createInitialState();
    state.authSessionReady = true;
    state.me = "me";
    state.gold = 999;
    state.manpower = manpower;
    state.expandPriceAnchors = [{ x: 10, y: 18 }];
    state.actionQueue = [{ x: targetX, y: 18, retries: 0 }];
    state.queuedTargetKeys = new Set<string>([`${targetX},18`]);
    const origin = makeTile({ x: targetX - 1, y: 18, ownerId: "me", ownershipState: "FRONTIER" });
    state.tiles.set(`${targetX - 1},18`, origin);
    state.tiles.set(`${targetX},18`, makeTile({ x: targetX, y: 18 }));
    const send = vi.fn();
    const pushFeed = vi.fn();
    const started = processActionQueue(state, {
      ws: { OPEN: 1, readyState: 1, send } as unknown as RealtimeSocket,
      authSessionReady: true,
      keyFor: (x, y) => `${x},${y}`,
      isAdjacent: () => true,
      isTileOwnedByAlly: () => false,
      pickOriginForTarget: () => origin,
      notifyInsufficientGoldForFrontierAction: vi.fn(),
      sendSetMuster: vi.fn(),
      applyOptimisticTileState: vi.fn(),
      pushFeed,
      renderHud: vi.fn()
    });
    return { state, started, send, pushFeed };
  };

  it("deducts the same for a far tile as for a near one", () => {
    for (const x of [12, 18]) {
      const sent = dispatchExpandTo(999, x);
      expect(sent.state.manpower).toBe(999 - EXPAND_MANPOWER_COST);
      expect(sent.state.actionCurrent?.expandManpowerCharged).toBe(EXPAND_MANPOWER_COST);
    }
  });

  it("holds a claim the pool can't pay for", () => {
    const short = dispatchExpandTo(EXPAND_MANPOWER_COST - 1, 18);
    expect(short.started).toBe(false);
    expect(short.send).not.toHaveBeenCalled();
    expect(short.pushFeed).toHaveBeenCalledWith("Need 10 manpower to claim this tile.", "combat", "error");
  });
});
