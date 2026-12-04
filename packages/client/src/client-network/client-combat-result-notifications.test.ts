import { beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { announcePredictedCombatOutcome, notifyCombatResult } from "./client-combat-result-notifications.js";

const deps = (title: string, tone: "success" | "warn") => ({
  keyFor: (x: number, y: number) => `${x},${y}`,
  combatResolutionAlert: () => ({ title, detail: "", tone }),
  wasPredictedCombatAlreadyShown: () => false,
  appendFeedEntry: vi.fn(),
  showCaptureAlert: vi.fn()
});
const noContext = { targetTileBefore: undefined, originTileBefore: undefined };

beforeEach(() => resetActionMarkers());

describe("a fight's result on the map", () => {
  // Regression (first-15 r4, pt-warlord): a won attack on Insurgent land was recorded off the alert card, so
  // once the battle screen closed the map never said whether it worked; the result reached only the Chronicle.
  it("marks the target tile with a win or a loss", () => {
    const state = createInitialState();
    notifyCombatResult(state, { attackType: "ATTACK", attackerWon: true, defenderOwnerId: "barbarian-1", target: { x: 4, y: 5 } }, noContext, undefined, deps("Victory", "success"));
    notifyCombatResult(state, { attackType: "ATTACK", attackerWon: false, defenderOwnerId: "elin", target: { x: 7, y: 1 } }, noContext, undefined, deps("Attack Beaten Back", "warn"));
    expect(pendingActionMarkers().map(({ x, y, label }) => ({ x, y, label }))).toEqual([
      { x: 4, y: 5, label: "Victory" },
      { x: 7, y: 1, label: "Beaten back" }
    ]);
  });

  it("leaves claims of empty land and garrisons to their own confirmations", () => {
    const state = createInitialState();
    notifyCombatResult(state, { attackType: "EXPAND", attackerWon: true, target: { x: 4, y: 5 } }, noContext, undefined, deps("Territory Claimed", "success"));
    notifyCombatResult(state, { attackType: "SETTLE", attackerWon: true, defenderOwnerId: "me", target: { x: 4, y: 5 } }, noContext, undefined, deps("Garrison Established", "success"));
    expect(pendingActionMarkers()).toHaveLength(0);
  });

  // Regression (owner, 2026-12-04): a lost attack drew the big "Attack Beaten Back" card over the map on top of
  // the "Beaten back" marker on its tile. The marker reports it now; the battle screen reads it off-card.
  it("reports a lost attack with markers, not the alert card", () => {
    const state = createInitialState();
    const d = { ...deps("Attack Beaten Back", "warn"), combatResolutionAlert: () => ({ title: "Attack Beaten Back", detail: "lost our launch tile (3, 3)", tone: "warn" as const, manpowerLoss: 60 }) };
    notifyCombatResult(state, {
      attackType: "ATTACK", attackerWon: false, defenderOwnerId: "barbarian-1", commandId: "c-1",
      origin: { x: 3, y: 3 }, target: { x: 4, y: 3 }, changes: [{ x: 3, y: 3, ownerId: "barbarian-1" }]
    }, noContext, undefined, d);
    expect(d.showCaptureAlert).not.toHaveBeenCalled();
    expect(state.captureAlert).toBeUndefined();
    expect(d.appendFeedEntry).toHaveBeenCalledWith(expect.objectContaining({ title: "Attack Beaten Back", feedOnly: true }));
    expect(state.offCardAlert).toMatchObject({ title: "Attack Beaten Back", tone: "warn", manpowerLoss: 60 });
    expect(pendingActionMarkers().map(({ x, y, label }) => ({ x, y, label }))).toEqual([
      { x: 4, y: 3, label: "Beaten back" },
      { x: 3, y: 3, label: "Launch tile lost" }
    ]);
  });

  // Same regression on the predicted path: the result locked at combat start is finalized by the client
  // (client-action-flow.ts) and the server's copy is then skipped as already shown, so this drew the card too.
  it("finalizes a predicted lost attack with markers, not the alert card", () => {
    const state = createInitialState();
    const d = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    announcePredictedCombatOutcome(state, {
      attackType: "ATTACK", attackerWon: false, defenderOwnerId: "barbarian-1",
      origin: { x: 533, y: 184 }, target: { x: 534, y: 184 }, changes: [{ x: 533, y: 184, ownerId: "barbarian-1" }]
    }, undefined, { title: "Attack Beaten Back", detail: "lost our launch tile (533, 184)", tone: "warn", manpowerLoss: 60 }, d);
    expect(d.showCaptureAlert).not.toHaveBeenCalled();
    expect(d.pushFeed).toHaveBeenCalledWith("lost our launch tile (533, 184)", "combat", "warn");
    expect(state.offCardAlert).toMatchObject({ title: "Attack Beaten Back", tone: "warn", focusX: 534, focusY: 184 });
    expect(pendingActionMarkers().map(({ x, y, label }) => ({ x, y, label }))).toEqual([
      { x: 534, y: 184, label: "Beaten back" },
      { x: 533, y: 184, label: "Launch tile lost" }
    ]);
  });

  it("still shows the card for a loss with no marker (a claim of empty land that failed)", () => {
    const state = createInitialState();
    const d = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    announcePredictedCombatOutcome(state, { attackType: "EXPAND", attackerWon: false, target: { x: 1, y: 1 } }, undefined,
      { title: "Attack Beaten Back", detail: "x", tone: "warn" }, d);
    expect(d.showCaptureAlert).toHaveBeenCalledTimes(1);
    expect(pendingActionMarkers()).toHaveLength(0);
  });
});
