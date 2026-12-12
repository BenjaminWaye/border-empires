import { describe, expect, it } from "vitest";
import { frontierBuildBlockedByReach, garrisonBlockedByReach } from "./reach-action-gate.js";

describe("reach action gate (mirrors the simulation's OUT_OF_REACH rules)", () => {
  it("blocks Garrison outside your reach except on tiles that make their own reach", () => {
    expect(garrisonBlockedByReach({}, false)).toBe(true);
    expect(garrisonBlockedByReach({}, true)).toBe(false);
    expect(garrisonBlockedByReach({ town: {} }, false)).toBe(false);
    expect(garrisonBlockedByReach({ dockId: "d1" }, false)).toBe(false);
    expect(garrisonBlockedByReach({ afc: {} }, false)).toBe(false);
    expect(garrisonBlockedByReach({ economicStructure: { type: "RELAY_BEACON" } }, false)).toBe(false);
  });

  // Owner rule 2026-12-12: a captured Hydrogarden outside reach was garrisonable from the FOOD warning's fix.
  it("blocks Garrison on captured buildings that make no reach", () => {
    expect(garrisonBlockedByReach({ economicStructure: { type: "HYDROGARDEN" } }, false)).toBe(true);
    expect(garrisonBlockedByReach({ economicStructure: { type: "HYDROGARDEN" } }, true)).toBe(false);
  });

  it("blocks a garrison-first build outside your reach, even inside a rival's reach", () => {
    expect(frontierBuildBlockedByReach({}, "HYDROGARDEN", { inOwnReach: false, inAnyReach: true })).toBe(true);
    expect(frontierBuildBlockedByReach({}, "RELAY_BEACON", { inOwnReach: false, inAnyReach: false })).toBe(true);
    expect(frontierBuildBlockedByReach({}, "HYDROGARDEN", { inOwnReach: true, inAnyReach: true })).toBe(false);
  });

  it("lets the siege ladder build inside anyone's reach, never in no-man's-land", () => {
    expect(frontierBuildBlockedByReach({}, "SIEGE_BATTERY", { inOwnReach: false, inAnyReach: true })).toBe(false);
    expect(frontierBuildBlockedByReach({}, "SIEGE_BATTERY", { inOwnReach: false, inAnyReach: false })).toBe(true);
  });
});
