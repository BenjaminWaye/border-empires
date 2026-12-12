import { describe, expect, it } from "vitest";
import { FX_UNDERLAY_OPACITY, FX_UNDERLAY_SHADE, fxChroma, fxGlowLargeness, fxSmoothstep, fxUnderlayOpacity, fxUnderlayRgb } from "./fx-glow-contrast.js";
import { fxHex } from "./fx-script.js";

const hueAngle = ([r, g, b]: readonly [number, number, number]): number => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

describe("fx glow contrast", () => {
  it("shades violet into a darker, more saturated violet of the same hue", () => {
    const violet = fxHex("#7a3bff");
    const shade = fxUnderlayRgb(violet);
    expect(Math.max(...shade)).toBeCloseTo(FX_UNDERLAY_SHADE, 5);
    expect(fxChroma(shade)).toBeGreaterThan(fxChroma(violet));
    expect(Math.abs(hueAngle(shade) - hueAngle(violet))).toBeLessThan(12);
  });

  it("keeps pale tints (lilac, mint) coloured rather than grey", () => {
    for (const pale of [fxHex("#c79bff"), fxHex("#9dffd0")]) {
      const shade = fxUnderlayRgb(pale);
      expect(fxChroma(shade)).toBeGreaterThan(fxChroma(pale) * 1.4);
    }
  });

  it("gives neutral colours no underlay and saturated ones the full underlay", () => {
    expect(fxUnderlayOpacity([1, 1, 1], 1)).toBe(0);
    expect(fxUnderlayOpacity([0.5, 0.5, 0.5], 1)).toBe(0);
    expect(fxUnderlayOpacity([0, 0, 0], 1)).toBe(0);
    expect(fxUnderlayOpacity(fxHex("#7a3bff"), 1)).toBeCloseTo(FX_UNDERLAY_OPACITY, 5);
    expect(fxUnderlayOpacity(fxHex("#7a3bff"), 0.5)).toBeCloseTo(FX_UNDERLAY_OPACITY * 0.5, 5);
  });

  it("treats spark-sized glows as small and fireballs as large", () => {
    expect(fxGlowLargeness(0.05)).toBe(0);
    expect(fxGlowLargeness(0.5)).toBe(1);
    expect(fxGlowLargeness(0.13)).toBeGreaterThan(0);
    expect(fxGlowLargeness(0.13)).toBeLessThan(1);
    expect(fxSmoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 5);
  });
});
