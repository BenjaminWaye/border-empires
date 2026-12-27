// Owner 2026-12-23: "I want to see the health of each regiment on the flag".
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { musterFlagStatus } from "../client-muster-tile-actions.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";
import { flagRegimentsDisband, flagRegimentsLine, ownFlagRegiments, sendWeakestHomeRow, weakestFlagRegiment } from "./client-regiments-on-flag.js";
import { regimentBuildActions } from "./client-regiments-build-action.js";

const regiments = [
  { id: "a", homeX: 2, homeY: 0, size: 100 },
  { id: "b", homeX: 2, homeY: 0, size: 64 },
  { id: "c", homeX: 2, homeY: 0, size: 100 }
];

describe("a flag's regiments", () => {
  afterEach(() => resetClientRegiments());

  it("lists each one's health", () => {
    expect(flagRegimentsLine(regiments)).toBe("3 regiments here: 100 · 64 (lost 36) · 100");
    expect(flagRegimentsLine([regiments[1]!])).toBe("1 regiment here: 64 (lost 36)");
    expect(flagRegimentsLine(undefined)).toBe("");
  });

  it("says Disband walks them home, and what goes back to the pool", () => {
    expect(flagRegimentsDisband(regiments, 300)).toEqual({
      cost: "3 regiments go home",
      detail: "Remove the flag. Its 3 regiments walk home at the strength they have left, and 36 manpower returns to your pool."
    });
    expect(flagRegimentsDisband(undefined, 300)).toBeUndefined();
  });

  it("shows on the flag", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [] }, 1_000);
    const state = createInitialState();
    state.me = "me";
    const flag: Tile = { x: 10, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 264, mode: "HOLD", updatedAt: 0, regiments } };
    state.tiles.set("10,0", flag);
    expect(musterFlagStatus(flag, state, 264)).toBe("Strength 100 · 64 (lost 36) · 100.");
  });

  it("offers to send the weakest one home", () => {
    // Owner 2026-12-25: send one regiment home from the flag.
    expect(weakestFlagRegiment(regiments)?.id).toBe("b");
    expect(sendWeakestHomeRow(regiments)).toMatchObject({ label: "Send Weakest Home", cost: "64 of 100 · to (2, 0)" });
    expect(sendWeakestHomeRow([regiments[0]!])).toMatchObject({ label: "Send Regiment Home", cost: "to (2, 0)" });
    expect(sendWeakestHomeRow([regiments[0]!, regiments[2]!])).toMatchObject({ label: "Send One Home", cost: "to (2, 0)" });
    expect(sendWeakestHomeRow(undefined)).toBeUndefined();
  });

  // Playtest 2026-12-27: the row still named the fallen fort as where the regiment would go.
  it("says a regiment whose home fell goes to a town with room", () => {
    const row = sendWeakestHomeRow([regiments[0]!], () => true);
    expect(row).toMatchObject({ label: "Send Regiment Home", cost: "to a town with room" });
    expect(row?.detail).not.toContain("(2, 0)");
  });

  // Review 2026-12-25: a town's regiments on flags still take its places.
  it("count against their home's capacity in the Build list", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [] }, 1_000);
    const state = createInitialState();
    state.me = "me";
    state.manpower = 1_000;
    const town: Tile = { x: 2, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "TOWN" } } as Tile;
    state.tiles.set("2,0", town);
    state.tiles.set("10,0", { x: 10, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 100, mode: "HOLD", updatedAt: 0, regiments: [regiments[0]!] } });
    expect(ownFlagRegiments(state)).toHaveLength(1);
    expect(regimentBuildActions(town, state)[0]).toMatchObject({ disabled: true, disabledReason: "Town is full · 1 of 1" });
  });
});
