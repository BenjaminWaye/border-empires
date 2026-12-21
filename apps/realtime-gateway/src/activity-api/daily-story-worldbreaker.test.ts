import { describe, expect, it } from "vitest";

import { buildDailyStory } from "./daily-story.js";
import { FIXED_SIGNIFICANCE } from "./daily-story-significance.js";
import { buildWorldbreakerShot, type WorldbreakerStrikeInput } from "./daily-story-worldbreaker.js";

const HOUR_MS = 60 * 60_000;
const NOW = 100 * HOUR_MS;

const strike = (overrides: Partial<WorldbreakerStrikeInput> = {}): WorldbreakerStrikeInput => ({
  occurredAt: NOW - 3 * HOUR_MS,
  casterName: "House Kettleford",
  targetX: 333,
  targetY: 202,
  townName: "Ashford",
  populationLost: 5_000_000,
  targetOwnerName: "House Waypoint",
  townDestroyed: true,
  townsDestroyed: 1,
  structuresDestroyed: 4,
  ...overrides
});

describe("buildWorldbreakerShot", () => {
  it("tells who fired, at whom, and the toll in lives, towns and buildings", () => {
    const event = buildWorldbreakerShot([strike()], NOW);
    expect(event).toMatchObject({
      type: "WORLDBREAKER_SHOT",
      headline: "Worldbreaker Shot",
      text:
        "House Kettleford fired the Worldbreaker Shot into House Waypoint's land at (333, 202). " +
        "The blast claimed 5,000,000 lives, wiped Ashford off the map and destroyed 4 buildings.",
      significance: FIXED_SIGNIFICANCE.worldbreakerShot,
      players: ["House Kettleford", "House Waypoint"],
      x: 333,
      y: 202
    });
    // World Pulse copy carries no coordinates.
    expect(event?.dashboardText).toBe(
      "House Kettleford fired the Worldbreaker Shot into House Waypoint's land. " +
        "The blast claimed 5,000,000 lives, wiped Ashford off the map and destroyed 4 buildings."
    );
  });

  it("names a town that survived the blast as the target", () => {
    const event = buildWorldbreakerShot([strike({ townDestroyed: false, townsDestroyed: 0, structuresDestroyed: 0 })], NOW);
    expect(event?.text).toBe(
      "House Kettleford fired the Worldbreaker Shot into House Waypoint's town of Ashford at (333, 202). The blast claimed 5,000,000 lives."
    );
  });

  it("says the shell found nothing when it destroyed nothing", () => {
    const event = buildWorldbreakerShot([strike({ townName: "", populationLost: 0, townDestroyed: false, townsDestroyed: 0, structuresDestroyed: 0 })], NOW);
    expect(event?.text).toBe("House Kettleford fired the Worldbreaker Shot into House Waypoint's land at (333, 202). The blast found nothing to destroy.");
  });

  it("does not claim no buildings fell for a strike logged before the building count was kept", () => {
    const { structuresDestroyed: _omitted, townsDestroyed: _t, ...old } = strike({ townDestroyed: false });
    const event = buildWorldbreakerShot([{ ...old, townDestroyed: false }], NOW);
    expect(event?.text).toBe(
      "House Kettleford fired the Worldbreaker Shot into House Waypoint's town of Ashford at (333, 202). The blast claimed 5,000,000 lives."
    );
  });

  it("leads with the most devastating shot and totals the day's toll", () => {
    const event = buildWorldbreakerShot(
      [
        strike({ casterName: "House Rivetstone", townName: "", populationLost: 0, townDestroyed: false, townsDestroyed: 0, structuresDestroyed: 2 }),
        strike(),
        strike({ casterName: "House Galewright", townName: "Brine", populationLost: 2_000_000, townDestroyed: false, townsDestroyed: 0, structuresDestroyed: 1 })
      ],
      NOW
    );
    expect(event?.text).toBe(
      "House Kettleford fired the Worldbreaker Shot into House Waypoint's land at (333, 202). " +
        "The blast claimed 5,000,000 lives, wiped Ashford off the map and destroyed 4 buildings. " +
        "In all, 3 Worldbreaker Shots fell today: 7,000,000 lives lost, 1 town erased and 7 buildings destroyed."
    );
  });

  it("ignores shots older than a day", () => {
    expect(buildWorldbreakerShot([strike({ occurredAt: NOW - 25 * HOUR_MS })], NOW)).toBeUndefined();
    expect(buildWorldbreakerShot(undefined, NOW)).toBeUndefined();
  });
});

describe("buildDailyStory with Worldbreaker Shots", () => {
  const quietDay = {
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
    now: NOW
  };

  // Regression (owner, 2026-12-21): the digest said nothing about a World
  // Engine strike, its lives lost or its buildings destroyed.
  it("reports the day's Worldbreaker Shot", () => {
    const events = buildDailyStory({ ...quietDay, worldbreakerStrikes: [strike()] }, (id) => id);
    expect(events.map((event) => event.type)).toEqual(["WORLDBREAKER_SHOT"]);
  });

  it("ranks the shot above a busy day's war", () => {
    const events = buildDailyStory(
      {
        ...quietDay,
        wars: [{ playerA: "p1", playerB: "p2", playerAName: "A", playerBName: "B", tileFlips24h: 120, tilesContested24h: 120, lastFlipAt: 0 }],
        worldbreakerStrikes: [strike()]
      },
      (id) => id
    );
    expect(events.map((event) => event.type)).toEqual(["WORLDBREAKER_SHOT", "OPEN_WAR"]);
  });
});
