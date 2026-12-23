import { describe, expect, it } from "vitest";

import { stripRetiredTileFields, withoutRetiredTileFields } from "./retired-tile-fields.js";

describe("retired tile fields", () => {
  it("drops a watchtower site from a stored tile and keeps everything else", () => {
    const stored = { x: 3, y: 4, terrain: "LAND", ownerId: "p1", watchtower: { activated: false }, watchtowerJson: "{}" };
    expect(withoutRetiredTileFields(stored)).toEqual({ x: 3, y: 4, terrain: "LAND", ownerId: "p1" });
  });

  it("hands back the same array and objects when nothing is retired", () => {
    const tiles = [{ x: 0, y: 0, terrain: "LAND" }];
    const result = stripRetiredTileFields(tiles);
    expect(result.tiles).toBe(tiles);
    expect(result.strippedTileCount).toBe(0);
  });

  it("counts the tiles it changed", () => {
    const result = stripRetiredTileFields([{ x: 0, y: 0, watchtower: { activated: true } }, { x: 1, y: 0 }]);
    expect(result.strippedTileCount).toBe(1);
    expect(result.tiles).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }]);
  });
});
