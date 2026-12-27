import { describe, expect, it } from "vitest";
import { paintHex } from "../garden.js";
import { RULES } from "./content.js";
import { neighbours } from "./hex.js";
import { placesIf, placesOf } from "./places.js";
import { gainIf, scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { newGame } from "./worldgen.js";

const setup = (): { game: Game; house: House; middle: number; around: readonly number[] } => {
  const game = newGame(5, "verdant");
  for (const hex of game.hexes) Object.assign(hex, { terrain: "land", owner: -1, piece: undefined, bonus: undefined });
  const middle = game.grid.width * 4 + 5;
  const house = game.houses[0];
  if (!house) throw new Error("no house");
  return { game, house, middle, around: neighbours(game.grid, middle) };
};
const put = (game: Game, hex: number | undefined, kind: "forest" | "city" | "building"): void => { const at = game.hexes[hex ?? -1]; if (at) Object.assign(at, { owner: 0, piece: { kind } }); };

describe("places", () => {
  it("names a garden city on its fourth forest, and counts it before the forest is planted", () => {
    const { game, house, middle, around } = setup();
    put(game, middle, "city");
    around.slice(0, 3).forEach((hex) => put(game, hex, "forest"));
    expect(placesOf(game, house)).toEqual([]);
    const fourth = around[3] ?? 0;
    expect(placesIf(game, house, fourth, { owner: 0, piece: { kind: "forest" } }).map(({ id }) => id)).toEqual(["garden"]);
    // The forest, the city beside it, and the place.
    expect(gainIf(game, 0, fourth, "forest").total).toBe(2 + RULES.placePoints);
    put(game, fourth, "forest");
    expect(placesOf(game, house)[0]).toMatchObject({ hex: middle, name: `${house.name.replace("House ", "")} Gardens` });
  });
  it("scores each kind once, however many there are", () => {
    const { game, house, middle, around } = setup();
    [middle, ...around, ...around.flatMap((hex) => neighbours(game.grid, hex))].forEach((hex) => put(game, hex, "forest"));
    expect(placesOf(game, house).map(({ kind }) => kind.id)).toEqual(["heartwood"]);
    expect(scoreOf(game, house).places).toBe(RULES.placePoints);
  });
  it("keeps a few kinds secret, and makes them all the same", () => {
    const { game, house, middle, around } = setup();
    around.slice(0, 5).forEach((hex) => Object.assign(game.hexes[hex] ?? {}, { terrain: "ocean" }));
    put(game, middle, "building");
    expect(placesOf(game, house).map(({ kind }) => [kind.id, kind.hint !== undefined])).toEqual([["island", true]]);
    Object.assign(game.hexes[middle] ?? {}, { walled: true });
    expect(placesOf(game, house).map(({ kind }) => kind.id)).toEqual(["island", "polder"]);
  });
  it("does not count a rival's pieces", () => {
    const { game, house, middle, around } = setup();
    put(game, middle, "building");
    around.slice(0, 2).forEach((hex) => { put(game, hex, "building"); Object.assign(game.hexes[hex] ?? {}, { owner: 1 }); });
    expect(placesOf(game, house)).toEqual([]);
  });
});

describe("building on after the contest", () => {
  it("paints land and sea, and says why when the ground doesn't suit", () => {
    const { game, middle } = setup();
    const hex = game.hexes[middle];
    if (!hex) throw new Error("no hex");
    expect(paintHex(hex, "reef")).toBe("Reefs grow in the sea");
    expect(paintHex(hex, "wild")).toBeUndefined();
    expect(hex.piece).toMatchObject({ kind: "forest", grown: true });
    paintHex(hex, "clear");
    expect(hex.piece).toBeUndefined();
    hex.terrain = "ocean";
    expect(paintHex(hex, "city")).toBe("This needs dry land");
  });
});

describe("gentle rivals", () => {
  it("earn less than fair ones, and the player does not", () => {
    const [fair, gentle] = [newGame(5, "verdant", {}), newGame(5, "verdant", { gentle: true })];
    expect(gentle.houses[0]?.production.coins).toBe(fair.houses[0]?.production.coins);
    expect(gentle.houses[1]?.production.coins).toBe((fair.houses[1]?.production.coins ?? 0) + RULES.gentle.daily - RULES.fair.long);
    expect(RULES.gentle.daily).toBeLessThan(RULES.fair.daily);
  });
});
