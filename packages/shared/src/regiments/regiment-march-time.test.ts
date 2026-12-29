import { describe, expect, it } from "vitest";
import { WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";
import { REGIMENT_MARCH_MS_PER_TILE, regimentMarchMs } from "./regiments.js";

describe("regimentMarchMs", () => {
  it("counts the longer side in tiles, at least one", () => {
    expect(regimentMarchMs(10, 10, 14, 12)).toBe(4 * REGIMENT_MARCH_MS_PER_TILE);
    expect(regimentMarchMs(10, 10, 10, 10)).toBe(REGIMENT_MARCH_MS_PER_TILE);
  });

  // Playtest 2026-12-29: "Trains 2 · here in 22m" from a home a few tiles away: it walked round the whole world.
  it("takes the short way over the map's seam", () => {
    expect(regimentMarchMs(WORLD_WIDTH - 2, 10, 3, 10)).toBe(5 * REGIMENT_MARCH_MS_PER_TILE);
    expect(regimentMarchMs(10, 1, 10, WORLD_HEIGHT - 1)).toBe(2 * REGIMENT_MARCH_MS_PER_TILE);
  });
});
