import { describe, expect, it } from "vitest";
import { poursUntilFlood, wetTonight } from "../rules/ground.js";
import { RULES } from "../rules/content.js";
import { act, check, endDay, landRivals } from "../rules/engine.js";
import { newGame } from "../rules/worldgen.js";
import { windFrom } from "../view/layout.js";
import { ideaHexes, ideasFor, whereIs } from "./advice.js";
import { betterLegacy } from "./visionPanels.js";

describe("ideas", () => {
  it("never send the player to build where the water is about to fall", () => {
    let looked = 0;
    for (const seed of [3, 7, 11]) {
      const game = newGame(seed, "verdant", { short: true });
      landRivals(game);
      while (!game.lastDay) {
        for (const { action } of ideasFor(game)) {
          if (!("hex" in action) || action.hex === undefined || !["forest", "city", "claim", "play"].includes(action.type)) continue;
          looked += 1;
          const pours = poursUntilFlood(game, action.hex);
          expect(pours === 0 || pours > RULES.poursPerNight * 2).toBe(true);
          if (check(game, 0, action).ok) act(game, 0, action);
        }
        endDay(game);
      }
    }
    expect(looked).toBeGreaterThan(10);
  });
});

describe("where an idea goes", () => {
  it("is said on its card and numbered on the map, for a pour of water too", () => {
    // The owner, on their first game: "It doesn't say what hex it wants to claim."
    let pours = 0;
    for (const seed of [3, 7, 11]) {
      const game = newGame(seed, "tidal", { short: true });
      landRivals(game);
      for (let day = 0; day < 4; day += 1) {
        const marks = ideaHexes(game);
        ideasFor(game).forEach(({ action, why }, i) => {
          const mark = marks.find(({ label }) => label === `${i + 1}`);
          if ("hex" in action && action.hex !== undefined) expect(mark?.hex).toBe(action.hex);
          if (action.type === "pour") { pours += 1; expect(game.basins[action.basin]?.hexes).toContain(mark?.hex); }
          if (mark) expect(whereIs(game, mark.hex)).toMatch(/of your lander|At your lander/);
          if (action.type === "claim" && game.hexes[action.hex]?.bonus) expect(why).toMatch(/You get (a|\d+) (plants|heat|coins|project card) at once/);
        });
        endDay(game);
      }
    }
    expect(pours).toBeGreaterThan(0);
  });

  it("is told by the short way round the planet", () => {
    const { grid } = newGame(3, "tidal", { short: true });
    const row = 4 * grid.width;
    expect(windFrom(grid, row + 1, row + 3)).toBe("east");
    expect(windFrom(grid, row + 1, row + grid.width - 1)).toBe("west");
    expect(windFrom(grid, row + 4, row + 4 + 2 * grid.width)).toBe("south");
  });
});

describe("water that has been ordered", () => {
  it("marks the ground it will cover until the night brings it", () => {
    // The owner: "I filled a hex with water and it just gave a sound, no animation."
    const game = newGame(7, "tidal", { short: true });
    landRivals(game);
    expect(wetTonight(game)).toEqual([]);
    const basin = game.basins.findIndex((_, i) => check(game, 0, { type: "pour", basin: i }).ok);
    act(game, 0, { type: "pour", basin });
    const wet = wetTonight(game);
    expect(wet).toEqual(game.basins[basin]?.hexes.slice(0, RULES.hexesPerPour));
    endDay(game);
    for (const hex of wet) expect(game.hexes[hex]?.terrain).toBe("ocean");
  });
});

describe("a poor choice of legacy", () => {
  it("is pointed out when another would pay much more, but not when it is the best one", () => {
    const game = newGame(7, "verdant", { short: true });
    landRivals(game);
    Object.assign(game, { legacies: ["archive", "metropolis", "guild"], lastDay: true });
    const me = game.houses[0];
    if (!me) throw new Error("no House");
    me.played = Array.from({ length: 15 }, () => ({ id: "aquifer", points: 0 }));
    me.legacy = "guild";
    expect(betterLegacy(game)?.id).toBe("archive");
    me.legacy = "archive";
    expect(betterLegacy(game)).toBeUndefined();
  });
});
