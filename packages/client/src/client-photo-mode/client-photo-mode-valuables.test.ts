import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { valuablesNear } from "./client-photo-mode-valuables.js";

const tile = (x: number, y: number, extra: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", lastChangedAt: 0, ...extra }) as Tile;

describe("valuablesNear", () => {
  it("lists towns, resources and buildings in the rectangle with their owners", () => {
    const tiles = new Map<string, Tile>(
      [
        tile(10, 10, { ownerId: "ai-1", town: {} as NonNullable<Tile["town"]> }),
        tile(11, 10, { ownerId: "ai-2" }),
        tile(12, 11, { resource: "FARM" }),
        tile(9, 9, { ownerId: "ai-3", fort: {} as NonNullable<Tile["fort"]>, economicStructure: {} as NonNullable<Tile["economicStructure"]> }),
        tile(20, 10, { ownerId: "ai-1", town: {} as NonNullable<Tile["town"]> }),
        // Inside the width but two rows down, past halfHeight.
        tile(10, 12, { ownerId: "ai-4", town: {} as NonNullable<Tile["town"]> })
      ].map((entry) => [`${entry.x},${entry.y}`, entry])
    );
    expect(valuablesNear(tiles, { x: 10, y: 10 }, { halfWidth: 2, halfHeight: 1 })).toEqual([
      { x: 9, y: 9, ownerId: "ai-3", kinds: ["fort", "economicStructure"] },
      { x: 10, y: 10, ownerId: "ai-1", kinds: ["town"] },
      { x: 12, y: 11, ownerId: null, kinds: ["resource"] }
    ]);
  });

  it("caps the extent so a bad argument can't scan the whole map", () => {
    const tiles = new Map<string, Tile>([["100,0", tile(100, 0, { town: {} as NonNullable<Tile["town"]> })]]);
    expect(valuablesNear(tiles, { x: 0, y: 0 }, { halfWidth: 1_000, halfHeight: Number.NaN })).toEqual([]);
  });
});
