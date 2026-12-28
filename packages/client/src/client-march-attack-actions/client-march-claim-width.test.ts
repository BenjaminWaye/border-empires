import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { marchClaimTilesOnRoute } from "./client-march-claim-cost.js";

// What the simulation claims on open land, run through SimulationRuntime.tickMuster (2026-12-28): 45, 47, 46, 47 and 43
// tiles for these marches. Counting a 3x3 box round each point of the line made the diagonal 64 (review of PR 3411).
describe("how many tiles a march claims", () => {
  it.each([[15, 0, 45], [15, 4, 47], [15, 7, 46], [11, 15, 47], [15, 15, 43]])("to (+%i, +%i): about %i", (dx, dy, real) => {
    const tiles = new Map<string, Tile>();
    for (let x = 0; x <= 60; x += 1) for (let y = 0; y <= 60; y += 1) tiles.set(`${x},${y}`, { x, y, terrain: "LAND" } as Tile);
    const quoted = marchClaimTilesOnRoute({ tiles }, { x: 20, y: 20 }, { x: 20 + dx, y: 20 + dy }, (x, y) => `${x},${y}`).length;
    expect(Math.abs(quoted - real)).toBeLessThanOrEqual(6);
  });
});
