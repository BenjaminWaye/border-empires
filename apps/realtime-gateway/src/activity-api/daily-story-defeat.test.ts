import { describe, expect, it } from "vitest";

import { buildDailyStory } from "./daily-story.js";

const emptyInput = {
  wars: [],
  territoryMomentum: [],
  biggestSwing24h: null,
  frontlineHotspots: [],
  alliances: [],
  allianceBreaks: [],
  powerScore: [],
  fiercestAttacker24h: null,
  toughestTarget24h: null,
  growth: [],
  now: 1_000
};

const defeatText = (garrisonedTilesLost: number | undefined, net24h: number, tilesOwned = 1_500): string | undefined => {
  const swing = { playerId: "k", playerName: "House Kettleford", tilesLost: 521, windowStart: 0, windowEnd: 1_000 };
  const events = buildDailyStory({
    ...emptyInput,
    biggestSwing24h: garrisonedTilesLost === undefined ? swing : { ...swing, garrisonedTilesLost },
    territoryMomentum: [{ playerId: "k", playerName: "House Kettleford", tilesGained24h: 209, tilesLost24h: 521, net24h, tilesOwned }]
  }, String);
  return events.find((event) => event.type === "BIGGEST_DEFEAT")?.text;
};

// Owner, 2026-12-14: "House Kettleford lost 521 tiles today" didn't say how
// much of it was core land or how much smaller the realm actually ended up --
// gross loss counts frontier churned and won back inside the day.
describe("Heaviest Defeat detail", () => {
  it("says how many of the lost tiles were garrisoned and the net change", () => {
    expect(defeatText(48, -312)).toBe(
      "House Kettleford lost 521 tiles today — more than any other empire, 48 of them garrisoned. All told, their realm is 312 tiles smaller (17%)."
    );
  });

  it("says when none of the loss was garrisoned and the realm still grew", () => {
    expect(defeatText(0, 20)).toBe(
      "House Kettleford lost 521 tiles today — more than any other empire, none of them garrisoned. All told, they still ended the day 20 tiles up."
    );
  });

  it("drops the percentage when the shrink is small and the garrison count when the sim omits it", () => {
    expect(defeatText(undefined, -40, 3_000)).toBe(
      "House Kettleford lost 521 tiles today — more than any other empire. All told, their realm is 40 tiles smaller."
    );
  });

  it("says the realm ended no smaller when gains matched losses", () => {
    expect(defeatText(521, 0)).toBe(
      "House Kettleford lost 521 tiles today — more than any other empire, every one of them garrisoned. All told, they ended the day no smaller."
    );
  });
});
