import { describe, expect, it } from "vitest";
import { CLAIM_STRIPES_GLSL, claimStripeBands, claimStripeDrawn, claimStripesGlslHelpers, claimStripesReversed } from "./client-claim-stripes.js";

const inside = (band: readonly (readonly [number, number])[], u: number, v: number): boolean => {
  // Convex quad: same side of every edge.
  let sign = 0;
  for (let i = 0; i < band.length; i += 1) {
    const [ax, ay] = band[i]!;
    const [bx, by] = band[(i + 1) % band.length]!;
    const cross = (bx - ax) * (v - ay) - (by - ay) * (u - ax);
    if (cross !== 0) {
      if (sign !== 0 && Math.sign(cross) !== sign) return false;
      sign = Math.sign(cross);
    }
  }
  return true;
};

const drawnShare = (wx: number, wy: number, pairs: number, progress: number, reversed: boolean): number => {
  const bands = claimStripeBands(wx, wy, pairs, progress, reversed);
  const samples = 40;
  let hit = 0;
  for (let y = 0; y < samples; y += 1) {
    for (let x = 0; x < samples; x += 1) {
      const u = (x + 0.5) / samples;
      const v = (y + 0.5) / samples;
      if (bands.some((band) => inside(band, u, v))) hit += 1;
    }
  }
  return hit / (samples * samples);
};

describe("claim stripes (the claim draws the frontier hatch's own dashes in)", () => {
  it("reveals nothing at the start and the whole tile at the end, at every density", () => {
    for (const pairs of [4, 2, 1, 0.5, 0.25]) {
      for (const [wx, wy] of [[0, 0], [3, 7], [-2, 5]] as const) {
        expect(claimStripeBands(wx, wy, pairs, 0, false)).toEqual([]);
        expect(drawnShare(wx, wy, pairs, 1, false)).toBe(1);
        expect(drawnShare(wx, wy, pairs, 1, true)).toBe(1);
      }
    }
  });

  it("only ever grows, from the claim's side", () => {
    let last = 0;
    for (const progress of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const share = drawnShare(2, 3, 4, progress, false);
      expect(share).toBeGreaterThanOrEqual(last);
      last = share;
    }
    // From the top-left corner first; reversed, from the bottom-right.
    expect(claimStripeDrawn(0, 0.2, false)).toBeGreaterThan(claimStripeDrawn(1, 0.2, false));
    expect(claimStripeDrawn(1, 0.2, true)).toBeGreaterThan(claimStripeDrawn(0, 0.2, true));
    const early = claimStripeBands(2, 3, 4, 0.2, false).flat();
    expect(Math.min(...early.map(([u, v]) => u + v))).toBeLessThan(0.5);
  });

  it("starts from the side the claim comes from", () => {
    expect(claimStripesReversed(undefined)).toBe(false);
    expect(claimStripesReversed({ dx: -1, dy: 0 })).toBe(false);
    expect(claimStripesReversed({ dx: 0, dy: -1 })).toBe(false);
    expect(claimStripesReversed({ dx: 1, dy: 0 })).toBe(true);
    expect(claimStripesReversed({ dx: 0, dy: 1 })).toBe(true);
  });

  it("draws the 3D plate with the frontier hatch's own pattern and ladder", () => {
    // Regression: the plate drew its own fixed 4-pairs-per-tile solid stripes,
    // so a finished claim no longer matched the dashed frontier it became.
    expect(claimStripesGlslHelpers()).toContain("float frontierHatchPattern(");
    expect(CLAIM_STRIPES_GLSL).toContain("frontierHatchLevel( claimPos )");
  });
});
