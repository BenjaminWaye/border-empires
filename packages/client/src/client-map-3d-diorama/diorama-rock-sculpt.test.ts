import { describe, expect, it } from "vitest";
import { dioramaRockBake, dioramaRockSculptAt } from "./diorama-rock-sculpt.js";

describe("diorama rock sculpt", () => {
  it("stands above the plain on mountain tiles and is absent on open grass", () => {
    expect(dioramaRockSculptAt(2.5, 1.5).rise).toBeGreaterThan(1);
    expect(dioramaRockSculptAt(8.5, 10.5).rock).toBe(0);
  });

  it("breaks the rock into pieces: height does not rise evenly up a slope", () => {
    const steps: number[] = [];
    for (let x = 1; x < 4; x += 0.02) steps.push(Math.abs(dioramaRockSculptAt(x + 0.02, 1.5).rise - dioramaRockSculptAt(x, 1.5).rise));
    const sorted = [...steps].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    expect(Math.max(...steps)).toBeGreaterThan(median * 3);
  });

  it("bakes maps that stay inside 0..1", () => {
    const bake = dioramaRockBake();
    expect(bake.shape.length).toBe(bake.width * bake.depth * 4);
    let low = 1;
    let high = 0;
    for (let i = 0; i < bake.shape.length; i += 97) {
      low = Math.min(low, bake.shape[i] ?? 0);
      high = Math.max(high, bake.shape[i] ?? 0);
    }
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeLessThanOrEqual(1);
  });
});
