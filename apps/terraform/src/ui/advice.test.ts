import { describe, expect, it } from "vitest";
import { poursUntilFlood } from "../rules/ground.js";
import { RULES } from "../rules/content.js";
import { act, check, endDay, landRivals } from "../rules/engine.js";
import { newGame } from "../rules/worldgen.js";
import { ideasFor } from "./advice.js";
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
