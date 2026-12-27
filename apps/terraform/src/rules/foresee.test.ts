import { describe, expect, it } from "vitest";
import { lastNight } from "../ui/finale.js";
import { playRivals } from "./ai.js";
import { endDay, landRivals } from "./engine.js";
import { tonight } from "./foresee.js";
import { scoreOf } from "./score.js";
import { newGame } from "./worldgen.js";

describe("what tonight is likely to bring", () => {
  it("sees most big nights coming, leaves the game alone, and adds up on the last night", () => {
    // Playtest, two players: "Pelagor went from 107 to 151 on the last night. I never saw how."
    let [missed, seen] = [0, 0];
    for (const seed of [21, 22]) {
      const game = newGame(seed, undefined, { short: true });
      landRivals(game);
      while (game.phase === "day") {
        const before = structuredClone(game);
        const told = tonight(game);
        expect(game).toEqual(before);
        const was = game.houses.map((house) => scoreOf(game, house).total);
        playRivals(game);
        endDay(game);
        if (before.day >= 4) game.houses.slice(1).forEach((house) => {
          if (Math.abs(scoreOf(game, house).total - (was[house.id] ?? 0) - (told[house.id] ?? 0)) <= 9) seen += 1;
          else missed += 1;
        });
      }
      const leader = game.houses.find((house) => scoreOf(game, house).total > (game.dawn[house.id]?.total ?? 0));
      expect(lastNight(game, leader?.id ?? 1, 0)).toMatch(/\+\d+/);
    }
    expect(seen / (seen + missed)).toBeGreaterThan(0.8);
  });
});
