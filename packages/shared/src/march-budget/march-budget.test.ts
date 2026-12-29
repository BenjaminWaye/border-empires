import { describe, expect, it } from "vitest";
import { marchCommitAfterStep, marchStepCommit } from "./march-budget.js";

// Regression (fast playtest run 6, pt-warlord): 1,050 committed at a town all went on the tile in front of it.
describe("march budget", () => {
  const settled = { ownershipState: "SETTLED" };
  it("gives a garrisoned tile on the way a quarter of the march, or double its floor when that is more", () => {
    expect(marchStepCommit(settled, 1_050, 60, 0)).toBe(263);
    expect(marchStepCommit(settled, 300, 60, 0)).toBe(120);
    expect(marchStepCommit(settled, 100, 60, 0)).toBe(100);
    expect(marchStepCommit(settled, 60, 150, 0)).toBe(150);
    expect(marchStepCommit(settled, undefined, 120, 0)).toBeUndefined();
  });
  it("leaves undefended frontier uncommitted, as before", () => {
    expect(marchStepCommit({ ownershipState: "FRONTIER" }, 1_050, 15, 0)).toBeUndefined();
  });
  it("takes off only what the pool can't put back", () => {
    expect(marchCommitAfterStep({ commit: 1_050, spent: 240, held: 1_050, pool: 0, targetFloor: 120 })).toBe(810);
    expect(marchCommitAfterStep({ commit: 1_050, spent: 240, held: 1_050, pool: 500, targetFloor: 120 })).toBe(1_050);
    // Still filling: 800 in hand and pool short of 1,050 from the start; only the 240 comes off.
    expect(marchCommitAfterStep({ commit: 1_050, spent: 240, held: 300, pool: 500, targetFloor: 120 })).toBe(810);
  });
  it("keeps the target's floor, and never raises a commitment", () => {
    expect(marchCommitAfterStep({ commit: 300, spent: 240, held: 300, pool: 0, targetFloor: 120 })).toBe(120);
    expect(marchCommitAfterStep({ commit: 60, spent: 60, held: 60, pool: 0, targetFloor: 150 })).toBe(60);
  });
});
