import { describe, expect, it } from "vitest";
import { WORLD_WIDTH } from "../world-size.js";
import { findAlliedMusterGroundPath, isAlliedMusterGroundPathIntact, isMusterGround, type MusterGroundLookup } from "./muster-allied-ground.js";

type Cell = { owner: string; settled?: boolean };
const lookupFor = (cells: Record<string, Cell>, anchored: boolean): MusterGroundLookup => ({
  playerId: "me",
  allies: new Set(["ally"]),
  landOwnerAt: (x, y) => cells[`${x},${y}`]?.owner,
  ...(anchored ? { isAnchorAt: (x: number, y: number) => cells[`${x},${y}`]?.settled === true } : {})
});
const id = (x: number, y: number) => y * WORLD_WIDTH + x;

describe("allied muster ground routes", () => {
  it("returns the shortest route from the flag to the player's land, across the world's wrap", () => {
    const cells: Record<string, Cell> = { "0,5": { owner: "ally" }, [`${WORLD_WIDTH - 1},5`]: { owner: "me", settled: true } };
    expect(findAlliedMusterGroundPath(0, 5, lookupFor(cells, false))).toEqual([id(0, 5), id(WORLD_WIDTH - 1, 5)]);
  });

  it("with anchors, walks through the player's unanchored land and ends only on an anchor", () => {
    // ally flag (1,0) | my frontier (2,0) | my settled (3,0)
    const cells: Record<string, Cell> = { "1,0": { owner: "ally" }, "2,0": { owner: "me" }, "3,0": { owner: "me", settled: true } };
    expect(findAlliedMusterGroundPath(1, 0, lookupFor(cells, true))).toEqual([id(1, 0), id(2, 0), id(3, 0)]);
    delete cells["3,0"];
    expect(findAlliedMusterGroundPath(1, 0, lookupFor(cells, true))).toBeUndefined();
    expect(isMusterGround(1, 0, lookupFor(cells, false))).toBe(true); // without anchors any land of mine ends it
  });

  it("re-checks a kept route against the live map", () => {
    const cells: Record<string, Cell> = { "1,0": { owner: "ally" }, "2,0": { owner: "ally" }, "3,0": { owner: "me", settled: true } };
    const route = findAlliedMusterGroundPath(1, 0, lookupFor(cells, true))!;
    expect(isAlliedMusterGroundPathIntact(route, lookupFor(cells, true))).toBe(true);
    cells["3,0"] = { owner: "me" };
    expect(isAlliedMusterGroundPathIntact(route, lookupFor(cells, true))).toBe(false);
    cells["3,0"] = { owner: "me", settled: true };
    cells["2,0"] = { owner: "enemy" };
    expect(isAlliedMusterGroundPathIntact(route, lookupFor(cells, true))).toBe(false);
  });

  it("refuses a start tile that is not an ally's", () => {
    const cells: Record<string, Cell> = { "1,0": { owner: "enemy" }, "2,0": { owner: "me", settled: true } };
    expect(findAlliedMusterGroundPath(1, 0, lookupFor(cells, true))).toBeUndefined();
  });
});
