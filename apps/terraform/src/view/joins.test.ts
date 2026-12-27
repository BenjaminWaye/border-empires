import { describe, expect, it } from "vitest";
import { neighbours } from "../rules/hex.js";
import type { Hex } from "../rules/types.js";
import { newGame } from "../rules/worldgen.js";
import { inThickWood, joinsOf } from "./joins.js";

const setup = (): { hexes: Hex[]; grid: ReturnType<typeof newGame>["grid"]; middle: number; around: readonly number[] } => {
  const { hexes, grid } = newGame(5, undefined);
  const middle = grid.width * 4 + 5;
  for (const hex of hexes) Object.assign(hex, { terrain: "land", owner: -1, piece: undefined });
  return { hexes, grid, middle, around: neighbours(grid, middle) };
};
const put = (hexes: Hex[], at: number, change: Partial<Hex>): void => { const hex = hexes[at]; if (hex) Object.assign(hex, change); };

describe("joinsOf", () => {
  it("lays one path between two of a House's buildings, and none to a rival's", () => {
    const { hexes, grid, middle, around } = setup();
    put(hexes, middle, { owner: 1, piece: { kind: "city" } });
    put(hexes, around[0] ?? 0, { owner: 1, piece: { kind: "building", project: "x" } });
    put(hexes, around[1] ?? 0, { owner: 2, piece: { kind: "building", project: "x" } });
    const paths = joinsOf(hexes, grid, [], new Map()).filter(({ what }) => what === "path");
    expect(paths).toHaveLength(6);
    expect(paths.every(({ hex }) => hex === middle || hex === around[0])).toBe(true);
  });

  it("gives a seaside city one harbour, and a thick wood a clearing", () => {
    const { hexes, grid, middle, around } = setup();
    put(hexes, middle, { owner: 1, piece: { kind: "city" } });
    around.slice(0, 2).forEach((n) => put(hexes, n, { terrain: "ocean" }));
    expect(joinsOf(hexes, grid, [], new Map()).map(({ what }) => what)).toEqual(["pier"]);
    put(hexes, middle, { piece: { kind: "forest" } });
    expect(inThickWood(hexes, grid, middle)).toBe(false);
    around.slice(0, 5).forEach((n) => put(hexes, n, { terrain: "land", owner: 1, piece: { kind: "forest" } }));
    expect(inThickWood(hexes, grid, middle)).toBe(true);
  });
});
