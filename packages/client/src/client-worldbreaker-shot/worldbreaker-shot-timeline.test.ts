import { describe, expect, it } from "vitest";
import { SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS } from "@border-empires/game-domain";
import { WORLDBREAKER_CHARGE_SEC, WORLDBREAKER_IMPACT_SEC, WORLDBREAKER_SHAKE_TOTAL_MS, worldbreakerShakeIntensity } from "./worldbreaker-shot-timeline.js";
import { worldShake2DKeyframes } from "./client-map-2d-world-shake.js";

describe("Worldbreaker Shot timeline", () => {
  it("lands the shell when the server lands the blast, after the charge", () => {
    expect(WORLDBREAKER_IMPACT_SEC * 1000).toBe(SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS);
    expect(WORLDBREAKER_CHARGE_SEC).toBeGreaterThan(1.5);
    expect(WORLDBREAKER_CHARGE_SEC).toBeLessThan(WORLDBREAKER_IMPACT_SEC);
  });

  it("rumbles through the charge, then shakes hardest at impact and dies away", () => {
    const impactMs = WORLDBREAKER_IMPACT_SEC * 1000;
    const midCharge = worldbreakerShakeIntensity(WORLDBREAKER_CHARGE_SEC * 500);
    expect(midCharge).toBeGreaterThan(0);
    expect(midCharge).toBeLessThan(0.2);
    expect(worldbreakerShakeIntensity(impactMs)).toBe(1);
    expect(worldbreakerShakeIntensity(impactMs + 1000)).toBeLessThan(0.5);
    expect(worldbreakerShakeIntensity(WORLDBREAKER_SHAKE_TOTAL_MS)).toBe(0);
  });

  it("2D shake keyframes run to rest from wherever the frame caught up", () => {
    const frames = worldShake2DKeyframes(120);
    expect(frames[0]?.offset).toBe(0);
    expect(frames[frames.length - 1]).toMatchObject({ offset: 1 });
    expect(frames.some((frame) => frame.transform !== "translate(0.00px, 0.00px) scale(1.0000)")).toBe(true);
    expect(worldShake2DKeyframes(WORLDBREAKER_SHAKE_TOTAL_MS + 1)).toEqual([]);
  });
});
