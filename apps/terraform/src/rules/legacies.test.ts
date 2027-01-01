import { describe, expect, it } from "vitest";
import { greatTonight } from "./rivalry.js";
import { pledgeDay } from "./visions.js";
import { newGame } from "./worldgen.js";

describe("the legacies of a planet", () => {
  it("hold the one a House is made for, except among ruthless rivals", () => {
    // Playtest: "I saw my legacy on turn one and nobody contested it."
    for (let seed = 1; seed <= 20; seed += 1) {
      const ruthless = newGame(seed, "forge", { ruthless: true, short: true }).legacies;
      expect(ruthless).toHaveLength(3);
      expect(ruthless).not.toContain("guild");
      expect(newGame(seed, "forge", { short: true }).legacies).toContain("guild");
    }
  });
});

describe("a player's first contest", () => {
  it("leaves out great works and pledges, unless the rivals are ruthless", () => {
    // Playtest, several rounds: "Day 4: too many new ideas at once."
    const first = newGame(4, "verdant", { short: true, first: true });
    const later = newGame(4, "verdant", { short: true });
    for (const game of [first, later]) game.day = 7;
    expect(greatTonight(first)).toBeUndefined();
    expect(pledgeDay(first)).toBe(Infinity);
    expect(greatTonight(later)).toBeDefined();
    expect(pledgeDay(newGame(4, "verdant", { ruthless: true, first: true }))).toBeLessThan(Infinity);
  });
});
