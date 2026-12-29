import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { marchClaimTilesOnRoute } from "./client-march-claim-cost.js";

// What the simulation claims on open land (muster-march-claim-path.test.ts): one tile a step, the target included.
// The sheet prices the ones on the way.
describe("how many tiles a march claims", () => {
  it.each([[10, 0], [10, 4], [8, 8], [11, 15]])("to (+%i, +%i): one a step", (dx, dy) => {
    const tiles = new Map<string, Tile>();
    for (let x = 0; x <= 60; x += 1) for (let y = 0; y <= 60; y += 1) tiles.set(`${x},${y}`, { x, y, terrain: "LAND" } as Tile);
    expect(marchClaimTilesOnRoute({ tiles }, { x: 20, y: 20 }, { x: 20 + dx, y: 20 + dy }, (x, y) => `${x},${y}`)).toHaveLength(Math.max(dx, dy) - 1);
  });
});
