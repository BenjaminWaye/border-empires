import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { createRaidCampFinder } from "./client-raid-camp.js";

const tile = (x: number, ownershipState: "SETTLED" | "FRONTIER", ownerId = "barbarian-1"): [string, Tile] => [`${x},5`, { x, y: 5, terrain: "LAND", ownerId, ownershipState } as Tile];

// Six-player playtest 2027-01-01 (pt-warlord): five minutes of "Under attack" before the camp was found.
describe("the camp behind a raid", () => {
  it("is the nearest one seen near the raided tile, for Insurgents only", () => {
    const state = { tiles: new Map([tile(20, "SETTLED"), tile(14, "SETTLED"), tile(11, "FRONTIER"), tile(12, "SETTLED", "ai-1")]) };
    expect(createRaidCampFinder()(state, "barbarian-1", { x: 10, y: 5 })).toEqual({ x: 14, y: 5 });
    expect(createRaidCampFinder()(state, "ai-1", { x: 10, y: 5 })).toBeUndefined();
    expect(createRaidCampFinder()(state, "barbarian-1", { x: 200, y: 5 })).toBeUndefined();
  });

  it("moves on once that camp is taken", () => {
    const state = { tiles: new Map([tile(20, "SETTLED"), tile(14, "SETTLED")]) };
    const find = createRaidCampFinder();
    expect(find(state, "barbarian-1", { x: 10, y: 5 })).toEqual({ x: 14, y: 5 });
    state.tiles.set(...tile(14, "SETTLED", "me"));
    expect(find(state, "barbarian-1", { x: 10, y: 5 })).toEqual({ x: 20, y: 5 });
  });
});
