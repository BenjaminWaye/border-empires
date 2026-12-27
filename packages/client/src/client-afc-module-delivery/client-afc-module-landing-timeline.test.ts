import { describe, expect, it } from "vitest";
import { AFC_MODULE_LEAD_MS, AFC_MODULE_TOUCHDOWN_MS, afcModuleBrakeIntensity, afcModuleHeight, afcModuleStreakAlpha, isAfcModuleFalling } from "./client-afc-module-landing-timeline.js";

describe("AFC module landing timeline", () => {
  it("waits for the camera, then only ever comes down, ending seated", () => {
    expect(afcModuleHeight(0)).toBe(1);
    expect(afcModuleHeight(AFC_MODULE_LEAD_MS)).toBe(1);
    let last = 1;
    for (let age = AFC_MODULE_LEAD_MS; age <= AFC_MODULE_TOUCHDOWN_MS; age += 10) {
      const height = afcModuleHeight(age);
      expect(height).toBeLessThanOrEqual(last);
      expect(last - height).toBeLessThan(0.05); // no jump
      last = height;
    }
    expect(afcModuleHeight(AFC_MODULE_TOUCHDOWN_MS)).toBeCloseTo(0);
  });

  it("has burnt out and cut its engines by touchdown", () => {
    expect(afcModuleStreakAlpha(AFC_MODULE_TOUCHDOWN_MS)).toBe(0);
    expect(afcModuleBrakeIntensity(AFC_MODULE_TOUCHDOWN_MS)).toBe(0);
    expect(isAfcModuleFalling(AFC_MODULE_TOUCHDOWN_MS - 1)).toBe(true);
    expect(isAfcModuleFalling(AFC_MODULE_TOUCHDOWN_MS)).toBe(false);
  });
});
