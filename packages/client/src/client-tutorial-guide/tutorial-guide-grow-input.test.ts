import { beforeEach, describe, expect, it } from "vitest";
import { tileKey } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { guideGrowExpandTargets, guideGrowOf, resetGuideGrowForTests } from "./tutorial-guide-grow-input.js";

const ME = "me";
const tile = (t: Partial<Tile> & { x: number; y: number }): Tile => ({ terrain: "LAND", ...t }) as Tile;
const mapOf = (tiles: Tile[]): Map<string, Tile> => new Map(tiles.map((t) => [tileKey(t.x, t.y), t]));

/** A garrisoned Town at (5,5) with its 8 support plots in the given states. */
const townWithRing = (plot: (x: number, y: number) => Partial<Tile>): Tile[] => {
  const tiles = [tile({ x: 5, y: 5, ownerId: ME, ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "TOWN" } as never })];
  for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) if (dx || dy) tiles.push(tile({ x: 5 + dx, y: 5 + dy, ...plot(5 + dx, 5 + dy) }));
  return tiles;
};

const stateOf = (tiles: Tile[]) => ({ ...createInitialState(), me: ME, homeTile: { x: 5, y: 5 }, tiles: mapOf(tiles) });

describe("Grow your town: guide input", () => {
  beforeEach(() => resetGuideGrowForTests());

  it("points Expand To at neutral land three tiles out over known neutral land, not next to the border", () => {
    const tiles = mapOf([tile({ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED" }), tile({ x: 1, y: 0 }), tile({ x: 2, y: 0 }), tile({ x: 3, y: 0 })]);
    expect(guideGrowExpandTargets(tiles, ME, { x: 0, y: 0 })).toEqual([{ x: 3, y: 0 }]);
    // Beyond reach it could be claimed but never garrisoned (fast playtest run 3, pt-grandparent).
    expect(guideGrowExpandTargets(tiles, ME, { x: 0, y: 0 }, new Set([tileKey(1, 0)]))).toEqual([]);
    expect(guideGrowExpandTargets(tiles, ME, { x: 0, y: 0 }, new Set([tileKey(3, 0)]))).toEqual([{ x: 3, y: 0 }]);
    // Sea on the way: no straight claim line, no target.
    tiles.set(tileKey(2, 0), tile({ x: 2, y: 0, terrain: "SEA" }));
    expect(guideGrowExpandTargets(tiles, ME, { x: 0, y: 0 })).toEqual([]);
    // Another House's land on the way: Expand To would attack, so no target.
    tiles.set(tileKey(2, 0), tile({ x: 2, y: 0, ownerId: "rival" }));
    expect(guideGrowExpandTargets(tiles, ME, { x: 0, y: 0 })).toEqual([]);
  });

  // Regression (fast playtest run 6, pt-grandparent): nothing was marked, so "Tap land inside your reach" had no Show me.
  it("points two tiles out when nothing three tiles out will do", () => {
    const tiles = mapOf([tile({ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED" }), tile({ x: 1, y: 0 }), tile({ x: 2, y: 0 }), tile({ x: 3, y: 0, terrain: "SEA" })]);
    expect(guideGrowExpandTargets(tiles, ME, { x: 0, y: 0 })).toEqual([{ x: 2, y: 0 }]);
    expect(guideGrowExpandTargets(tiles, ME, { x: 0, y: 0 }, new Set([tileKey(1, 0), tileKey(2, 0)]))).toEqual([{ x: 2, y: 0 }]);
  });

  // Regression (fast playtest runs 7 and 8, pt-grandparent): all land in reach was claimed, so the step stuck, then
  // pointed past it into "Ends outside your reach. Can't garrison it."
  it("is done, with nothing marked, once no land inside reach is free", () => {
    const state = stateOf([tile({ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED" }), tile({ x: 1, y: 0 }), tile({ x: 2, y: 0 }), tile({ x: 3, y: 0 })]);
    expect(guideGrowOf(state, [], false, new Set([tileKey(0, 0)]))).toMatchObject({ expandTargets: [], reachClaimed: true });
    // Review of PR 3417: a free rim one tile deep touches your land, so no line ends on it. It is still there to claim.
    expect(guideGrowOf(state, [], false, new Set([tileKey(0, 0), tileKey(1, 0)]))).toMatchObject({ expandTargets: [{ x: 1, y: 0 }], reachClaimed: false });
    expect(guideGrowOf(state, [], false, new Set([tileKey(3, 0)]))).toMatchObject({ expandTargets: [{ x: 3, y: 0 }], reachClaimed: false });
  });

  // Regression (fast playtest run 15, pt-grandparent): a coast landing whose reach was all claimed, with only a dock and
  // one tile beyond it, still said "Tap land inside your reach" with nothing marked.
  it("is done on a narrow coast too, and marks a free dock inside reach", () => {
    const state = stateOf([tile({ x: 0, y: 0, ownerId: ME, ownershipState: "SETTLED" }), tile({ x: 1, y: 0, dockId: "d1" }), tile({ x: 2, y: 0, terrain: "SEA" })]);
    expect(guideGrowOf(state, [], false, new Set([tileKey(0, 0)]))).toMatchObject({ expandTargets: [], reachClaimed: true });
    expect(guideGrowOf(state, [], false, new Set([tileKey(0, 0), tileKey(1, 0)]))).toMatchObject({ expandTargets: [{ x: 1, y: 0 }], reachClaimed: false });
  });

  // Six-player playtest 2026-12-31, pt-grandparent: an island all hers, and the step could never be done.
  it("knows when an island is all the player's, and when land is left on it", () => {
    const island = (last: Partial<Tile>) => {
      const tiles: Tile[] = [];
      for (let x = 9; x <= 13; x += 1) for (let y = 9; y <= 11; y += 1) tiles.push(tile({ x, y, terrain: "SEA" }));
      const land = [tile({ x: 10, y: 10, ownerId: ME, ownershipState: "SETTLED" }), tile({ x: 11, y: 10, ownerId: ME, ownershipState: "SETTLED", dockId: "d1" }), tile({ x: 12, y: 10, ...last })];
      return stateOf([...tiles, ...land]);
    };
    const reach = new Set([tileKey(10, 10), tileKey(11, 10), tileKey(12, 10)]);
    expect(guideGrowOf(island({ ownerId: ME, ownershipState: "FRONTIER" }), [], false, reach)).toMatchObject({ expandTargets: [], noLandLeft: true, reachClaimed: false });
    resetGuideGrowForTests();
    expect(guideGrowOf(island({}), [], false, reach)).toMatchObject({ expandTargets: [{ x: 12, y: 10 }], noLandLeft: false });
  });

  it("asks to Garrison the town's frontier plots, and to claim its neutral ones", () => {
    const state = stateOf(townWithRing((x) => (x === 6 ? { ownerId: ME, ownershipState: "FRONTIER" } : {})));
    const grow = guideGrowOf(state, [{ x: 5, y: 5 }], false);
    expect(grow.town).toEqual({ x: 5, y: 5 });
    expect(grow.garrisonTargets.length).toBe(3);
    expect(grow.claimTargets.length).toBe(3);
    expect(grow.ringGarrisoned).toBe(false);
  });

  it("counts the ring fed once a plot is garrisoned or being garrisoned, and sees a Farm Plot", () => {
    const state = stateOf(
      townWithRing((x, y) =>
        x === 4 && y === 4 ? { ownerId: ME, ownershipState: "SETTLED", economicStructure: { type: "FARM_PLOT", status: "under_construction" } as never } : x === 6 && y === 6 ? { ownerId: ME, ownershipState: "FRONTIER", optimisticPending: "settle" } : {}
      )
    );
    const grow = guideGrowOf(state, [{ x: 5, y: 5 }], false);
    expect(grow.ringGarrisoned).toBe(true);
    expect(grow.farmPlotOwned).toBe(true);
    expect(grow.garrisonTargets).toEqual([]);
  });

  it("sees an Expand To route of several tiles, and the town tapped or its screen open", () => {
    const state = stateOf(townWithRing(() => ({})));
    expect(guideGrowOf(state, [{ x: 5, y: 5 }], false)).toMatchObject({ expandQueued: false, townViewed: false });
    state.waypoint = [{ target: { x: 9, y: 5 }, plan: { expandCount: 1 } } as never];
    expect(guideGrowOf(state, [{ x: 5, y: 5 }], false).expandQueued).toBe(false);
    state.waypoint = [{ target: { x: 9, y: 5 }, plan: { expandCount: 3 } } as never];
    expect(guideGrowOf(state, [{ x: 5, y: 5 }], false).expandQueued).toBe(true);
    state.selected = { x: 5, y: 5 };
    expect(guideGrowOf(state, [{ x: 5, y: 5 }], false).townViewed).toBe(true);
    state.selected = undefined;
    expect(guideGrowOf(state, [{ x: 5, y: 5 }], true).townViewed).toBe(true);
    expect(guideGrowOf(state, [], true).townViewed).toBe(false);
  });
});
