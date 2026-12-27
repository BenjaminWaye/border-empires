import { describe, expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { endDay, landRivals } from "./engine.js";
import { RULES } from "./content.js";
import { placesOf } from "./places.js";
import { newGame } from "./worldgen.js";

describe("a quick contest", () => {
  it("is over within six days, with both breakthroughs taken and places made on the way", () => {
    // Playtest: "A real quick mode, finished in one break. Short is only one day less than Full."
    let places = 0;
    for (const seed of [3, 11]) {
      const game = newGame(seed, undefined, { short: true, quick: true });
      landRivals(game);
      while (game.phase === "day") { playRivals(game); endDay(game); }
      expect(game.day).toBeLessThanOrEqual(RULES.lastDay.quick);
      expect(game.day).toBeGreaterThanOrEqual(RULES.earliestEnd.quick);
      for (const house of game.houses.slice(1)) expect(house.breakthroughs).toHaveLength(2);
      places += game.houses.reduce((sum, house) => sum + placesOf(game, house).length, 0);
    }
    expect(places).toBeGreaterThan(8);
  });
});
