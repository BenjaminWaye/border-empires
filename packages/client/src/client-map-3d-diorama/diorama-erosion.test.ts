import { describe, expect, it } from "vitest";
import { erodeHeightGrid } from "./diorama-erosion.js";

const SIZE = 48;

/** A single cone standing on a flat plain. */
const cone = (): Float32Array => {
  const grid = new Float32Array(SIZE * SIZE);
  for (let z = 0; z < SIZE; z += 1) {
    for (let x = 0; x < SIZE; x += 1) grid[z * SIZE + x] = Math.max(0, 14 - Math.hypot(x - SIZE / 2, z - SIZE / 2));
  }
  return grid;
};

const run = (seed: number) => erodeHeightGrid(cone(), { width: SIZE, depth: SIZE, droplets: 4000, seed, carvable: () => true });

describe("diorama erosion", () => {
  it("carves the same shape for the same seed", () => {
    expect(Array.from(run(7).height)).toEqual(Array.from(run(7).height));
  });

  it("lowers the summit and never digs below the plain", () => {
    const { height } = run(7);
    expect(height[(SIZE / 2) * SIZE + SIZE / 2]).toBeLessThan(14);
    expect(Math.min(...height)).toBeGreaterThanOrEqual(-1e-4);
  });

  it("lays sediment down away from the summit", () => {
    const { sediment } = run(7);
    let settled = 0;
    for (const amount of sediment) settled += amount;
    expect(settled).toBeGreaterThan(0);
  });
});
