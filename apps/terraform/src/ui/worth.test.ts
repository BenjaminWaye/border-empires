import { describe, expect, it } from "vitest";
import { projectOf, RULES } from "../rules/content.js";
import { landRivals } from "../rules/engine.js";
import { tooLate } from "../rules/works.js";
import { newGame } from "../rules/worldgen.js";
import { resultText } from "./share.js";
import { worthOf } from "./worth.js";

const start = () => {
  const game = newGame(7, "engineers", { short: true });
  landRivals(game);
  const house = game.houses[2];
  if (!house) throw new Error("no House");
  return { game, house };
};

describe("what a project is worth", () => {
  it("is said for every card that builds, grows or pays, on the first day", () => {
    // The owner: "Many of the projects are a bit unclear if they will provide any real value."
    const { game, house } = start();
    for (const id of ["ore-works", "grassland", "deep-bore", "rain-seeder", "garden-charter", "pump-array", "songbirds", "ice-comet", "survey-mast"]) expect(worthOf(game, house, projectOf(id))?.text, id).toBeTruthy();
    expect(worthOf(game, house, projectOf("ore-works"))).toMatchObject({ tone: "good", text: expect.stringMatching(/Brings \d+ coins by the last day\. \d+ more coins? than it costs/) });
  });

  it("falls as the days run out, until the card pays nothing", () => {
    const { game, house } = start();
    game.lastDay = true;
    expect(worthOf(game, house, projectOf("ore-works"))?.tone).toBe("poor");
    expect(worthOf(game, house, projectOf("songbirds"))?.text).toMatch(/^4 points for \d+ coins/);
  });

  it("leaves cards that only pay coins out of the offer once they can't earn their price back", () => {
    const { game } = start();
    expect(tooLate(game, projectOf("ore-works"))).toBe(false);
    game.day = RULES.earliestEnd.short;
    expect(tooLate(game, projectOf("ore-works"))).toBe(true);
    expect(tooLate(game, projectOf("sky-elevator"))).toBe(false);
  });
});

describe("a result to share", () => {
  it("names the day of a daily planet, so a friend can play the same one", () => {
    expect(resultText({ house: "House Sylvane", place: 2, points: 149, days: 8, daily: true, seed: 20261227 })).toBe("Today's planet, 27 Dec: 2nd of 8 with 149 points as House Sylvane, in 8 days.");
    expect(resultText({ house: "House Merrow", place: 1, points: 160, days: 6, daily: false, seed: 5 })).toContain("I won with 160 points");
  });
});
