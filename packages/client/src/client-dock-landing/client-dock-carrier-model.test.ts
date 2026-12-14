import { describe, expect, it } from "vitest";
import { buildCarrierHull, buildCarrierRamp } from "./client-dock-carrier-model.js";

describe("dock carrier model", () => {
  it("merges every part into finite geometry", () => {
    for (const [key, geometry] of [...Object.entries(buildCarrierHull()), ...Object.entries(buildCarrierRamp())]) {
      const positions = Array.from(geometry.getAttribute("position").array);
      expect(positions.length, key).toBeGreaterThan(0);
      expect(positions.every(Number.isFinite), key).toBe(true);
    }
  });

  it("keeps the troop bay clear where the marines walk out (deck top y = 0.055, |x| < 0.14, ahead of the roof beam)", () => {
    for (const [key, geometry] of Object.entries(buildCarrierHull())) {
      const p = geometry.getAttribute("position");
      for (let i = 0; i < p.count; i += 1) {
        const inBay = Math.abs(p.getX(i)) < 0.14 && p.getY(i) > 0.056 && p.getY(i) < 0.16 && p.getZ(i) > 0.0 && p.getZ(i) < 0.28;
        expect(inBay, `${key} vertex ${i}`).toBe(false);
      }
    }
  });
});
