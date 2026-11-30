import { beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { notifyCombatResult } from "./client-combat-result-notifications.js";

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
});
