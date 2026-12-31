import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { groundSuits, isCoastalLandAt, landBiomeAt, setWorldSeed, terrainAt } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { plotBuildEffectText, plotYields } from "./client-hud-v2-town-plot-effect.js";

const none = (): undefined => undefined;
const find = (test: (x: number, y: number) => boolean): { x: number; y: number } => {
  for (let y = 60; y < 390; y += 1) for (let x = 5; x < 390; x += 1) if (terrainAt(x, y) === "LAND" && test(x, y)) return { x, y };
  throw new Error("no such tile");
};
const land = (x: number, y: number, extra: object = {}): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra }) as Tile;
const town = (x: number, y: number, extra = {}): Tile => land(x, y, {
  town: { type: "MARKET", populationTier: "TOWN", name: "Alder", isFed: true, goldPerMinute: 100 / 1440, manufactoryCount: 1, supportCurrent: 8, supportMax: 8, baseGoldPerMinute: 10 / 1440,
    cap: 0, population: 1, maxPopulation: 2, connectedTownCount: 0, connectedTownBonus: 0, terrainProfile: "GRASS", coastal: false, ...extra }
});
const stateOf = (tiles: Tile[]) => ({ me: "me", domainIds: [], tiles: new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile])) });

describe("figures over the plots while placing a building", () => {
  beforeAll(() => setWorldSeed(4711, "continents"));
  afterAll(() => setWorldSeed(1));

  it("shows a Manufactory's coin on each plot, more on ore ground, and marks the best", () => {
    const hub = find((x, y) => groundSuits("ore", x + 1, y, none) && terrainAt(x + 1, y) === "LAND" && !groundSuits("ore", x - 1, y, none) && terrainAt(x - 1, y) === "LAND");
    const good = `${hub.x + 1},${hub.y}`, poor = `${hub.x - 1},${hub.y}`;
    const state = stateOf([town(hub.x, hub.y), land(hub.x + 1, hub.y), land(hub.x - 1, hub.y)]);
    const yields = plotYields(state, { townKey: `${hub.x},${hub.y}`, actionId: "build_manufactory", candidates: [poor, good] });
    expect(yields.map(({ key, icon, text, best }) => ({ key, icon, text, best }))).toEqual([
      { key: poor, icon: "coin", text: "3", best: false },
      { key: good, icon: "coin", text: "4.5", best: true }
    ]);
    // The bar's line speaks of the plot chosen.
    expect(plotBuildEffectText(state, state.tiles.get(`${hub.x},${hub.y}`)!, "MANUFACTORY", 1, [poor])).toBe("Town coin 100 → 103/day (+3)");
  });

  it("adds what the building does for the Manufactory beside it", () => {
    const hub = find((x, y) => [-1, 0, 1].every((dx) => !groundSuits("ore", x + dx, y - 1, none) && terrainAt(x + dx, y - 1) === "LAND"));
    const standing = land(hub.x, hub.y - 1, { economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } });
    const beside = `${hub.x + 1},${hub.y - 1}`;
    const state = stateOf([town(hub.x, hub.y), standing, land(hub.x + 1, hub.y - 1)]);
    // 1.25 plain copies of its own and 0.25 for the one beside it: 1.5 × 3 coin.
    expect(plotYields(state, { townKey: `${hub.x},${hub.y}`, actionId: "build_manufactory", candidates: [beside] })[0]?.text).toBe("4.5");
  });

  // Regression, fast playtest run 17 (pt-oldphone): with the first still going up the plots said +16 and the bar "0 → 14/day (+14)".
  it("counts a Manufactory going up or just ordered as there, so the next one shows only what it adds", () => {
    const hub = find((x, y) => [-1, 0, 1].every((dx) => !groundSuits("ore", x + dx, y - 1, none) && terrainAt(x + dx, y - 1) === "LAND"));
    const key = `${hub.x},${hub.y}`, first = `${hub.x},${hub.y - 1}`, beside = `${hub.x + 1},${hub.y - 1}`;
    const idle = { goldPerMinute: 0, manufactoryCount: 0 };
    const building = land(hub.x, hub.y - 1, { economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "under_construction" } });
    const goingUp = stateOf([town(hub.x, hub.y, idle), building, land(hub.x + 1, hub.y - 1)]);
    const ordered = { ...stateOf([town(hub.x, hub.y, idle), land(hub.x, hub.y - 1), land(hub.x + 1, hub.y - 1)]), ordered: [first] };
    for (const state of [goingUp, ordered]) {
      expect(plotYields(state, { townKey: key, actionId: "build_manufactory", candidates: [beside], ...("ordered" in state ? { ordered: [first] } : {}) })[0]?.text).toBe("4.5");
      expect(plotBuildEffectText(state, state.tiles.get(key)!, "MANUFACTORY", 1, [beside])).toMatch(/^Town coin 13 → 18\/day/);
    }
  });

  it("shows food for a Farm Plot, and coin for a Trade Nexus by the water with no town to link", () => {
    const green = find((x, y) => landBiomeAt(x + 1, y) === "GRASS");
    const farm = stateOf([town(green.x, green.y), land(green.x + 1, green.y)]);
    expect(plotYields(farm, { townKey: `${green.x},${green.y}`, actionId: "build_farm_plot", candidates: [`${green.x + 1},${green.y}`] })[0]).toMatchObject({ icon: "food", text: "1.5" });
    const shore = find((x, y) => isCoastalLandAt(x + 1, y));
    const port = stateOf([town(shore.x, shore.y), land(shore.x + 1, shore.y)]);
    const plot = `${shore.x + 1},${shore.y}`;
    expect(plotYields(port, { townKey: `${shore.x},${shore.y}`, actionId: "build_trade_nexus", candidates: [plot] })[0]).toMatchObject({ icon: "coin", text: "3" });
    expect(plotBuildEffectText(port, port.tiles.get(`${shore.x},${shore.y}`)!, "TRADE_NEXUS", 1, [plot])).toBe("Town coin 100 → 103/day (+3)");
  });

  it("shows nothing for a building that gives the same everywhere", () => {
    const state = stateOf([town(5, 5), land(6, 5)]);
    expect(plotYields(state, { townKey: "5,5", actionId: "build_census_hall", candidates: ["6,5"] })).toEqual([]);
  });
});
