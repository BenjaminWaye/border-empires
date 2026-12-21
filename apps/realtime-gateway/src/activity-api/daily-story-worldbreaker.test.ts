import { describe, expect, it } from "vitest";

import { buildDailyStory } from "./daily-story.js";
import { FIXED_SIGNIFICANCE } from "./daily-story-significance.js";
import { buildWorldbreakerShot, type WorldbreakerStrikeInput } from "./daily-story-worldbreaker.js";

// 07:00:05 CET, just after the digest fires: the digest day is 20 Dec 07:00 to 21 Dec 07:00.
const NOW = Date.parse("2026-12-21T06:00:05Z");
const DAY_START = Date.parse("2026-12-20T06:00:00Z");
const DAY_END = Date.parse("2026-12-21T06:00:00Z");
const byId = (id: string): string => id;

const strike = (overrides: Partial<WorldbreakerStrikeInput> = {}): WorldbreakerStrikeInput => ({
  occurredAt: Date.parse("2026-12-20T20:00:00Z"),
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
    const event = buildWorldbreakerShot([strike()], NOW, byId);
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

  it("shows current display names, not the name logged at the shot", () => {
    const names: Record<string, string> = { p1: "House Brassmoor", p2: "House Galewright" };
    const nameFor = (id: string): string => names[id] ?? id;
    const event = buildWorldbreakerShot([strike({ casterId: "p1", casterName: "Empire 3F9A21", targetOwnerId: "p2", targetOwnerName: "Empire 77B0C4" })], NOW, nameFor);
    expect(event?.players).toEqual(["House Brassmoor", "House Galewright"]);
    // An id the leaderboard doesn't know keeps the logged name.
    const unknown = buildWorldbreakerShot([strike({ casterId: "gone", casterName: "House Kettleford" })], NOW, nameFor);
    expect(unknown?.players[0]).toBe("House Kettleford");
  });

  it("names a town that survived the blast as the target", () => {
    const event = buildWorldbreakerShot([strike({ townDestroyed: false, townsDestroyed: 0, structuresDestroyed: 0 })], NOW, byId);
    expect(event?.text).toBe(
      "House Kettleford fired the Worldbreaker Shot into House Waypoint's town of Ashford at (333, 202). The blast claimed 5,000,000 lives."
    );
  });

  it("says the shell found nothing, and ranks it low, when it destroyed nothing", () => {
    const event = buildWorldbreakerShot([strike({ townName: "", populationLost: 0, townDestroyed: false, townsDestroyed: 0, structuresDestroyed: 0 })], NOW, byId);
    expect(event?.text).toBe("House Kettleford fired the Worldbreaker Shot into House Waypoint's land at (333, 202). The blast found nothing to destroy.");
    expect(event?.significance).toBe(FIXED_SIGNIFICANCE.worldbreakerShotNoToll);
  });

  it("does not claim no buildings fell for a strike logged before the building count was kept", () => {
    const { structuresDestroyed: _s, townsDestroyed: _t, ...old } = strike();
    const event = buildWorldbreakerShot([{ ...old, townDestroyed: false }], NOW, byId);
    expect(event?.text).toBe(
      "House Kettleford fired the Worldbreaker Shot into House Waypoint's town of Ashford at (333, 202). The blast claimed 5,000,000 lives."
    );
  });

  // One shot per 24h: two records in a day are a shot re-fired after a sim
  // restart lost the first during its charge. Tell the one that landed, once.
  it("tells a single shot, the latest, never a sum", () => {
    const lost = strike({ occurredAt: Date.parse("2026-12-20T19:59:58Z"), structuresDestroyed: 9 });
    const event = buildWorldbreakerShot([strike(), lost], NOW, byId);
    expect(event?.text).toContain("destroyed 4 buildings.");
    expect(event?.text).not.toContain("In all");
  });

  it("reports the shot of the last digest day only, so no shot is told twice or missed", () => {
    expect(buildWorldbreakerShot([strike({ occurredAt: DAY_START })], NOW, byId)).toBeDefined();
    expect(buildWorldbreakerShot([strike({ occurredAt: DAY_START - 1 })], NOW, byId)).toBeUndefined();
    // Fired after 07:00: tomorrow's news.
    expect(buildWorldbreakerShot([strike({ occurredAt: DAY_END })], NOW, byId)).toBeUndefined();
    expect(buildWorldbreakerShot([strike({ occurredAt: DAY_END })], NOW + 24 * 60 * 60_000, byId)).toBeDefined();
    expect(buildWorldbreakerShot(undefined, NOW, byId)).toBeUndefined();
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
    const events = buildDailyStory({ ...quietDay, worldbreakerStrikes: [strike()] }, byId);
    expect(events.map((event) => event.type)).toEqual(["WORLDBREAKER_SHOT"]);
  });

  it("ranks the shot above a busy day's war", () => {
    const events = buildDailyStory(
      {
        ...quietDay,
        wars: [{ playerA: "p1", playerB: "p2", playerAName: "A", playerBName: "B", tileFlips24h: 120, tilesContested24h: 120, lastFlipAt: 0 }],
        worldbreakerStrikes: [strike()]
      },
      byId
    );
    expect(events.map((event) => event.type)).toEqual(["WORLDBREAKER_SHOT", "OPEN_WAR"]);
  });
});
