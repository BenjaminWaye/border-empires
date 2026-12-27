import { expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { TRAITS } from "./content.js";
import { endDay, landRivals } from "./engine.js";
import { placeOf, scoreOf } from "./score.js";
import { newGame } from "./worldgen.js";

/** Where the player's House ends when it plays exactly as well as its rivals. */
const places = (ruthless: boolean, contests: number): number[] => Array.from({ length: contests }, (_, seed) => {
  const game = newGame(seed, TRAITS[seed % TRAITS.length]?.id, { short: true, ruthless });
  const [me] = game.houses;
  if (me) Object.assign(me, { ai: true });
  landRivals(game);
  while (game.phase === "day") { playRivals(game); endDay(game); }
  return placeOf(game.houses.map((house) => scoreOf(game, house)), 0);
});
const average = (all: readonly number[]): number => all.reduce((sum, place) => sum + place, 0) / all.length;

// Playtest: a player who did everything right still ended 7th on Ruthless. The extra pay rivals got there made it unwinnable.
it("leaves a good player a real chance, against fair and ruthless rivals alike", () => {
  expect(average(places(false, 8))).toBeLessThan(4.5);
  expect(average(places(true, 8))).toBeLessThan(6);
}, 120_000);
