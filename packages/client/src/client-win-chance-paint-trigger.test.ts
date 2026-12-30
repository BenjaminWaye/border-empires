import { describe, expect, it } from "vitest";
import { describeMarchWinChance, tilesAlongLine, triggerWinChancePaintOnMarchArm, winChanceEntriesAlongLine } from "./client-win-chance-paint-trigger.js";
import type { ClientState } from "./client-state/client-state.js";
import type { Tile } from "./client-types.js";

type TestState = Pick<ClientState, "tiles" | "winChancePaint" | "me">;

const keyFor = (x: number, y: number): string => `${x},${y}`;

describe("tilesAlongLine", () => {
  it("returns a single point when origin equals target", () => {
    expect(tilesAlongLine(3, 3, 3, 3)).toEqual([{ x: 3, y: 3 }]);
  });

  it("includes both endpoints on a horizontal line", () => {
    expect(tilesAlongLine(0, 0, 3, 0)).toEqual([
      { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }
    ]);
  });

  it("includes both endpoints on a diagonal line", () => {
    expect(tilesAlongLine(0, 0, 3, 3)).toEqual([
      { x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }
    ]);
  });

  it("includes both endpoints regardless of direction", () => {
    const forward = tilesAlongLine(0, 0, 4, 2);
    expect(forward[0]).toEqual({ x: 0, y: 0 });
    expect(forward[forward.length - 1]).toEqual({ x: 4, y: 2 });
    const backward = tilesAlongLine(4, 2, 0, 0);
    expect(backward[0]).toEqual({ x: 4, y: 2 });
    expect(backward[backward.length - 1]).toEqual({ x: 0, y: 0 });
  });
});

describe("triggerWinChancePaintOnMarchArm", () => {
  const enemyTile: Tile = { ownerId: "enemy-1", terrain: "LAND" } as Tile;
  const ownTile: Tile = { ownerId: "me", terrain: "LAND" } as Tile;
  const neutralTile: Tile = { terrain: "LAND" } as Tile;

  const stateWith = (tiles: Map<string, Tile>): TestState => ({
    tiles,
    winChancePaint: undefined,
    me: "me"
  });

  it("no-ops when the target is unexplored", () => {
    const state = stateWith(new Map());
    triggerWinChancePaintOnMarchArm(state, 0, 0, 3, 0, "unexplored", keyFor, 1000);
    expect(state.winChancePaint).toBeUndefined();
  });

  it("labels a freshly captured FRONTIER tile still holding ground as a real fight, not a sure win", () => {
    const held = { ownerId: "enemy-1", terrain: "LAND", ownershipState: "FRONTIER", captureHoldUntil: Date.now() + 60_000 } as Tile;
    const plain = { ownerId: "enemy-1", terrain: "LAND", ownershipState: "FRONTIER" } as Tile;
    const state = stateWith(new Map([[keyFor(1, 0), held], [keyFor(2, 0), plain]]));
    triggerWinChancePaintOnMarchArm(state, 0, 0, 2, 0, "visible", keyFor, 1000);
    const byX = new Map(state.winChancePaint?.entries.map((e) => [e.x, e.winChance]));
    expect(byX.get(1)).toBeLessThan(1);
    expect(byX.get(2)).toBe(1);
  });

  it("no-ops when origin equals target", () => {
    const state = stateWith(new Map());
    triggerWinChancePaintOnMarchArm(state, 2, 2, 2, 2, "visible", keyFor, 1000);
    expect(state.winChancePaint).toBeUndefined();
  });

  it("labels only enemy-owned tiles crossed by the line, never the origin or the player's own/neutral tiles", () => {
    const tiles = new Map<string, Tile>([
      [keyFor(0, 0), ownTile], // origin -- never labeled even though it's along the line
      [keyFor(1, 0), enemyTile],
      [keyFor(2, 0), neutralTile], // no owner -- skipped
      [keyFor(3, 0), enemyTile]
    ]);
    const state = stateWith(tiles);
    triggerWinChancePaintOnMarchArm(state, 0, 0, 3, 0, "visible", keyFor, 1000);
    expect(state.winChancePaint?.entries.map((e) => ({ x: e.x, y: e.y }))).toEqual([
      { x: 1, y: 0 },
      { x: 3, y: 0 }
    ]);
  });

  // Regression: a garrisoned march target was labeled 31% on the map while
  // the tile menu (server ATTACK_PREVIEW, with both sides' tech/factory/war-
  // industry modifiers) showed 71% -- the label used the modifier-less estimate.
  it("scores the target from the server's preview odds when one is passed", () => {
    const settled = { ownerId: "enemy-1", terrain: "LAND", ownershipState: "SETTLED" } as Tile;
    const state = stateWith(new Map([[keyFor(1, 0), settled], [keyFor(2, 0), settled]]));
    triggerWinChancePaintOnMarchArm(state, 0, 0, 2, 0, "visible", keyFor, 1000, { committedManpower: 60, baseMusterCost: 60 }, (x) => (x === 2 ? 0.71 : undefined));
    const byX = new Map(state.winChancePaint?.entries.map((e) => [e.x, e.winChance]));
    expect(byX.get(2)).toBeCloseTo(0.71, 6);
    expect(byX.get(1)).toBeLessThan(0.5); // no server odds for it yet: the client estimate
  });

  // Regression (Android playtest 2026-12-07): a tile on the way read 37% while the player's real odds were far
  // higher -- only the target used the server's odds; every tile on the way kept the modifier-less estimate.
  it("scores a tile on the way from its own server preview odds once they arrive", () => {
    const settled = { ownerId: "enemy-1", terrain: "LAND", ownershipState: "SETTLED" } as Tile;
    const state = stateWith(new Map([[keyFor(1, 0), settled], [keyFor(2, 0), settled]]));
    const server = new Map([[1, 0.83], [2, 0.71]]);
    triggerWinChancePaintOnMarchArm(state, 0, 0, 2, 0, "visible", keyFor, 1000, { committedManpower: 60, baseMusterCost: 60 }, (x) => server.get(x));
    const byX = new Map(state.winChancePaint?.entries.map((e) => [e.x, e.winChance]));
    expect(byX.get(1)).toBeCloseTo(0.83, 6);
    expect(byX.get(2)).toBeCloseTo(0.71, 6);
  });

  it("sets an expiry in the future", () => {
    const tiles = new Map<string, Tile>([[keyFor(1, 0), enemyTile]]);
    const state = stateWith(tiles);
    triggerWinChancePaintOnMarchArm(state, 0, 0, 1, 0, "visible", keyFor, 1000);
    expect(state.winChancePaint?.expiresAt).toBeGreaterThan(1000);
  });
});

// Regression: the March To confirm sheet's slider showed no win chance at all
// -- the odds only appeared as labels painted along the arrow on the map.
describe("describeMarchWinChance", () => {
  const stateWith = (tiles: Array<[string, Tile]>): Pick<ClientState, "tiles" | "me"> => ({ tiles: new Map(tiles), me: "me" });
  const settledEnemy = (x: number, y: number): Tile => ({ x, y, ownerId: "enemy-1", terrain: "LAND", ownershipState: "SETTLED" }) as Tile;
  const percentIn = (text: string): number => Number(/Win chance (\d+)%/.exec(text)?.[1]);

  it("reports the target's win chance and the manpower committed", () => {
    const state = stateWith([["2,0", settledEnemy(2, 0)]]);
    const text = describeMarchWinChance(state, { x: 2, y: 0 }, keyFor, { committedManpower: 60, baseMusterCost: 60 });
    expect(text).toMatch(/^Win chance \d+% at \(2, 0\)/);
    expect(text).toContain("60 manpower spent, win or lose");
  });

  it("rises as the slider commits more manpower", () => {
    const state = stateWith([["2,0", settledEnemy(2, 0)]]);
    const at = (committedManpower: number) =>
      percentIn(describeMarchWinChance(state, { x: 2, y: 0 }, keyFor, { committedManpower, baseMusterCost: 60 }));
    expect(at(120)).toBeGreaterThan(at(60));
  });

  it("uses the server's preview odds as the base when passed", () => {
    const state = stateWith([["2,0", settledEnemy(2, 0)]]);
    expect(percentIn(describeMarchWinChance(state, { x: 2, y: 0 }, keyFor, { committedManpower: 60, baseMusterCost: 60 }, { winChance: 0.71 }))).toBe(71);
  });

  it("says extra manpower does nothing against plain frontier ground", () => {
    const state = stateWith([["2,0", { x: 2, y: 0, ownerId: "enemy-1", terrain: "LAND", ownershipState: "FRONTIER" } as Tile]]);
    expect(describeMarchWinChance(state, { x: 2, y: 0 }, keyFor, { committedManpower: 120, baseMusterCost: 60 })).toContain("extra manpower doesn't change the odds here");
  });

  // Regression (playtest run 6, 2026-12-02): the sheet scaled a camp tile's odds by the commitment, showing
  // 81% where the tile's own Launch Attack, and the simulation's roll, said 37%.
  it("shows the rolled odds, not commitment-scaled ones, where commitment doesn't apply", () => {
    const camp = { x: 2, y: 0, ownerId: "barbarian-1", terrain: "LAND", ownershipState: "BARBARIAN" } as Tile;
    const state = stateWith([["2,0", camp]]);
    const at = (committedManpower: number) =>
      percentIn(describeMarchWinChance(state, { x: 2, y: 0 }, keyFor, { committedManpower, baseMusterCost: 150 }, { winChance: 0.37 }));
    expect(at(1_050)).toBe(37);
    expect(at(150)).toBe(37);
  });

  it("labels the arrow with the rolled odds too, not commitment-scaled ones, on a camp tile", () => {
    const camp = { x: 2, y: 0, ownerId: "barbarian-1", terrain: "LAND", ownershipState: "BARBARIAN" } as Tile;
    const label = (committedManpower: number) =>
      winChanceEntriesAlongLine(stateWith([["2,0", camp]]), 0, 0, 2, 0, keyFor, { committedManpower, baseMusterCost: 150 }, () => 0.37)[0]?.winChance;
    expect(label(1_050)).toBeCloseTo(0.37);
  });

  it("points at the arrow's labels when the target itself isn't enemy-held", () => {
    const state = stateWith([["2,0", { terrain: "LAND" } as Tile]]);
    expect(describeMarchWinChance(state, { x: 2, y: 0 }, keyFor, { committedManpower: 60, baseMusterCost: 60 })).toContain("isn't enemy-held");
  });
});
