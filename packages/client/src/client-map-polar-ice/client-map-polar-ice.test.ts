import { describe, expect, it } from "vitest";

import { isPolarIceRow, isPolarIceTile } from "./client-map-polar-ice.js";

// 2026-12-13: the polar bands (rows 0-10 and 309-319 of a 320-row world) drew
// as 22 rows of identical peaks across the clips' frames.
describe("polar ice cap rows", () => {
  it("covers the polar band beyond a two-row ridge, wrapping in y", () => {
    const ice = Array.from({ length: 320 }, (_, y) => y).filter((y) => isPolarIceRow(y, 320, 11));
    expect(ice).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 311, 312, 313, 314, 315, 316, 317, 318, 319]);
    expect(isPolarIceRow(-1, 320, 11)).toBe(true);
    expect(isPolarIceRow(329, 320, 11)).toBe(false);
  });

  it("only turns mountain into ice: a removed polar mountain is land again", () => {
    expect(isPolarIceTile("MOUNTAIN", 3)).toBe(true);
    expect(isPolarIceTile("LAND", 3)).toBe(false);
    expect(isPolarIceTile("MOUNTAIN", 10)).toBe(false);
    expect(isPolarIceTile("MOUNTAIN", 160)).toBe(false);
  });
});
