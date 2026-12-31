import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { bestFoodReachPlot, foodReachOn, foodReachText } from "./client-food-reach.js";

const land = (x: number, y: number, extra: object = {}): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra }) as Tile;
const works = (x: number, y: number, type: string): Tile => land(x, y, { economicStructure: { ownerId: "me", type, status: "active" } });
const stateOf = (tiles: Tile[]) => ({ me: "me", tiles: new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile])) });

describe("what a Hydroworks or Ministry Hall reaches from a town plot", () => {
  it("gives 2 FOOD for each Hydrogarden within 20 tiles, across the map's seam too", () => {
    const state = stateOf([works(630, 50, "HYDROGARDEN"), works(20, 50, "HYDROGARDEN_PLOT"), works(31, 50, "HYDROGARDEN"), works(10, 71, "HYDROGARDEN")]);
    const [reach] = foodReachOn(state, "HYDROWORKS", ["10,50"]);
    expect(reach).toEqual({ key: "10,50", food: 4, reached: ["630,50", "20,50"] });
    expect(foodReachText("HYDROWORKS", reach!)).toBe("+4 food · 2 Hydrogardens in reach");
  });

  it("counts no garden another Hydroworks already reaches, and says when none is left", () => {
    const state = stateOf([works(20, 50, "HYDROGARDEN"), works(25, 50, "HYDROWORKS")]);
    const [reach] = foodReachOn(state, "HYDROWORKS", ["10,50"]);
    expect(reach!.food).toBe(0);
    expect(foodReachText("HYDROWORKS", reach!)).toBe("No Hydrogarden in reach");
  });

  it("picks the plot that reaches most", () => {
    const state = stateOf([works(30, 50, "HYDROGARDEN")]);
    const [far, near] = [land(9, 50), land(11, 50)];
    expect(bestFoodReachPlot(state, "HYDROWORKS", [far, near])).toBe(near);
  });

  it("gives a Ministry Hall the FOOD each bigger town in reach no longer needs", () => {
    const state = stateOf([land(20, 50, { town: { populationTier: "CITY" } }), land(25, 50, { town: { populationTier: "METROPOLIS" } }), land(12, 50, { town: { populationTier: "TOWN" } })]);
    const [reach] = foodReachOn(state, "MINISTRY_HALL", ["10,50"]);
    expect(foodReachText("MINISTRY_HALL", reach!)).toBe("+4 food · 2 towns in reach");
  });
});
