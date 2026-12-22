// Review of PR 3356: a Town is never in the biota list (it needs none), so Town -> City got no Unruly warning; then
// the forecast placed it last, though the simulation hands biota oldest settled town first.
import { describe, expect, it } from "vitest";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { nextTierBiotaShortfall } from "./client-town-biota-forecast.js";
import { townActiveVivariumCount, townNextTierBiotaShortfall } from "./client-town-next-tier-biota.js";

const townAt = (x: number, tier: NonNullable<Tile["town"]>["populationTier"] = "TOWN"): Tile =>
  ({ x, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: `T${x}`, type: "MARKET", populationTier: tier, population: 150_000 } }) as Tile;
const town = townAt(5);
const vivarium = (x: number, status = "active"): Tile =>
  ({ x, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "VIVARIUM", status } }) as Tile;
const listedCity: BiotaTownStatus = { tileKey: "9,9", received: 1, needed: 1, manpowerTier: "CITY" };
const listedGreatCity: BiotaTownStatus = { tileKey: "8,8", received: 3, needed: 3, manpowerTier: "GREAT_CITY" };

describe("Town -> City biota outlook", () => {
  it("will be Unruly with no sites and no Vivarium, in any order", () => {
    expect(nextTierBiotaShortfall("5,5", "CITY", undefined, 0, 0)).toEqual({ kind: "town", received: 0, needed: 1 });
  });

  it("is covered by its own Vivarium", () => {
    expect(nextTierBiotaShortfall("5,5", "CITY", undefined, 0, 1)).toBeUndefined();
  });

  it("is supplied from spare site slots", () => {
    expect(nextTierBiotaShortfall("5,5", "CITY", [listedCity], 1, 0)).toBeUndefined();
  });

  // The upgraded town may be older than the listed City and take its biota: the sites are short, but which town
  // goes Unruly isn't known, so it never says this one will.
  it("says the shared sites are short when the town may be older than a listed City", () => {
    const outlook = nextTierBiotaShortfall("5,5", "CITY", [listedGreatCity, listedCity], 2, 0);
    expect(outlook).toEqual({ kind: "shared", shortBy: 1 });
  });

  it("counts only active Vivaria assigned to the town", () => {
    const state = createInitialState();
    state.me = "me";
    for (const tile of [town, vivarium(6), vivarium(4, "under_construction")]) state.tiles.set(`${tile.x},${tile.y}`, tile);
    expect(townActiveVivariumCount(state.tiles, town, "me")).toBe(1);
    expect(townNextTierBiotaShortfall(state, town, "CITY")).toBeUndefined();
    state.tiles.delete("6,5");
    expect(townNextTierBiotaShortfall(state, town, "CITY")).toEqual({ kind: "town", received: 0, needed: 1 });
  });

  // Second review of PR 3356: a City's ring is radius 2, a Town's 1, and the City wins tiles it ties for.
  it("counts Vivaria with the City's wider ring and assignment", () => {
    const state = createInitialState();
    state.me = "me";
    // (7,5) is 2 from the town and 2 from a City at (9,5): a Town can't reach it, so the City at (9,5) has it; as a
    // City the town ties and wins (smaller x). (3,5) ties the same way with a City at (1,5), which keeps it.
    for (const tile of [town, townAt(9, "CITY"), townAt(1, "CITY"), vivarium(7), vivarium(3)]) state.tiles.set(`${tile.x},${tile.y}`, tile);
    expect(townActiveVivariumCount(state.tiles, town, "me")).toBe(0);
    expect(townActiveVivariumCount(state.tiles, town, "me", "CITY")).toBe(1);
    expect(townNextTierBiotaShortfall(state, town, "CITY")).toBeUndefined();
  });
});
