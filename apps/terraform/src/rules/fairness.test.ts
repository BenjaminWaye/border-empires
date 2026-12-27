import { expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { TRAITS } from "./content.js";
import { act, check, endDay, landRivals } from "./engine.js";
import { atLand, plotsTonight } from "./plots.js";
import { placeOf, scoreOf } from "./score.js";
import { newGame } from "./worldgen.js";

/** Where the player's House ends when it plays exactly as well as its rivals. */
const places = (ruthless: boolean, contests: number): number[] => Array.from({ length: contests }, (_, seed) => {
  const game = newGame(seed, TRAITS[seed % TRAITS.length]?.id, { short: true, ruthless });
  const [me] = game.houses;
  if (me) Object.assign(me, { ai: true });
  landRivals(game);
  while (game.phase === "day") {
    // A plot is announced at dawn, so a player this good answers it.
    const [plot] = plotsTonight(game);
    if (plot && check(game, 0, { type: "guard" }).ok) act(game, 0, { type: "guard", what: atLand(game, plot) ? "land" : "lander" });
    playRivals(game);
    endDay(game);
  }
  return placeOf(game.houses.map((house) => scoreOf(game, house)), 0);
});
const average = (all: readonly number[]): number => all.reduce((sum, place) => sum + place, 0) / all.length;

// Playtest: a player who did everything right still ended 7th on Ruthless. The extra pay rivals got there made it unwinnable.
it("leaves a good player a real chance, against fair and ruthless rivals alike", () => {
  expect(average(places(false, 8))).toBeLessThan(4.5);
  expect(average(places(true, 8))).toBeLessThan(6);
}, 120_000);
