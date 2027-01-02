import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { marchClaimTiles } from "./client-march-claim-cost.js";

// Six-player playtest 2026-12-29 (pt-predator): a march on a town took land beside it that its sheet never priced.
describe("the land a march on a town takes beside it", () => {
  const claims = (goal: Partial<Tile>, mine: readonly string[] = []): number => {
    const tiles = new Map<string, Tile>();
    for (let x = 0; x <= 40; x += 1) for (let y = 0; y <= 40; y += 1) tiles.set(`${x},${y}`, { x, y, terrain: "LAND", ...(mine.includes(`${x},${y}`) ? { ownerId: "me" } : {}) } as Tile);
    tiles.set("25,20", { x: 25, y: 20, terrain: "LAND", ...goal } as Tile);
    return marchClaimTiles({ tiles, me: "me" }, { x: 20, y: 20 }, { x: 25, y: 20 }, (x, y) => `${x},${y}`).length;
  };
  const town = { ownerId: "foe", ownershipState: "SETTLED", town: {} } as unknown as Partial<Tile>;

  it("counts the second tile beside an enemy town", () => {
    expect(claims(town)).toBe(5);
  });
  it("counts only the way there when you hold a tile beside it, or the target is plain land", () => {
    expect(claims(town, ["26,20"])).toBe(4);
    expect(claims({ ownerId: "foe", ownershipState: "SETTLED" })).toBe(4);
  });
});
