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

  it("tells the last night in parts that add up to what the bar moved, losses too", () => {
    // Playtest: "It listed about +18 for him while his bar rose 21. I can't tell how I lost."
    const game = newGame(4, undefined, { short: true });
    landRivals(game);
    const [, rival] = game.houses;
    if (!rival) throw new Error("no rival");
    const now = scoreOf(game, rival);
    game.dawn = game.houses.map((house) => scoreOf(game, house));
    game.dawn[1] = { ...now, forests: now.forests + 4, cities: now.cities - 5, projects: now.projects - 3, breakthroughs: now.breakthroughs - 2, places: now.places - 1 };
    const sum = [...lastNight(game, 1, 0).matchAll(/([+−])(\d+)/g)].reduce((total, [, sign, n]) => total + (sign === "+" ? 1 : -1) * Number(n), 0);
    expect(sum).toBe(5 + 3 + 2 + 1 - 4);
  });
});
