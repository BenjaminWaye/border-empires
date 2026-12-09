import { describe, expect, it, vi } from "vitest";
import { buildFortOnSelected, buildSiegeBatteryOnSelected, cancelOngoingCapture, dismissOngoingCapture } from "./client-selected-actions.js";
import { createInitialState } from "../client-state/client-state.js";

describe("selected action helpers", () => {
  it("shows a visible warning when a selected action is blocked before sending", () => {
    const pushFeed = vi.fn();
    const showCaptureAlert = vi.fn();
    const sendGameMessage = vi.fn(() => true);

    buildFortOnSelected(
      { selected: undefined, tiles: new Map() },
      {
        keyFor: (x, y) => `${x},${y}`,
        pushFeed,
        showCaptureAlert,
        renderHud: vi.fn(),
        sendGameMessage
      }
    );

    expect(showCaptureAlert).toHaveBeenCalledWith("Action blocked", "Select an owned border/dock tile first.", "warn");
    expect(pushFeed).toHaveBeenCalledWith("Select an owned border/dock tile first.", "error", "warn");
    expect(sendGameMessage).not.toHaveBeenCalled();
  });

  it("sends fort builds with the supported gateway message", () => {
    const sendGameMessage = vi.fn(() => true);

    buildFortOnSelected(
      { selected: { x: 10, y: 11 }, tiles: new Map() },
      {
        keyFor: (x, y) => `${x},${y}`,
        pushFeed: vi.fn(),
        renderHud: vi.fn(),
        sendGameMessage
      }
    );

    expect(sendGameMessage).toHaveBeenCalledWith({ type: "BUILD_FORT", x: 10, y: 11 });
  });

  it("sends siege battery builds with the supported gateway message", () => {
    const sendGameMessage = vi.fn(() => true);

    buildSiegeBatteryOnSelected(
      { selected: { x: 12, y: 13 }, tiles: new Map() },
      {
        keyFor: (x, y) => `${x},${y}`,
        pushFeed: vi.fn(),
        renderHud: vi.fn(),
        sendGameMessage
      }
    );

    expect(sendGameMessage).toHaveBeenCalledWith({ type: "BUILD_SIEGE_BATTERY", x: 12, y: 13 });
  });
});

describe("cancelOngoingCapture", () => {
  // Final review of #3241: Esc dropped the orders of a flag whose attack had already left (and can't be
  // cancelled), so the flag never got the orders the player picked.
  it("keeps a raised flag's Launch Attack orders, and drops only those still tied to a target", () => {
    const state = createInitialState();
    state.launchFlagOrders.set("flag:16,10", { order: "towns", setAt: Date.now(), targets: ["17,10"] });
    state.launchFlagOrders.set("target:18,10", { order: "towns", setAt: Date.now() });
    cancelOngoingCapture(state, vi.fn(() => true));
    expect([...state.launchFlagOrders.keys()]).toEqual(["flag:16,10"]);
  });

  // Regression (review): Esc runs this on every press, and the server's
  // CANCEL_CAPTURE drops every lock the player holds, so counting attacks that
  // already left the dispatch slot cancelled all of them on closing a menu.
  it("does not cancel attacks the server has already locked", () => {
    const state = createInitialState();
    state.detachedAttacksByCommandId.set("cmd-1", { targetX: 4, targetY: 5, startAt: 0, resolvesAt: 15_000 });
    const sendGameMessage = vi.fn(() => true);

    cancelOngoingCapture(state, sendGameMessage);

    expect(sendGameMessage).not.toHaveBeenCalled();
    expect(state.detachedAttacksByCommandId.has("cmd-1")).toBe(true);
  });

  it("drops only the most recently queued pending muster attack, leaving the flag and other targets alone", () => {
    const state = createInitialState();
    state.pendingMusterAttacks = [
      { targetX: 1, targetY: 1, fromX: 0, fromY: 0, musterTileKey: "0,0" },
      { targetX: 2, targetY: 2, fromX: 0, fromY: 0, musterTileKey: "0,0" }
    ];
    const sendGameMessage = vi.fn(() => true);

    const notify = vi.fn();

    cancelOngoingCapture(state, sendGameMessage, notify);

    expect(state.pendingMusterAttacks).toEqual([{ targetX: 1, targetY: 1, fromX: 0, fromY: 0, musterTileKey: "0,0" }]);
    // Purely local — nothing was ever sent to the server for a parked attack.
    expect(sendGameMessage).not.toHaveBeenCalled();
    // Regression: with no banner left to show a parked attack, Esc dropped it silently.
    expect(notify).toHaveBeenCalledWith("Queued attack on (2, 2) cancelled");
  });

  it("stops the server's fast muster tick once the last parked attack is cancelled", () => {
    const state = createInitialState();
    state.pendingMusterAttacks = [{ targetX: 1, targetY: 1, fromX: 0, fromY: 0, musterTileKey: "0,0" }];
    const sendGameMessage = vi.fn(() => true);

    cancelOngoingCapture(state, sendGameMessage);

    expect(state.pendingMusterAttacks).toEqual([]);
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "UNWATCH_MUSTER" });
    expect(sendGameMessage).not.toHaveBeenCalledWith({ type: "CANCEL_CAPTURE" });
  });

  it("falls through to the normal in-flight cancel path once an attack has actually fired", () => {
    const state = createInitialState();
    state.pendingMusterAttacks = [{ targetX: 1, targetY: 1, fromX: 0, fromY: 0, musterTileKey: "0,0" }];
    state.capture = { startAt: 0, resolvesAt: 30_000, target: { x: 1, y: 1 } };
    const sendGameMessage = vi.fn(() => true);

    cancelOngoingCapture(state, sendGameMessage);

    // A different, still-parked attack is untouched by cancelling the active one.
    expect(state.pendingMusterAttacks).toEqual([{ targetX: 1, targetY: 1, fromX: 0, fromY: 0, musterTileKey: "0,0" }]);
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "CANCEL_CAPTURE" });
  });

  it("sends nothing when nothing is in flight (Esc closing a menu), but still cancels an in-flight expansion", () => {
    const idle = createInitialState();
    const idleSend = vi.fn(() => true);
    cancelOngoingCapture(idle, idleSend);
    expect(idleSend).not.toHaveBeenCalled();

    const expanding = createInitialState();
    expanding.actionInFlight = true;
    const expandingSend = vi.fn(() => true);
    cancelOngoingCapture(expanding, expandingSend);
    expect(expandingSend).toHaveBeenCalledWith({ type: "CANCEL_CAPTURE" });
  });
});

describe("dismissOngoingCapture", () => {
  it("leaves a parked muster attack alone: it shows as a flag badge, not the banner", () => {
    const state = createInitialState();
    state.pendingMusterAttacks = [{ targetX: 7, targetY: 8, fromX: 0, fromY: 0, musterTileKey: "0,0" }];

    dismissOngoingCapture(state);

    expect(state.dismissedCaptureStartAt).toBeUndefined();
    expect(state.pendingMusterAttacks).toEqual([{ targetX: 7, targetY: 8, fromX: 0, fromY: 0, musterTileKey: "0,0" }]);
  });

  it("dismisses the active capture by startAt once an attack has fired", () => {
    const state = createInitialState();
    state.capture = { startAt: 5_000, resolvesAt: 35_000, target: { x: 1, y: 1 } };

    dismissOngoingCapture(state);

    expect(state.dismissedCaptureStartAt).toBe(5_000);
  });
});
