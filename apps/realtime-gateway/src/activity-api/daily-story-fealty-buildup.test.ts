import { describe, expect, it } from "vitest";

import { buildDailyStory } from "./daily-story.js";

// Split from daily-story.test.ts (500-line cap): the headlines changed on
// 2026-12-10 -- Fealty Sworn limited to today's oaths, and Military Buildup.

const nameFor = (id: string): string => id;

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

// Regression (owner, 2026-12-10): "Fealty Sworn is the same every day". The
// headline took the newest of every bond still standing, so one old oath was
// re-announced in every digest until someone else swore one.
describe("buildDailyStory fealty", () => {
  const DAY_MS = 24 * 60 * 60_000;
  const NOW = 10 * DAY_MS;
  const fealty = (since: number) =>
    buildDailyStory({ ...emptyInput, now: NOW, alliances: [{ playerA: "p1", playerB: "p2", since, liege: "p2" }] }, (id) => id)
      .find((e) => e.type === "ALLIANCE_FORMED");

  it("announces a bond sworn in the last day", () => {
    expect(fealty(NOW - DAY_MS + 1)?.text).toBe("p1 has sworn fealty to p2.");
  });

  it("stays quiet about a bond sworn before today", () => {
    expect(fealty(NOW - DAY_MS)).toBeUndefined();
    expect(fealty(NOW - 3 * DAY_MS)).toBeUndefined();
  });

  it("announces today's oath, not an older standing one", () => {
    const events = buildDailyStory(
      {
        ...emptyInput,
        now: NOW,
        alliances: [
          { playerA: "old1", playerB: "old2", since: NOW - 5 * DAY_MS, liege: "old2" },
          { playerA: "new1", playerB: "new2", since: NOW - 60_000, liege: "new2" }
        ]
      },
      (id) => id
    );
    expect(events.find((e) => e.type === "ALLIANCE_FORMED")?.text).toBe("new1 has sworn fealty to new2.");
  });
});

describe("buildDailyStory military buildup", () => {
  const builder = (fortifications: number, siegeWorks: number) => ({
    builderId: "p1",
    builderName: "House Emberwick",
    built: fortifications + siegeWorks,
    fortifications,
    siegeWorks
  });

  it("names the empire that finished the most military works, split by kind", () => {
    expect(buildDailyStory({ ...emptyInput, topMilitaryBuilder24h: builder(9, 5) }, nameFor)).toEqual([
      {
        type: "MILITARY_BUILDUP",
        headline: "Military Buildup",
        text: "House Emberwick built more military works than any empire today — 14 finished: 9 fortifications and 5 siege works.",
        significance: 60, // normalizeSignificance(14, militaryWorks=20) = 70, capped at MILITARY_BUILDUP_MAX_SIGNIFICANCE
        players: ["House Emberwick"]
      }
    ]);
  });

  it("drops the split when only one kind was built", () => {
    const text = (fortifications: number, siegeWorks: number) =>
      buildDailyStory({ ...emptyInput, topMilitaryBuilder24h: builder(fortifications, siegeWorks) }, nameFor)[0]?.text;
    expect(text(4, 0)).toBe("House Emberwick built more military works than any empire today — 4 fortifications finished.");
    expect(text(0, 3)).toBe("House Emberwick built more military works than any empire today — 3 siege works finished.");
  });

  // Review finding: works are cheap (a Palisade costs no gold), so on the
  // unclamped scale 40 palisades scored 200 and outranked a 226-tile defeat
  // and a fresh oath of fealty, taking a top-5 digest slot every day.
  it("never outranks real news however many cheap works were spammed", () => {
    const events = buildDailyStory(
      {
        ...emptyInput,
        topMilitaryBuilder24h: { ...builder(40, 0), builderId: "spammer", builderName: "Spammer" },
        biggestSwing24h: { playerId: "p9", playerName: "Loser", tilesLost: 226, netTilesLost: 226, windowStart: 0, windowEnd: 1000 },
        alliances: [{ playerA: "a1", playerB: "a2", since: 900, liege: "a2" }]
      },
      (id) => id
    );
    expect(events.map((e) => e.type)).toEqual(["BIGGEST_DEFEAT", "ALLIANCE_FORMED", "MILITARY_BUILDUP"]);
    expect(events[2]!.significance).toBe(60);
  });

  it("says nothing for routine upkeep, or when the sim sent no builder", () => {
    expect(buildDailyStory({ ...emptyInput, topMilitaryBuilder24h: builder(1, 1) }, nameFor)).toEqual([]);
    expect(buildDailyStory({ ...emptyInput, topMilitaryBuilder24h: null }, nameFor)).toEqual([]);
    expect(buildDailyStory(emptyInput, nameFor)).toEqual([]);
  });
});
