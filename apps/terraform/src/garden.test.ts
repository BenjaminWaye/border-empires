import { describe, expect, it } from "vitest";
import { freePlanet, paintHex, quicken } from "./garden.js";
import { reachOf } from "./rules/engine.js";
import { distance } from "./rules/hex.js";
import { placesOf } from "./rules/places.js";
import { reachChanged } from "./rules/reach.js";
import { houseAt } from "./rules/reach.js";

describe("building freely", () => {
  it("starts alone on a dead planet, which comes to life with what is built", () => {
    // Playtest: "Build on freely is the mode I love most, and it is tucked away under a loss."
    const game = freePlanet(12);
    expect(game.houses.filter((house) => house.afc >= 0)).toHaveLength(1);
    const first = { ...game.meters };
    const dry = game.hexes.filter((hex) => hex.terrain === "land" && hex.basin < 0 && !hex.piece);
    const low = game.hexes.filter((hex) => hex.terrain === "land" && hex.basin >= 0);
    dry.slice(0, 20).forEach((hex) => expect(paintHex(hex, "forest")).toBeUndefined());
    dry.slice(20, 30).forEach((hex) => paintHex(hex, "city"));
    low.forEach((hex) => expect(paintHex(hex, "water")).toBeUndefined());
    quicken(game, first);
    expect(game.meters.oxygen).toBe(game.goals.oxygen);
    expect(game.meters.temperature).toBe(game.goals.temperature);
    expect(game.meters.oceans).toBeGreaterThan(first.oceans);
    dry.slice(0, 30).forEach((hex) => paintHex(hex, "clear"));
    quicken(game, first);
    expect(game.meters.oxygen).toBe(first.oxygen);
  });

  it("keeps water in the low basins", () => {
    const game = freePlanet(12);
    const high = game.hexes.find((hex) => hex.terrain === "land" && hex.basin < 0 && !hex.piece);
    expect(high && paintHex(high, "water")).toMatch(/basins/);
  });
});

describe("named places", () => {
  it("let their House build further around them", () => {
    // Playtest: "Placement, my favourite part, stopped" once no free hex was left in reach.
    const game = freePlanet(12);
    const me = houseAt(game, 0);
    const before = reachOf(game, 0).size;
    const { grid, hexes } = game;
    const spot = hexes.findIndex((hex, i) => hex.terrain === "land" && hex.basin < 0 && distance(grid, i, me.afc) === 2);
    const near = hexes.flatMap((hex, i) => (hex.terrain === "land" && hex.basin < 0 && distance(grid, i, spot) <= 1 && i !== me.afc ? [i] : []));
    near.forEach((i) => { const hex = hexes[i]; if (hex) paintHex(hex, "works"); });
    expect(placesOf(game, me).length).toBeGreaterThan(0);
    reachChanged(game);
    expect(reachOf(game, 0).size).toBeGreaterThan(before);
  });
});
