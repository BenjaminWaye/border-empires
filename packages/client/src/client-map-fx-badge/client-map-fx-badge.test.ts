import { afterEach, describe, expect, it, vi } from "vitest";
import { stubBadgeCanvasDocument } from "./client-map-fx-badge.test-helpers.js";
import { badgePopScale, BADGE_CANVAS_HEIGHT, drawBadgeCanvas, splitBadgeText } from "./client-map-fx-badge.js";

describe("map fx badge", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("splits a signed amount from its unit", () => {
    expect(splitBadgeText("+50 manpower")).toEqual({ amount: "+50", unit: "manpower" });
    expect(splitBadgeText("−1,240 manpower")).toEqual({ amount: "−1,240", unit: "manpower" });
    expect(splitBadgeText("-657 pop")).toEqual({ amount: "-657", unit: "pop" });
    expect(splitBadgeText("Captured")).toEqual({ amount: "Captured", unit: "" });
  });

  // Regression: the label canvas was a fixed 512px, so "+50 manpower" at 96px ran off both edges.
  it("sizes the canvas to fit the whole label", () => {
    stubBadgeCanvasDocument(40);
    const short = drawBadgeCanvas("+5 pop", "#7fe08a");
    const long = drawBadgeCanvas("+1,250 manpower", "#7fe08a");
    expect(short.height).toBe(BADGE_CANVAS_HEIGHT);
    // amount 6 chars + unit 8 chars at 40px each, plus gap and padding.
    expect(long.width).toBeGreaterThan(14 * 40);
    expect(long.width).toBeGreaterThan(short.width);
  });

  it("pops in from a smaller size, overshoots, and settles at rest", () => {
    expect(badgePopScale(0)).toBeCloseTo(0.55);
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map(badgePopScale))).toBeGreaterThan(1);
    expect(badgePopScale(1)).toBe(1);
    expect(badgePopScale(3)).toBe(1);
  });
});
