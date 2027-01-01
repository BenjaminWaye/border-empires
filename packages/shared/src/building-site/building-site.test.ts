import { beforeAll, describe, expect, it } from "vitest";
import { isCoastalLandAt, landBiomeAt, setWorldSeed, terrainAt } from "../worldgen/worldgen.js";
import { isHillsTileAt } from "../hills-terrain/hills-terrain.js";
import { bestSitePlot, farmSiteBonus, groundSuits, siteStrength, townArsenalTotals, townSiteTotals, type BuildingSite } from "./building-site.js";

const none = (): undefined => undefined;
const at = (x: number, y: number, type = "MANUFACTORY"): BuildingSite => ({ x, y, type });

/** The first tile of the generated map that passes `test`. */
const find = (test: (x: number, y: number) => boolean): { x: number; y: number } => {
  for (let y = 60; y < 390; y += 1) for (let x = 5; x < 390; x += 1) if (terrainAt(x, y) === "LAND" && test(x, y)) return { x, y };
  throw new Error("no such tile");
};

describe("building sites", () => {
  beforeAll(() => setWorldSeed(4711, "continents"));

  it("counts hills, desert, mountain edges and ore deposits as ore ground, and open grassland as none", () => {
    const hill = find((x, y) => isHillsTileAt(x, y));
    const desert = find((x, y) => landBiomeAt(x, y) === "SAND");
    const foot = find((x, y) => terrainAt(x + 1, y) === "MOUNTAIN");
    const plain = find((x, y) => landBiomeAt(x, y) === "GRASS" && !groundSuits("ore", x, y, none));
    for (const tile of [hill, desert, foot]) expect(groundSuits("ore", tile.x, tile.y, none)).toBe(true);
    // The same plain turns into ore ground with a deposit beside it; food beside it changes nothing.
    expect(groundSuits("ore", plain.x, plain.y, (x, y) => (x === plain.x + 1 && y === plain.y ? "TITANIUM" : undefined))).toBe(true);
    expect(groundSuits("ore", plain.x, plain.y, () => "FARM")).toBe(false);
  });

  it("gives a Manufactory half more on ore ground and a quarter more for each of two neighbours", () => {
    const good = find((x, y) => isHillsTileAt(x, y));
    const poor = find((x, y) => [0, 1, 2].every((dx) => [0, 1].every((dy) => !groundSuits("ore", x + dx, y + dy, none))));
    expect(siteStrength(at(good.x, good.y), [], none)).toBe(1.5);
    expect(siteStrength(at(poor.x, poor.y), [], none)).toBe(1);
    const block = [at(poor.x, poor.y), at(poor.x + 1, poor.y), at(poor.x, poor.y + 1), at(poor.x + 1, poor.y + 1)];
    // Three neighbours each, two counted.
    expect(townSiteTotals(block, none)).toMatchObject({ manufactories: 4, manufactoryStrength: 6 });
    // Another kind of building beside it is no neighbour.
    expect(siteStrength(block[0]!, [block[0]!, at(poor.x + 1, poor.y, "FARM_PLOT")], none)).toBe(1);
    expect(siteStrength(at(poor.x, poor.y, "CENSUS_HALL"), block, none)).toBe(1);
  });

  // Owner rule 2026-12-31, in place of 15% for every other one in the town.
  it("gives a Weapons Factory half more on hills or beside a mountain, and 15% for every one of either kind it touches", () => {
    const [T, U] = ["TITANIUM_WEAPONS_FACTORY", "UMBRITE_WEAPONS_FACTORY"] as const;
    const hill = find((x, y) => isHillsTileAt(x, y));
    const foot = find((x, y) => terrainAt(x + 1, y) === "MOUNTAIN");
    const desert = find((x, y) => landBiomeAt(x, y) === "SAND" && !groundSuits("rock", x, y, none));
    expect(siteStrength(at(hill.x, hill.y, T), [], none)).toBe(1.5);
    expect(siteStrength(at(foot.x, foot.y, U), [], none)).toBe(1.5);
    expect(siteStrength(at(desert.x, desert.y, U), [], none)).toBe(1);
    const poor = find((x, y) => [0, 1, 2].every((dx) => [0, 1].every((dy) => !groundSuits("rock", x + dx, y + dy, none))));
    const block = [at(poor.x, poor.y, T), at(poor.x + 1, poor.y, U), at(poor.x, poor.y + 1, U), at(poor.x + 1, poor.y + 1, U)];
    // Three neighbours each, all counted.
    expect(townArsenalTotals(block, none).titanium).toBeCloseTo(1.45, 9);
    expect(townArsenalTotals(block, none).umbrite).toBeCloseTo(4.35, 9);
    // Two in the same town that do not touch lift nothing.
    expect(townArsenalTotals([block[0]!, at(poor.x + 2, poor.y, T)], none)).toEqual({ titanium: 2, umbrite: 0 });
  });

  it("pays a Trade Nexus for the shore and for Manufactories beside it", () => {
    const shore = find((x, y) => isCoastalLandAt(x, y));
    const inland = find((x, y) => !isCoastalLandAt(x, y) && !isCoastalLandAt(x + 1, y));
    expect(townSiteTotals([at(shore.x, shore.y, "TRADE_NEXUS")], none)).toMatchObject({ hasTradeNexus: true, tradeNexusCoinPerDay: 3 });
    expect(townSiteTotals([at(inland.x, inland.y, "TRADE_NEXUS"), at(inland.x + 1, inland.y)], none).tradeNexusCoinPerDay).toBe(1);
  });

  it("gives Farm Plots part of a slot on green ground and beside each other", () => {
    const green = find((x, y) => landBiomeAt(x, y) === "GRASS" && landBiomeAt(x + 1, y) === "GRASS");
    expect(farmSiteBonus([at(green.x, green.y, "FARM_PLOT")], none)).toBe(0.5);
    expect(farmSiteBonus([at(green.x, green.y, "FARM_PLOT"), at(green.x + 1, green.y, "HYDROGARDEN_PLOT")], none)).toBe(1.5);
  });

  it("picks the plot where the building gives most, and the first when none stands out", () => {
    const good = find((x, y) => isHillsTileAt(x, y));
    const poor = find((x, y) => !groundSuits("ore", x, y, none));
    expect(bestSitePlot("MANUFACTORY", [poor, good], [], none)).toEqual(good);
    expect(bestSitePlot("CENSUS_HALL", [poor, good], [], none)).toEqual(poor);
    expect(bestSitePlot("MANUFACTORY", [], [], none)).toBeUndefined();
  });
});
