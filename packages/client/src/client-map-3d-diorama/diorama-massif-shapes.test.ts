import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dioramaMassifAt, dioramaSpineAt } from "./diorama-massif.js";
import { setDioramaLayout } from "./diorama-slice-map.js";

// The massif recipe must hold for any arrangement of mountain tiles, not
// just the broad block of the coast slice. The "shapes" layout has a
// one-tile ridge (row 2, x 1..10), a lone peak (2,5) and a diagonal chain
// (10,9)-(13,12).
describe("massif on thin mountain shapes", () => {
  beforeAll(() => setDioramaLayout("shapes"));
  afterAll(() => setDioramaLayout("coast"));

  const highestNear = (x: number, z: number): number => {
    let best = 0;
    for (let dz = -0.4; dz <= 0.4; dz += 0.1) for (let dx = -0.4; dx <= 0.4; dx += 0.1) best = Math.max(best, dioramaMassifAt(x + dx, z + dz).rise);
    return best;
  };

  it("raises a one-tile-wide ridge into real rock, not a low hump", () => {
    for (const x of [2.5, 5.5, 8.5]) expect(highestNear(x, 2.5)).toBeGreaterThan(0.7);
  });

  it("raises a lone mountain tile into a peak", () => {
    expect(highestNear(2.5, 5.5)).toBeGreaterThan(0.6);
  });

  it("joins diagonal mountain tiles into one ridge", () => {
    // Midway between two tiles that touch only at a corner.
    expect(dioramaSpineAt(11, 10).distance).toBeLessThan(0.01);
    expect(highestNear(11, 10)).toBeGreaterThan(0.5);
  });

  it("leaves open grass clear of rock", () => {
    expect(dioramaMassifAt(6.5, 6.5).rock).toBe(0);
  });
});
