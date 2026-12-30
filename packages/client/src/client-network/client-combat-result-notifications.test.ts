import { beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import type { Tile } from "../client-types.js";
import { announcePredictedCombatOutcome, combatResultMarkerLabel, isPrizeLabel, notifyCombatResult } from "./client-combat-result-notifications.js";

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

  it("names a captured AFC instead of a plain Victory", () => {
    const afcTile = { x: 4, y: 5, terrain: "LAND" as const, ownerId: "elin", afc: { ownerId: "elin", status: "active" as const } };
    notifyCombatResult(createInitialState(), { attackType: "ATTACK", attackerWon: true, defenderOwnerId: "elin", target: { x: 4, y: 5 } }, { targetTileBefore: afcTile, originTileBefore: undefined }, undefined, deps("Victory", "success"));
    expect(pendingActionMarkers().map(({ label }) => label)).toEqual(["AFC captured"]);
  });

  // Fast playtest run 3, pt-warlord: bringing down a rival's Relay Beacon said "Victory" like any field.
  it("names a destroyed Relay Beacon", () => {
    const won = { attackType: "ATTACK", attackerWon: true, pillagedGold: 2 };
    const beacon = (status: string): Tile => ({ x: 4, y: 5, terrain: "LAND", ownerId: "elin", economicStructure: { ownerId: "elin", type: "RELAY_BEACON", status } }) as Tile;
    expect(combatResultMarkerLabel(won, "elin", beacon("active"))).toBe("Relay Beacon destroyed · +2 coin");
    expect(combatResultMarkerLabel(won, "elin", beacon("under_construction"))).toBe("Victory · +2 coin");
    expect(combatResultMarkerLabel({ ...won, attackerWon: false }, "elin", beacon("active"))).toBe("Beaten back");
  });

  it("leaves claims of empty land and garrisons to their own confirmations", () => {
    const state = createInitialState();
    notifyCombatResult(state, { attackType: "EXPAND", attackerWon: true, target: { x: 4, y: 5 } }, noContext, undefined, deps("Territory Claimed", "success"));
    notifyCombatResult(state, { attackType: "SETTLE", attackerWon: true, defenderOwnerId: "me", target: { x: 4, y: 5 } }, noContext, undefined, deps("Garrison Established", "success"));
    expect(pendingActionMarkers()).toHaveLength(0);
  });

  // Regression (owner, 2026-12-04): a lost attack drew the big "Attack Beaten Back" card over the map on top of
  // the "Beaten back" marker on its tile. The marker reports it now (a lost launch tile included); the battle screen reads it off-card.
  it("reports a lost attack with its Beaten back marker, not the alert card", () => {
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
      { x: 4, y: 3, label: "Beaten back" }
    ]);
  });

  // Same regression on the predicted path: the result locked at combat start is finalized by the client
  // (client-action-flow.ts) and the server's copy is then skipped as already shown. Runs the real feed, whose
  // mirror (client-feed-alert-surface.ts) would put a "Combat" card back for a plain warn entry.
  it("finalizes a predicted lost attack with its Beaten back marker, not the alert card", () => {
    const state = createInitialState();
    const d = { showCaptureAlert: vi.fn() };
    announcePredictedCombatOutcome(state, {
      attackType: "ATTACK", attackerWon: false, defenderOwnerId: "barbarian-1",
      origin: { x: 533, y: 184 }, target: { x: 534, y: 184 }, changes: [{ x: 533, y: 184, ownerId: "barbarian-1" }]
    }, undefined, { title: "Attack Beaten Back", detail: "lost our launch tile (533, 184)", tone: "warn", manpowerLoss: 60 }, d);
    expect(d.showCaptureAlert).not.toHaveBeenCalled();
    expect(state.captureAlert).toBeUndefined();
    expect(state.feed[0]).toMatchObject({ text: "lost our launch tile (533, 184)", severity: "warn", feedOnly: true });
    expect(state.offCardAlert).toMatchObject({ title: "Attack Beaten Back", tone: "warn", focusX: 534, focusY: 184 });
    expect(pendingActionMarkers().map(({ x, y, label }) => ({ x, y, label }))).toEqual([{ x: 534, y: 184, label: "Beaten back" }]);
  });

  it("still shows the card for a loss with no marker (a claim of empty land that failed)", () => {
    const state = createInitialState();
    const d = { showCaptureAlert: vi.fn() };
    announcePredictedCombatOutcome(state, { attackType: "EXPAND", attackerWon: false, target: { x: 1, y: 1 } }, undefined,
      { title: "Attack Beaten Back", detail: "x", tone: "warn" }, d);
    expect(d.showCaptureAlert).toHaveBeenCalledTimes(1);
    expect(pendingActionMarkers()).toHaveLength(0);
  });

  // A flag's own auto-fire must not take the battle screen's one result slot from a fight the player watches.
  it("marks a flag auto-fire loss without recording it for the battle screen", () => {
    const state = createInitialState();
    const watched = { title: "Attack Beaten Back", detail: "watched", until: Date.now() + 10_000, tone: "warn" as const, focusX: 10, focusY: 10 };
    state.offCardAlert = watched;
    const d = deps("Attack Beaten Back", "warn");
    notifyCombatResult(state, {
      attackType: "ATTACK", attackerWon: false, defenderOwnerId: "barbarian-1", commandId: "territory-auto:muster-advance:f1:1",
      target: { x: 40, y: 40 }, origin: { x: 39, y: 40 }, changes: []
    }, noContext, "39,40", d);
    expect(state.offCardAlert).toBe(watched);
    expect(d.showCaptureAlert).not.toHaveBeenCalled();
    expect(pendingActionMarkers().map(({ label }) => label)).toEqual(["Beaten back"]);
  });

  // Fast playtest run 3, pt-predator and pt-warlord: a lost strike and a taken camp both passed without saying what they came to.
  it("says what a fight cost or won, and names a taken camp", () => {
    const camp = { x: 1, y: 1, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" } as Tile;
    const label = (msg: Record<string, unknown>, before?: Tile) => combatResultMarkerLabel({ attackType: "ATTACK", ...msg }, "barbarian-1", before);
    expect(label({ attackerWon: false, manpowerDelta: -305 })).toBe("Beaten back · −305 MP");
    expect(label({ attackerWon: true, pillagedGold: 35 }, camp)).toBe("Camp taken · +35 coin");
    expect(label({ attackerWon: true, pillagedGold: 35 }, { ...camp, dockId: "d1" } as Tile)).toBe("Victory · +35 coin");
    expect(label({ attackerWon: true }, { ...camp, ownershipState: "FRONTIER" })).toBe("Victory");
    // Run 9, pt-explorer: the march that won back a town said only "Victory".
    const town = (populationTier: string): Tile => ({ ...camp, town: { name: "Lothlenvale", populationTier } }) as Tile;
    expect(label({ attackerWon: true, pillagedGold: 10 }, town("TOWN"))).toBe("Lothlenvale taken · +10 coin");
    expect(isPrizeLabel(label({ attackerWon: true }, town("TOWN"))!)).toBe(true);
    expect(label({ attackerWon: true }, town("SETTLEMENT"))).toBe("Victory");
    const beacon = { ...camp, ownerId: "ai-1", economicStructure: { type: "RELAY_BEACON", status: "active" } } as unknown as Tile;
    expect(isPrizeLabel(label({ attackerWon: true }, beacon)!)).toBe(true);
    expect(isPrizeLabel("Victory")).toBe(false);
  });
});
