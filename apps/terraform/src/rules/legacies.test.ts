import { describe, expect, it } from "vitest";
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
