import { describe, expect, it } from "vitest";
import { frontierBuildBlockedByReach, garrisonBlockedByReach, garrisonExemptionTile } from "./reach-action-gate.js";

describe("reach action gate (mirrors the simulation's OUT_OF_REACH rules)", () => {
  it("blocks Garrison outside your reach except on tiles that make their own reach", () => {
    expect(garrisonBlockedByReach({}, false)).toBe(true);
    expect(garrisonBlockedByReach({}, true)).toBe(false);
    expect(garrisonBlockedByReach({ town: {} }, false)).toBe(false);
    expect(garrisonBlockedByReach({ dockId: "d1" }, false)).toBe(false);
    expect(garrisonBlockedByReach({ afc: {} }, false)).toBe(false);
    // Owner rule 2026-12-15: a relic makes dock-radius reach once garrisoned.
    expect(garrisonBlockedByReach({ naturalWonder: { type: "WARPRESS" } }, false)).toBe(false);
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

  // The sim garrisons an AFC/relic site from its centre, so a footprint tile takes the centre's exemption.
  it("judges a landmark footprint tile by its centre's exemption", () => {
    const tiles = new Map<string, { x: number; y: number; terrain: string; naturalWonder?: object }>();
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) tiles.set(`${10 + dx},${10 + dy}`, { x: 10 + dx, y: 10 + dy, terrain: "LAND" });
    tiles.get("10,10")!.naturalWonder = { type: "WARPRESS" };
    tiles.set("20,20", { x: 20, y: 20, terrain: "LAND" });
    expect(garrisonBlockedByReach(garrisonExemptionTile(tiles, tiles.get("11,9")!), false)).toBe(false);
    expect(garrisonBlockedByReach(garrisonExemptionTile(tiles, tiles.get("20,20")!), false)).toBe(true);
  });
});
