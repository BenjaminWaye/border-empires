import type { HouseChargeView } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { charterRoadGap, charterRoadGapHint } from "./client-house-charges-road-gap.js";

const charter = (extra: Partial<HouseChargeView> = {}): HouseChargeView => ({
  id: "c", kind: "CHARTER", title: "Road", rarity: "COMMON", renown: 1, kept: true, held: false, size: 0, searchCircle: { x: 0, y: 0, radius: 1 },
  targets: [{ key: "town:1,5", name: "A", x: 1, y: 5 }, { key: "town:7,5", name: "B", x: 7, y: 5 }], ...extra
});

/** A strip of land from 1,5 to 7,5, garrisoned except `open`; `sea` tiles are water. */
const strip = (open: number[], sea: number[] = [], tier = "TOWN") => {
  const tiles = new Map<string, Tile>();
  for (let x = 1; x <= 7; x += 1) {
    tiles.set(`${x},5`, {
      x, y: 5, terrain: sea.includes(x) ? "SEA" : "LAND", ownerId: "me", ownershipState: open.includes(x) ? "FRONTIER" : "SETTLED",
      ...(x === 1 || x === 7 ? { town: { populationTier: tier } } : {})
    } as Tile);
  }
  return { tiles, me: "me" };
};

describe("how many tiles a Charter's road lacks (fast playtest run 14, pt-oldphone)", () => {
  it("counts the claimed tiles nobody garrisoned", () => {
    expect(charterRoadGapHint(charter(), strip([4]))).toBe("1 tile of the road is not garrisoned.");
    expect(charterRoadGapHint(charter(), strip([3, 5]))).toBe("2 tiles of the road are not garrisoned.");
  });

  it("takes the way that lacks the fewest tiles, corners included", () => {
    const state = strip([3, 4, 5]);
    for (const [x, y] of [[3, 6], [4, 7]] as const) state.tiles.set(`${x},${y}`, { x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile);
    state.tiles.set("5,6", { x: 5, y: 6, terrain: "LAND" } as Tile);
    expect(charterRoadGap(charter(), state)).toBe(1);
  });

  // Review of PR 3437: the server's road also runs over docks.
  it("follows a dock's sea lane, as the server's road does", () => {
    const state = strip([6], [4]);
    expect(charterRoadGap(charter(), state)).toBeUndefined();
    expect(charterRoadGap(charter(), { ...state, dockPairs: [{ ax: 5, ay: 5, bx: 3, by: 5 }] })).toBe(1);
  });

  it("gives no count it cannot stand by", () => {
    expect(charterRoadGap(charter(), strip([]))).toBeUndefined();
    expect(charterRoadGap(charter(), strip([], [4]))).toBeUndefined();
    expect(charterRoadGap(charter(), strip([4], [], "SETTLEMENT"))).toBeUndefined();
    expect(charterRoadGap(charter(), strip([7]))).toBeUndefined();
    expect(charterRoadGap(charter({ held: true }), strip([4]))).toBeUndefined();
    expect(charterRoadGap(charter({ crossWater: true }), strip([4]))).toBeUndefined();
    expect(charterRoadGapHint(charter({ kept: false }), strip([4]))).toBeUndefined();
  });

  it("counts again when the map changes", () => {
    const state = { ...strip([4, 5]), tilesRevision: 1 };
    expect(charterRoadGapHint(charter(), state)).toContain("2 tiles");
    state.tiles.set("4,5", { ...state.tiles.get("4,5")!, ownershipState: "SETTLED" });
    state.tilesRevision = 2;
    expect(charterRoadGapHint(charter(), state)).toContain("1 tile ");
  });
});
