import { describe, expect, it } from "vitest";

import type { FrontlineHotspotView } from "@border-empires/game-domain";

import { buildDailyStory } from "./daily-story.js";

// Regression (owner, 2026-12-10): the marketing-clip recorder zooms to each
// story's x/y and skipped Open War ("House Rivetstone and House Quillhaven are
// locked in open war — 546 tiles changed hands") because only Fiercest
// Fighting carried a place. Every location comes from frontlineHotspots the
// response already has; story text never changes.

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

const hotspot = (x: number, y: number, flips24h: number, contestedBy: string[], manpowerLost24h = 0): FrontlineHotspotView => ({
  tileId: `${x},${y}`,
  x,
  y,
  flips24h,
  contestedBy,
  contestedByNames: contestedBy,
  manpowerLost24h
});

const war = (playerA: string, playerB: string, tilesContested24h: number) => ({
  playerA,
  playerB,
  playerAName: playerA,
  playerBName: playerB,
  tileFlips24h: tilesContested24h,
  tilesContested24h,
  lastFlipAt: 0
});

const openWar = (frontlineHotspots: FrontlineHotspotView[]) =>
  buildDailyStory({ ...emptyInput, wars: [war("rivet", "quill", 546)], frontlineHotspots }, nameFor).find((e) => e.type === "OPEN_WAR");

describe("buildDailyStory locations", () => {
  it("places Open War on the busiest hotspot both sides contest, over a busier one-sided front", () => {
    const event = openWar([
      hotspot(90, 90, 80, ["rivet", "other"]),
      hotspot(10, 20, 12, ["rivet", "quill"]),
      hotspot(30, 40, 30, ["quill", "rivet"])
    ]);
    expect(event).toMatchObject({ x: 30, y: 40 });
    expect(event!.text).toBe("rivet and quill are locked in open war — 546 tiles changed hands today.");
  });

  // A front with a third House would caption the wrong war in a public clip.
  it("leaves Open War unplaced when no hotspot involves both sides, even if each has its own front", () => {
    const event = openWar([hotspot(5, 5, 9, ["quill", "x"]), hotspot(7, 7, 14, ["rivet", "y"]), hotspot(1, 1, 99, ["x", "y"])]);
    expect(event).toBeDefined();
    expect(event).not.toHaveProperty("x");
  });

  it("leaves Open War without coordinates when no hotspot involves either side", () => {
    const event = openWar([hotspot(1, 1, 99, ["x", "y"])]);
    expect(event).toBeDefined();
    expect(event).not.toHaveProperty("x");
    expect(event).not.toHaveProperty("y");
  });

  it("breaks a flip tie on manpower lost, then on tile id, whatever the input order", () => {
    const tied = [hotspot(8, 8, 20, ["rivet", "quill"], 5), hotspot(3, 3, 20, ["rivet", "quill"], 50), hotspot(2, 2, 20, ["rivet", "quill"], 50)];
    expect(openWar(tied)).toMatchObject({ x: 2, y: 2 });
    expect(openWar([...tied].reverse())).toMatchObject({ x: 2, y: 2 });
  });

  it("keeps the war's place when the heaviest defeat folds into it", () => {
    const events = buildDailyStory(
      {
        ...emptyInput,
        wars: [war("alden", "freja", 476)],
        biggestSwing24h: { playerId: "alden", playerName: "alden", tilesLost: 475, netTilesLost: 475, windowStart: 0, windowEnd: 1000 },
        frontlineHotspots: [hotspot(60, 61, 40, ["alden", "bjorn"]), hotspot(12, 13, 25, ["freja", "alden"])]
      },
      nameFor
    );
    expect(events.map((e) => e.type)).toEqual(["OPEN_WAR", "FIERCEST_FIGHTING"]);
    expect(events[0]).toMatchObject({ x: 12, y: 13 });
    expect(events[0]!.text).toContain("alden is bleeding worst, down 475 tiles");
  });

  it("places a standalone Heaviest Defeat on the busiest front the loser is contesting", () => {
    const events = buildDailyStory(
      {
        ...emptyInput,
        biggestSwing24h: { playerId: "milo", playerName: "milo", tilesLost: 61, netTilesLost: 61, windowStart: 0, windowEnd: 1000 },
        frontlineHotspots: [hotspot(1, 1, 50, ["x", "y"]), hotspot(4, 6, 8, ["milo", "x"])]
      },
      nameFor
    );
    expect(events.find((e) => e.type === "BIGGEST_DEFEAT")).toMatchObject({ x: 4, y: 6, text: "milo lost 61 tiles today — more than any other empire." });
  });

  it("places Fiercest Attacker on its own front", () => {
    const events = buildDailyStory(
      {
        ...emptyInput,
        fiercestAttacker24h: { attackerId: "ivar", attackerName: "ivar", manpowerSpent: 6_000 },
        toughestTarget24h: { defenderId: "sigrid", defenderName: "sigrid", manpowerSpentAgainst: 5_000 },
        frontlineHotspots: [hotspot(1, 1, 3, ["ivar", "x"]), hotspot(2, 2, 2, ["sigrid", "y"])]
      },
      nameFor
    );
    expect(events.find((e) => e.type === "FIERCEST_ATTACKER")).toMatchObject({ x: 1, y: 1 });
  });

  // A tile that changed hands would contradict "Held the Line"; it fits "Under Siege".
  it("places Toughest Target only when its garrisons fell", () => {
    const target = (repelled: number, breached: number) =>
      buildDailyStory(
        {
          ...emptyInput,
          toughestTarget24h: { defenderId: "sigrid", defenderName: "sigrid", manpowerSpentAgainst: 5_000, garrisonAssaultsRepelled: repelled, garrisonAssaultsBreached: breached },
          frontlineHotspots: [hotspot(2, 2, 2, ["sigrid", "y"])]
        },
        nameFor
      ).find((e) => e.type === "TOUGHEST_TARGET");
    expect(target(2, 9)).toMatchObject({ headline: "Under Siege", x: 2, y: 2 });
    const held = target(9, 1);
    expect(held).toMatchObject({ headline: "Held the Line" });
    expect(held).not.toHaveProperty("x");
  });

  it("places a broken oath only where the two former allies now contest the same ground", () => {
    const broken = (frontlineHotspots: FrontlineHotspotView[]) =>
      buildDailyStory(
        { ...emptyInput, allianceBreaks: [{ playerA: "a", playerB: "b", brokenBy: "a", brokenAt: 500, noticeEndsAt: 900 }], frontlineHotspots },
        nameFor
      ).find((e) => e.type === "ALLIANCE_BROKEN");
    expect(broken([hotspot(3, 4, 5, ["b", "a"])])).toMatchObject({ x: 3, y: 4 });
    expect(broken([hotspot(3, 4, 5, ["a", "c"])])).not.toHaveProperty("x");
  });

  it("leaves whole-empire stories unlocated even when their players hold a hotspot", () => {
    const events = buildDailyStory(
      {
        ...emptyInput,
        now: 10_000,
        alliances: [{ playerA: "a", playerB: "b", since: 9_000, liege: "a" }],
        territoryMomentum: [{ playerId: "c", playerName: "c", tilesGained24h: 40, tilesLost24h: 0, net24h: 40 }],
        powerScore: [{ id: "d", name: "d", tiles: 10, incomePerMinute: 1, techs: 1, manpowerCap: 1, score: 10, rank: 1 }],
        frontlineHotspots: [hotspot(1, 1, 3, ["a", "b", "c", "d"])]
      },
      nameFor
    );
    for (const type of ["ALLIANCE_FORMED", "FASTEST_EXPANSION", "STRONGEST_EMPIRE"]) {
      const event = events.find((e) => e.type === type);
      expect(event, type).toBeDefined();
      expect(event, type).not.toHaveProperty("x");
    }
  });

  // Dedupe used to spare any story with x/y. Coordinates are clip-recorder
  // metadata now, so a located story that repeats a bigger one's players
  // must still be dropped -- otherwise locating them would change the digest.
  it("still drops a located story whose players a higher-ranked story already covered", () => {
    const events = buildDailyStory(
      {
        ...emptyInput,
        wars: [war("p1", "p2", 300)],
        fiercestAttacker24h: { attackerId: "p1", attackerName: "p1", manpowerSpent: 400 },
        frontlineHotspots: [hotspot(5, 5, 10, ["p1", "p2"])]
      },
      nameFor
    );
    expect(events.map((e) => e.type)).toEqual(["OPEN_WAR", "FIERCEST_FIGHTING"]);
  });
});
