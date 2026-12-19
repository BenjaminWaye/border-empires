// Review of PR 3356: a Town is never in the biota list (it needs none), so Town -> City got no Unruly warning.
import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { nextTierBiotaShortfall } from "./client-town-biota-forecast.js";
import { townActiveVivariumCount, townNextTierBiotaShortfall } from "./client-town-next-tier-biota.js";

const town = { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: "Aelwatch", type: "MARKET", populationTier: "TOWN", population: 150_000 } } as Tile;
const vivarium = (x: number, status = "active"): Tile =>
  ({ x, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "VIVARIUM", status } }) as Tile;

describe("Town -> City biota forecast", () => {
  it("is short with no sites and no Vivarium", () => {
    expect(nextTierBiotaShortfall("5,5", "CITY", undefined, 0, 0)).toEqual({ received: 0, needed: 1 });
  });

  it("is covered by its own Vivarium", () => {
    expect(nextTierBiotaShortfall("5,5", "CITY", undefined, 0, 1)).toBeUndefined();
  });

  it("is only possibly short when the listed towns use every site slot", () => {
    const listed = [{ tileKey: "9,9", received: 2, needed: 3, manpowerTier: "GREAT_CITY" as const }];
    expect(nextTierBiotaShortfall("5,5", "CITY", listed, 1, 0)).toEqual({ received: 0, needed: 1, possible: true });
  });

  it("is supplied from spare site slots", () => {
    const listed = [{ tileKey: "9,9", received: 1, needed: 1, manpowerTier: "CITY" as const }];
    expect(nextTierBiotaShortfall("5,5", "CITY", listed, 1, 0)).toBeUndefined();
  });

  it("counts only active Vivaria in the town's own ring", () => {
    const state = createInitialState();
    state.me = "me";
    for (const tile of [town, vivarium(6), vivarium(4, "under_construction")]) state.tiles.set(`${tile.x},${tile.y}`, tile);
    expect(townActiveVivariumCount(state.tiles, town, "me")).toBe(1);
    expect(townNextTierBiotaShortfall(state, town, "CITY")).toBeUndefined();
    state.tiles.delete("6,5");
    expect(townNextTierBiotaShortfall(state, town, "CITY")).toEqual({ received: 0, needed: 1 });
  });
});
