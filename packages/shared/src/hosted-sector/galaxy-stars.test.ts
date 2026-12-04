import { describe, expect, it } from "vitest";

import {
  GALAXY_BASE_STAR_COUNT,
  GALAXY_CORE_RADIUS,
  GALAXY_MIN_FREE_STARS,
  GALAXY_STAR_GROWTH_STEP,
  galaxyStarCount,
  galaxyStarPoint,
  isGalaxyStarIndex,
  pickFreeGalaxyStar
} from "./galaxy-stars.js";

describe("galaxy stars", () => {
  it("places every star inside the disc, clear of the Core, the same way every time", () => {
    for (let index = 0; index < 5_000; index += 1) {
      const point = galaxyStarPoint(index);
      const r = Math.hypot(point.x, point.y);
      expect(r).toBeGreaterThanOrEqual(GALAXY_CORE_RADIUS - 1e-9);
      expect(r).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs(point.z)).toBeLessThan(0.1);
    }
    expect(galaxyStarPoint(42)).toEqual(galaxyStarPoint(42));
    expect(galaxyStarPoint(42)).not.toEqual(galaxyStarPoint(43));
  });

  it("starts at the base count and grows as the unclaimed stars run low, never moving a star", () => {
    expect(galaxyStarCount([])).toBe(GALAXY_BASE_STAR_COUNT);
    const almostFull = Array.from({ length: GALAXY_BASE_STAR_COUNT - GALAXY_MIN_FREE_STARS }, (_, star) => star);
    expect(galaxyStarCount(almostFull)).toBe(GALAXY_BASE_STAR_COUNT);
    const oneMore = [...almostFull, GALAXY_BASE_STAR_COUNT - GALAXY_MIN_FREE_STARS];
    expect(galaxyStarCount(oneMore)).toBe(GALAXY_BASE_STAR_COUNT + GALAXY_STAR_GROWTH_STEP);
    // A held star beyond the count (one the galaxy had when it was bigger) keeps the galaxy that big.
    expect(galaxyStarCount([5_000])).toBeGreaterThan(5_000);
  });

  it("picks a free star from a seed, never a held one", () => {
    const held = new Set<number>();
    for (let n = 0; n < 2_000; n += 1) {
      const star = pickFreeGalaxyStar(held, `s-${n}`);
      expect(held.has(star)).toBe(false);
      expect(star).toBeLessThan(galaxyStarCount(held));
      held.add(star);
    }
    expect(pickFreeGalaxyStar([], "s-a")).toBe(pickFreeGalaxyStar([], "s-a"));
  });

  it("accepts only whole, bounded star indexes", () => {
    expect(isGalaxyStarIndex(0)).toBe(true);
    expect(isGalaxyStarIndex(1_199)).toBe(true);
    for (const value of [-1, 1.5, "3", null, undefined, Number.NaN, 1_000_000]) expect(isGalaxyStarIndex(value)).toBe(false);
  });
});
