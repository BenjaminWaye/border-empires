import { describe, expect, it } from "vitest";
import {
  DEFAULT_FRONTIER_HATCH,
  frontierHatchDashAt,
  frontierHatchGlsl,
  frontierHatchMeanOpacity,
  frontierHatchPairs,
  frontierHatchRepeatTiles
} from "./client-frontier-hatch-pattern.js";

const hatch = DEFAULT_FRONTIER_HATCH;
const ladder = [4, 2, 1, 0.5, 0.25];

describe("frontier hatch pattern (owner 2026-12-14: dashes grow and spread out as you zoom out)", () => {
  it("steps down the density ladder as tiles shrink on screen, so dashes keep their screen size", () => {
    // Regression: the hatch was a fixed 4 pairs per tile at every zoom, so
    // zoomed out it went sub-pixel and faded to a flat tint.
    expect(frontierHatchPairs(hatch, 400)).toBe(4);
    expect(frontierHatchPairs(hatch, 60)).toBe(2);
    expect(frontierHatchPairs(hatch, 30)).toBe(1);
    expect(frontierHatchPairs(hatch, 6)).toBe(0.25);
    expect(frontierHatchPairs(hatch, 1)).toBe(0.25);
    for (let px = 4; px < 400; px += 3) {
      const pairs = frontierHatchPairs(hatch, px);
      if (pairs > hatch.minStripePairsPerTile && pairs < hatch.stripePairsPerTile) {
        const spacingPx = px / (pairs * Math.SQRT2);
        expect(spacingPx).toBeGreaterThanOrEqual(hatch.screenSpacingPx - 1e-9);
        expect(spacingPx).toBeLessThan(hatch.screenSpacingPx * 2);
      }
    }
  });

  it("repeats every frontierHatchRepeatTiles whole tiles at each step, so 2D can bake it", () => {
    for (const pairs of ladder) {
      const repeat = frontierHatchRepeatTiles(pairs);
      for (let i = 0; i < 400; i += 1) {
        const x = (i * 0.0731) % 7;
        const y = (i * 0.1937) % 5;
        const here = frontierHatchDashAt(hatch, x, y, pairs);
        expect(frontierHatchDashAt(hatch, x + repeat, y, pairs)).toBe(here);
        expect(frontierHatchDashAt(hatch, x, y + repeat, pairs)).toBe(here);
      }
    }
  });

  it("is broken into dashes covering about a quarter of the ground", () => {
    for (const pairs of ladder) {
      const repeat = frontierHatchRepeatTiles(pairs);
      const samples = 160;
      let on = 0;
      for (let y = 0; y < samples; y += 1) {
        for (let x = 0; x < samples; x += 1) on += frontierHatchDashAt(hatch, ((x + 0.5) / samples) * repeat, ((y + 0.5) / samples) * repeat, pairs);
      }
      const expected = 2 * hatch.stripeHalfWidth * 2 * hatch.dashHalfLength;
      expect(on / (samples * samples)).toBeCloseTo(expected, 1);
    }
  });

  it("fades to the dashes' true mean opacity, not the half-and-half stripes' average", () => {
    // Regression (PR #3318 review): the sub-pixel fade target stayed (gap + stripe) / 2,
    // ~60% brighter than dashes covering a quarter of the ground.
    const samples = 200;
    let sum = 0;
    for (let y = 0; y < samples; y += 1) {
      for (let x = 0; x < samples; x += 1) {
        const dash = frontierHatchDashAt(hatch, (x + 0.5) / samples, (y + 0.5) / samples, 1);
        sum += hatch.gapOpacity + (hatch.stripeOpacity - hatch.gapOpacity) * dash;
      }
    }
    expect(frontierHatchMeanOpacity(hatch)).toBeCloseTo(sum / (samples * samples), 2);
    expect(frontierHatchMeanOpacity(hatch)).toBeLessThan((hatch.gapOpacity + hatch.stripeOpacity) / 2 - 0.1);
  });

  it("antialiases from n-free derivatives, so a per-pixel ladder step draws no seam line", () => {
    // Regression (PR #3318 review): fwidth( t ) with t = (x + y) * n saw the jump in n
    // between neighbouring pixels where the ladder steps and blurred a line across the hatch.
    const source = frontierHatchGlsl(hatch);
    expect(source).not.toMatch(/fwidth\( t \)|fwidth\( along \)|fwidth\( \( p\.x \+ p\.y \) \* n \)/);
    expect(source).toContain("fwidth( p.x + p.y ) * n");
    expect(source).toContain("fwidth( p.x - p.y ) * n");
  });

  it("gives the shader the same constants", () => {
    const source = frontierHatchGlsl(hatch);
    expect(source).toContain(hatch.stripeHalfWidth.toFixed(4));
    expect(source).toContain(hatch.dashHalfLength.toFixed(4));
    expect(source).toContain((hatch.screenSpacingPx * Math.SQRT2).toFixed(4));
  });
});
