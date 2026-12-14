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

const defeat = (options: { tilesLost?: number; net: number; garrisoned?: number; netFromSim?: boolean; tilesOwned?: number }) => {
  const tilesLost = options.tilesLost ?? 521;
  const swing = {
    playerId: "k",
    playerName: "House Kettleford",
    tilesLost,
    windowStart: 0,
    windowEnd: 1_000,
    ...(options.netFromSim === false ? {} : { netTilesLost: -options.net }),
    ...(options.garrisoned === undefined ? {} : { garrisonedTilesLost: options.garrisoned })
  };
  const events = buildDailyStory({
    ...emptyInput,
    biggestSwing24h: swing,
    territoryMomentum: [
      { playerId: "k", playerName: "House Kettleford", tilesGained24h: 209, tilesLost24h: tilesLost, net24h: options.net, tilesOwned: options.tilesOwned ?? 1_500 }
    ]
  }, String);
  return events.find((event) => event.type === "BIGGEST_DEFEAT");
};

// Owner, 2026-12-14: "House Kettleford lost 521 tiles today" counted frontier
// churned and won back inside the day, said nothing of garrisoned land, and
// isn't a defeat at all if the realm didn't end up smaller.
describe("Heaviest Defeat", () => {
  it("leads with the net loss, then the gross loss and how much was garrisoned", () => {
    const event = defeat({ net: -312, garrisoned: 48 });
    expect(event?.text).toBe(
      "House Kettleford lost a net 312 tiles (17% of their realm) today — more than any other empire. In all they lost 521 tiles, 48 of them garrisoned."
    );
    expect(event?.significance).toBe(208); // normalizeSignificance(312, SIGNIFICANCE_SCALE.tileCount=150)
  });

  it("is not told when the realm ended the day no smaller", () => {
    // An older sim still picks the swing by gross loss and sends no net.
    expect(defeat({ net: 20, netFromSim: false })).toBeUndefined();
    expect(defeat({ net: 0, netFromSim: false })).toBeUndefined();
  });

  it("drops 'a net' and the gross figure when nothing was won back", () => {
    expect(defeat({ tilesLost: 40, net: -40, garrisoned: 12, tilesOwned: 3_000 })?.text).toBe(
      "House Kettleford lost 40 tiles today — more than any other empire. 12 of them were garrisoned."
    );
  });

  it("says when none or all of the lost tiles were garrisoned, and omits it when the sim sends no count", () => {
    expect(defeat({ net: -312, garrisoned: 0 })?.text).toContain("In all they lost 521 tiles, none of them garrisoned.");
    expect(defeat({ tilesLost: 30, net: -30, garrisoned: 30 })?.text).toContain(" Every one was garrisoned.");
    expect(defeat({ net: -312 })?.text).toMatch(/In all they lost 521 tiles\.$/);
    expect(defeat({ tilesLost: 1, net: -1, garrisoned: 0 })?.text).toContain("lost 1 tile today — more than any other empire. It was not garrisoned.");
    expect(defeat({ tilesLost: 1, net: -1, garrisoned: 1 })?.text).toContain(" It was garrisoned.");
  });

  // Review-found: the fold into Open War still compared the war to the GROSS
  // loss, so a war that explained most of the net loss was told separately.
  it("folds into the war when the war explains half of the net loss", () => {
    const events = buildDailyStory({
      ...emptyInput,
      biggestSwing24h: { playerId: "k", playerName: "House Kettleford", tilesLost: 521, netTilesLost: 312, windowStart: 0, windowEnd: 1_000 },
      wars: [{ playerA: "k", playerB: "u", playerAName: "House Kettleford", playerBName: "House Umberly", tileFlips24h: 300, tilesContested24h: 220, lastFlipAt: 0 }],
      territoryMomentum: [{ playerId: "k", playerName: "House Kettleford", tilesGained24h: 209, tilesLost24h: 521, net24h: -312, tilesOwned: 1_500 }]
    }, String);
    expect(events.map((event) => event.type)).toEqual(["OPEN_WAR"]);
    expect(events[0]?.text).toContain("House Kettleford is bleeding worst, down a net 312 tiles (17% of their realm), more than any empire. In all they lost 521 tiles.");
  });
});
