import { describe, expect, it } from "vitest";
import { CLAIM_STRIPE_COUNT, claimStripeDrawn, claimStripeSegments, claimStripesReversed } from "./client-claim-stripes.js";

describe("claim stripes", () => {
  it("draws nothing at the start and every stripe whole at the end", () => {
    expect(claimStripeSegments(0, false)).toEqual([]);
    const done = claimStripeSegments(1, false);
    expect(done).toHaveLength(CLAIM_STRIPE_COUNT);
    for (let m = 0; m < CLAIM_STRIPE_COUNT; m += 1) expect(claimStripeDrawn(m, 1, false)).toBe(1);
  });

  it("draws the stripes in one after another from the claim's side", () => {
    const early = claimStripeSegments(0.2, false);
    expect(early.length).toBeGreaterThan(0);
    expect(early.length).toBeLessThan(CLAIM_STRIPE_COUNT);
    // From the top-left corner first; reversed, from the bottom-right.
    expect(claimStripeDrawn(0, 0.2, false)).toBeGreaterThan(claimStripeDrawn(CLAIM_STRIPE_COUNT - 1, 0.2, false));
    expect(claimStripeDrawn(CLAIM_STRIPE_COUNT - 1, 0.2, true)).toBeGreaterThan(claimStripeDrawn(0, 0.2, true));
    // Each stripe only ever grows.
    for (let m = 0; m < CLAIM_STRIPE_COUNT; m += 1) {
      expect(claimStripeDrawn(m, 0.6, false)).toBeGreaterThanOrEqual(claimStripeDrawn(m, 0.4, false));
    }
  });

  it("keeps every stripe on its hatch line inside the tile", () => {
    for (const seg of claimStripeSegments(0.7, false)) {
      for (const [x, y] of [[seg.x0, seg.y0], [seg.x1, seg.y1]] as const) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
      }
      expect(seg.x0 + seg.y0).toBeCloseTo(seg.x1 + seg.y1, 9);
    }
  });

  it("starts from the side the claim comes from", () => {
    expect(claimStripesReversed(undefined)).toBe(false);
    expect(claimStripesReversed({ dx: -1, dy: 0 })).toBe(false);
    expect(claimStripesReversed({ dx: 0, dy: -1 })).toBe(false);
    expect(claimStripesReversed({ dx: 1, dy: 0 })).toBe(true);
    expect(claimStripesReversed({ dx: 0, dy: 1 })).toBe(true);
  });
});
