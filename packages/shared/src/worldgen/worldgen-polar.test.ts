import { afterEach, describe, expect, it } from "vitest";

import { WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";
import { isPolarRow, isWhitePolarPeakAt, polarRidgeAt, polarTileIsMountain } from "./worldgen-polar.js";
import { setWorldgenVersionState } from "./worldgen-version.js";

// Owner, 2026-12-14: the poles are snow land with white mountains, long
// stretches blocked off by a ridge, not 22 rows of solid mountain. New
// seasons only; v13 and older keep the mountains.
describe("polar bands", () => {
  afterEach(() => setWorldgenVersionState(1));
  const SEED = 9001;
  const polarRows = Array.from({ length: WORLD_HEIGHT }, (_, y) => y).filter((y) => isPolarRow(y, WORLD_HEIGHT));

  const mountainShare = (): number => {
    let mountains = 0;
    for (const y of polarRows) for (let x = 0; x < WORLD_WIDTH; x++) if (polarTileIsMountain(x, y, SEED, WORLD_HEIGHT)) mountains += 1;
    return mountains / (polarRows.length * WORLD_WIDTH);
  };

  it("are solid mountain up to v13", () => {
    setWorldgenVersionState(13);
    expect(mountainShare()).toBe(1);
    expect(isWhitePolarPeakAt(3, WORLD_HEIGHT)).toBe(false);
  });

  it("are snow land from v14, mostly open, with white mountains", () => {
    setWorldgenVersionState(14);
    const share = mountainShare();
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.5);
    expect(isWhitePolarPeakAt(3, WORLD_HEIGHT)).toBe(true);
    expect(isWhitePolarPeakAt(WORLD_HEIGHT - 1, WORLD_HEIGHT)).toBe(true);
    expect(isWhitePolarPeakAt(11, WORLD_HEIGHT)).toBe(false);
  });

  it("block long stretches with a seam ridge at least six rows thick, with passes between them", () => {
    setWorldgenVersionState(14);
    const ridge = Array.from({ length: WORLD_WIDTH }, (_, x) => polarRidgeAt(x, SEED));
    const blocked = ridge.filter(Boolean).length / WORLD_WIDTH;
    expect(blocked).toBeGreaterThan(0.35);
    expect(blocked).toBeLessThan(0.8);
    const runs: boolean[][] = [];
    for (const value of ridge) (runs.at(-1)?.[0] === value ? runs.at(-1)! : (runs.push([]), runs.at(-1)!)).push(value);
    expect(Math.max(...runs.filter((run) => run[0]).map((run) => run.length))).toBeGreaterThanOrEqual(30);
    expect(runs.filter((run) => !run[0]).length).toBeGreaterThanOrEqual(3);
    // Every ridge column has six mountain rows in a row across the seam.
    for (let x = 0; x < WORLD_WIDTH; x++) {
      if (!ridge[x]) continue;
      let best = 0;
      let current = 0;
      for (let y = -11; y < 11; y++) {
        current = polarTileIsMountain(x, y, SEED, WORLD_HEIGHT) ? current + 1 : 0;
        best = Math.max(best, current);
      }
      expect(best).toBeGreaterThanOrEqual(6);
    }
  });
});
