import { describe, expect, it } from "vitest";
import { createLandingMap, isBorderEdge, stepLandingMap } from "./client-auth-landing-map.js";

describe("landing map", () => {
  it("draws the same world for the same seed", () => {
    const a = createLandingMap(30, 20, 5, 42);
    const b = createLandingMap(30, 20, 5, 42);
    stepLandingMap(a, 3);
    stepLandingMap(b, 3);
    expect(a.owner).toEqual(b.owner);
    expect(a.water).toEqual(b.water);
  });

  it("places one starting tile per House on land", () => {
    const map = createLandingMap(30, 20, 5, 7);
    expect(map.houses).toBe(5);
    for (let h = 0; h < 5; h += 1) {
      const tiles = map.owner.flatMap((o, i) => (o === h ? [i] : []));
      expect(tiles).toHaveLength(1);
      expect(map.water[tiles[0]!]).toBe(false);
    }
  });

  it("grows only onto free land next to a House's own tiles, until it stops", () => {
    const map = createLandingMap(24, 16, 4, 3);
    let steps = 0;
    while (stepLandingMap(map, 2) > 0) steps += 1;
    expect(steps).toBeGreaterThan(0);
    map.owner.forEach((o, i) => {
      if (map.water[i]) expect(o).toBe(-1);
    });
    // Every claimed tile is connected to another tile of its House (no jumps).
    map.owner.forEach((o, i) => {
      if (o < 0 || map.owner.filter((x) => x === o).length === 1) return;
      const x = i % map.cols;
      const near = [i - 1, i + 1, i - map.cols, i + map.cols].filter(
        (n) => n >= 0 && n < map.owner.length && (Math.abs((n % map.cols) - x) <= 1)
      );
      expect(near.some((n) => map.owner[n] === o)).toBe(true);
    });
    expect(stepLandingMap(map, 2)).toBe(0);
  });

  it("marks a border only between different owners", () => {
    const map = createLandingMap(4, 1, 0, 1);
    map.water.fill(false);
    map.owner.splice(0, 4, 0, 0, 1, -1);
    expect(isBorderEdge(map, 0, 1)).toBe(false);
    expect(isBorderEdge(map, 1, 2)).toBe(true);
    expect(isBorderEdge(map, 2, 3)).toBe(true);
    expect(isBorderEdge(map, 3, 2)).toBe(false);
  });
});
