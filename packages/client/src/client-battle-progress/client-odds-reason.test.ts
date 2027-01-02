import { describe, expect, it } from "vitest";
import type { TileCombatBreakdown } from "../client-types.js";
import { attackOddsReason, defenceOddsReason, waitOutHoldLine } from "./client-odds-reason.js";

const breakdown = (winChance: number): TileCombatBreakdown => ({
  winChance,
  attacker: { base: 10, infrastructure: [], infrastructureMult: 1, effectiveBase: 10, battle: [{ label: "River crossing", mult: 0.8 }], battleMult: 0.8, effective: 8 },
  defender: { base: 10, infrastructure: [{ label: "Umbrite Weapons Factory", mult: 1.02 }], infrastructureMult: 1, effectiveBase: 10, battle: [{ label: "Attacker missing Umbrite Weapons Factory", mult: 2 }], battleMult: 2, effective: 20 }
});

describe("why the odds are what they are", () => {
  // Owner 2027-01-01: "Says nothing about why I am likely to loose" (19%, against a House with the one factory they lacked).
  it("names what makes an attack a likely loss, worst first", () => {
    expect(attackOddsReason(breakdown(0.19))).toBe("You have no Umbrite Weapons Factory: their strength ×2 · River crossing: ×1.3 for them");
  });

  it("says nothing of a likely win, or before the odds are in", () => {
    expect(attackOddsReason(breakdown(0.8))).toBe("");
    expect(attackOddsReason(breakdown(0.19), 0.7)).toBe("");
    expect(attackOddsReason(undefined)).toBe("");
  });

  it("explains a tile about to be lost from the server's factors", () => {
    const factors = [{ label: "Garrisoned tile", mult: 0.77 }, { label: "Target missing Umbrite Weapons Factory", mult: 2 }];
    expect(defenceOddsReason(factors, 0.95)).toBe("You have no Umbrite Weapons Factory: their strength ×2");
    expect(defenceOddsReason(factors, 0.3)).toBe("");
  });

  it("counts a fresh capture's minute down, but not land a flag holds", () => {
    const held = { ownershipState: "FRONTIER" as const, ownerId: "ai-1", captureHoldUntil: 20_000 };
    expect(waitOutHoldLine(held, 1_000)).toContain("19s");
    expect(waitOutHoldLine(held, 20_000)).toBe("");
    expect(waitOutHoldLine({ ...held, muster: { ownerId: "ai-1" } } as never, 1_000)).toBe("");
  });
});
