import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { marchClaimTilesOnRoute } from "./client-march-claim-cost.js";

// What the simulation claims (muster-march-claim-path.test.ts): one tile a step of its route, the target included.
describe("how many tiles a march claims", () => {
  const claims = (dx: number, dy: number, wall: ReadonlySet<string> = new Set()): Array<{ x: number; y: number }> => {
    const tiles = new Map<string, Tile>();
    for (let x = 0; x <= 60; x += 1) for (let y = 0; y <= 60; y += 1) tiles.set(`${x},${y}`, { x, y, terrain: wall.has(`${x},${y}`) ? "MOUNTAIN" : "LAND" } as Tile);
    return marchClaimTilesOnRoute({ tiles }, { x: 20, y: 20 }, { x: 20 + dx, y: 20 + dy }, (x, y) => `${x},${y}`);
  };

  it.each([[10, 0], [10, 4], [8, 8], [11, 15]])("to (+%i, +%i): one a step", (dx, dy) => {
    expect(claims(dx, dy)).toHaveLength(Math.max(dx, dy));
  });

  // Review of PR 3419: priced along the ruler line, a march round a ridge was quoted 8 claims and made 22.
  it("counts the way round a mountain ridge, as the simulation walks it", () => {
    const ridge = new Set(Array.from({ length: 31 }, (_, i) => `25,${5 + i}`));
    const path = claims(10, 0, ridge);
    expect(path).toHaveLength(32);
    expect(path.some((p) => ridge.has(`${p.x},${p.y}`))).toBe(false);
  });
});
