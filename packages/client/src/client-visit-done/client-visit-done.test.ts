// The "I'm done" lamp's suggestions: danger first, only what can be done now, none dropped.
import { describe, expect, it } from "vitest";
import type { PersonalActivityCard } from "@border-empires/game-domain";
import { doneFace, doneKey, stillSeen, doneSuggestions, visitResults, manifestCount, manifestsThisVisit, type DoneInput } from "./client-visit-done.js";

const input = (extra: Partial<DoneInput> = {}): DoneInput => ({ attacks: [], flags: [], agenda: [], manpower: 692, garrisonCost: 20, plots: [], ...extra });
const kinds = (extra: Partial<DoneInput>): string[] => doneSuggestions(input(extra)).map((row) => row.kind);

describe("I'm done suggestions", () => {
  it("has nothing to say when nothing can be done, however much manpower is left", () => {
    expect(doneSuggestions(input())).toEqual([]);
  });

  it("puts attacks and stopped flags before ways to spend, and drops none", () => {
    const rows = doneSuggestions(input({
      attacks: [{ x: 3, y: 4, attackerName: "Konrad" }, { x: 5, y: 4, attackerName: "Mira" }],
      flags: [{ title: "Flag (8, 9) stalled", sub: "No target in range", x: 8, y: 9 }],
      build: { town: "Bromhall", x: 1, y: 1 },
      plots: [{ town: "Orikhall", x: 2, y: 2, count: 6 }]
    }));
    expect(rows.map((row) => row.kind)).toEqual(["attack", "flag", "build", "garrison"]);
    expect(rows[0]).toMatchObject({ title: "2 of your tiles are under attack", sub: "Konrad at (3, 4)", focus: { x: 3, y: 4 } });
  });

  // Regression (fast playtest run 10, pt-techtree): the button said "I'm done" with 8 drones never sent.
  // Regression (owner, 2026-12-29): "I'm done" lit up gold over 1,454 of 1,386 manpower with land and beacons to buy.
  it("offers a Relay Beacon, a held deposit and open land before saying it is done", () => {
    const rows = doneSuggestions(input({ manpower: 1_454, beacon: { manpower: 80, owned: 0 }, site: { x: 3, y: 4, name: "grain" }, openLand: 12, drones: 2 }));
    expect(rows.map((row) => row.kind)).toEqual(["beacon", "garrison", "expand", "explore"]);
    expect(rows[0]).toMatchObject({ title: "Build a Relay Beacon", sub: "80 manpower" });
    expect(rows[1]).toMatchObject({ title: "Garrison your grain", focus: { x: 3, y: 4 } });
    // Never which tile: where to expand is the player's to work out.
    expect(rows[2]).toMatchObject({ title: "12 open tiles in reach" });
    expect(rows[2]?.focus).toBeUndefined();
    expect(rows.slice(0, 3).map(doneFace)).toEqual([
      { icon: "build", word: "Build", sub: "Relay Beacon" }, { icon: "garrison", word: "Garrison", sub: "grain" }, { icon: "expand", word: "Expand", sub: "12 open tiles" }
    ]);
  });

  it("offers open land again once some of it was claimed", () => {
    const seen = doneSuggestions(input({ openLand: 12 })).map(doneKey);
    expect(stillSeen(seen, doneSuggestions(input({ openLand: 12 })), false)).toEqual(seen);
    // The count alone moves with the pool, rivals and waypoints: that is nothing new. A garrison started is.
    expect(stillSeen(seen, doneSuggestions(input({ openLand: 9 })), false)).toEqual(seen);
    expect(stillSeen(seen, doneSuggestions(input({ openLand: 9 })), true)).toEqual([]);
  });

  // The first Relay Beacons are up at once, so the busy count never rises.
  it("offers the next Relay Beacon once one more stands", () => {
    const seen = doneSuggestions(input({ beacon: { manpower: 80, owned: 0 } })).map(doneKey);
    expect(stillSeen(seen, doneSuggestions(input({ beacon: { manpower: 95, owned: 0 } })), true)).toEqual(seen);
    expect(stillSeen(seen, doneSuggestions(input({ beacon: { manpower: 95, owned: 1 } })), false)).toEqual([]);
  });

  it("offers the drones left last, without saying where to send them", () => {
    const rows = doneSuggestions(input({ drones: 8, plots: [{ town: "Orikhall", x: 2, y: 2, count: 6 }] }));
    expect(rows.map((row) => row.kind)).toEqual(["garrison", "explore"]);
    expect(rows[1]).toEqual({ kind: "explore", title: "8 drones ready", sub: "Explore the map" });
    expect(doneFace(rows[1]!)).toEqual({ icon: "explore", word: "Explore", sub: "8 drones" });
    expect(kinds({ drones: 0 })).toEqual([]);
  });

  it("offers drones again after a flight that leaves some", () => {
    const [before] = doneSuggestions(input({ drones: 8 }));
    expect(stillSeen([doneKey(before!)], doneSuggestions(input({ drones: 8 })), false)).toHaveLength(1);
    expect(stillSeen([doneKey(before!)], doneSuggestions(input({ drones: 5 })), false)).toEqual([]);
  });

  it("offers only as many garrisons as the pool pays for, at the town with most plots", () => {
    const plots = [{ town: "Bromhall", x: 1, y: 1, count: 2 }, { town: "Orikhall", x: 2, y: 2, count: 6 }];
    expect(doneSuggestions(input({ plots }))[0]).toMatchObject({ title: "Garrison 6 plots by Orikhall", sub: "120 manpower", focus: { x: 2, y: 2 } });
    expect(doneSuggestions(input({ plots, manpower: 59 }))[0]).toMatchObject({ title: "Garrison 2 plots by Orikhall", sub: "40 manpower" });
    expect(doneSuggestions(input({ plots, manpower: 19 }))).toEqual([]);
  });

  it("keeps the agenda's actions and drops what the player can only wait for", () => {
    const agenda = (["manpower_full", "town_ungarrisoned", "town_unfed", "town_upgrade", "town_upgrade_saving"] as const).map((kind) => ({ kind, title: kind, sub: "" }));
    expect(kinds({ agenda })).toEqual(["town_ungarrisoned", "town_upgrade"]);
    expect(kinds({ agenda, manpower: 5 })).toEqual(["town_upgrade"]);
    expect(kinds({ agenda, foodFix: { label: "Garrison grain", x: 7, y: 8 } })).toEqual(["food", "town_ungarrisoned", "town_upgrade"]);
    // It goes to the place; only the FOOD warning's own button gives the order.
    expect(doneSuggestions(input({ foodFix: { label: "Garrison grain", x: 7, y: 8 } }))[0]).toMatchObject({ sub: "Garrison grain", focus: { x: 7, y: 8 } });
  });
});

describe("this visit's results", () => {
  const cards = [
    { kind: "TERRITORY_FLIP_GROUP", occurredAt: 200, direction: "GAINED", tileCount: 12 },
    { kind: "TERRITORY_FLIP_GROUP", occurredAt: 210, direction: "LOST", tileCount: 1 },
    { kind: "BUILDING_COMPLETED", occurredAt: 220 },
    { kind: "TOWN_CAPTURED", occurredAt: 230 },
    { kind: "BUILDING_COMPLETED", occurredAt: 50 }
  ] as unknown as PersonalActivityCard[];

  it("counts only what happened since the visit began", () => {
    expect(visitResults(cards, 100, "me")).toEqual(["+12 tiles", "−1 tile", "1 town taken", "1 built"]);
    expect(visitResults(cards, 100, "me", 4)).toEqual(["+12 tiles", "−1 tile", "1 town taken", "4 Manifests", "1 built"]);
    expect(visitResults(cards, 1_000, "me")).toEqual([]);
    // One commission that brings the Transformer along is one Manifest.
    expect(manifestCount(["trade", "urban-mintworks", "plastics"])).toBe(2);
    // Counted from what the visit began with; the next visit, or a new season's empty tree, starts over.
    expect([manifestsThisVisit(1, 3), manifestsThisVisit(1, 5), manifestsThisVisit(2, 5), manifestsThisVisit(2, 6), manifestsThisVisit(2, 0), manifestsThisVisit(2, 1)]).toEqual([0, 2, 0, 1, 0, 1]);
  });
});

describe("the round button's words", () => {
  it("cuts each suggestion to a verb and a place", () => {
    const words = (row: Parameters<typeof doneFace>[0]): string => { const f = doneFace(row); return `${f.word}|${f.sub}`; };
    expect(words({ kind: "attack", title: "You are under attack", sub: "Konrad at (3, 4)", focus: { x: 3, y: 4 } })).toBe("Attacked|(3, 4)");
    expect(words({ kind: "garrison", title: "Garrison 6 plots by Bromhall", sub: "120 manpower" })).toBe("Garrison|6 by Bromhall");
    expect(words({ kind: "garrison", title: "Garrison a plot by Bromhall", sub: "20 manpower" })).toBe("Garrison|by Bromhall");
    expect(words({ kind: "build", title: "Build at Bromhall", sub: "Open build plot" })).toBe("Build|at Bromhall");
    expect(words({ kind: "waystation", title: "A Waystation is unopened", sub: "", focus: { x: 4, y: 5 } })).toBe("Activate|Waystation");
    expect(words({ kind: "town_ungarrisoned", title: "Bromhall is not garrisoned", sub: "" })).toBe("Garrison|Bromhall");
    expect(words({ kind: "town_upgrade", title: "Bromhall can become a City", sub: "" })).toBe("Upgrade|Bromhall");
    expect(words({ kind: "manifest", title: "A Manifest can be commissioned", sub: "10 Coin · you have 10" })).toBe("Manifest|10 Coin");
  });
});

describe("what the round button has already offered", () => {
  const garrison = (plots: number) => ({ kind: "garrison" as const, title: `Garrison ${plots} plots by Bromhall`, sub: "", focus: { x: 1, y: 2 } });
  const seen = [doneKey(garrison(6))];

  it("stays looked at while flags draw the pool down and fewer plots are affordable", () => {
    expect(stillSeen(seen, [garrison(5)], false)).toEqual(seen);
  });

  it("is offered again once something started, or after it went away", () => {
    expect(stillSeen(seen, [garrison(5)], true)).toEqual([]);
    expect(stillSeen(seen, [], false)).toEqual([]);
  });

  // Fast playtest run 3, pt-warlord: took a camp for 35 coin, and the card said only "+9 tiles, 1 built".
  it("counts the fights this player won and lost, and their plunder", () => {
    const fights = [
      { kind: "COMBAT", occurredAt: 200, attackerId: "me", attackerWon: true, pillagedGold: 35 },
      { kind: "COMBAT", occurredAt: 201, attackerId: "me", attackerWon: false, pillagedGold: 0 },
      { kind: "COMBAT", occurredAt: 202, attackerId: "ai-1", attackerWon: true, pillagedGold: 9 },
      { kind: "COMBAT_GROUP", occurredAt: 203, role: "ATTACKER", attempts: 5, captures: 2, pillagedGold: 0 },
      { kind: "COMBAT_GROUP", occurredAt: 204, role: "DEFENDER", attempts: 6, captures: 4, pillagedGold: 7 }
    ] as unknown as PersonalActivityCard[];
    expect(visitResults(fights, 100, "me")).toEqual(["3 attacks won", "4 attacks beaten back", "+35 coin plundered"]);
  });
});
