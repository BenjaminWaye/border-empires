import { describe, expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { RULES } from "./content.js";
import { act, check, endDay, landRivals } from "./engine.js";
import { dawnPlace, firmOf, gainIf, growthPoints, likelyPlace, milestonesOf, pointsIf, scoreOf, standings } from "./score.js";
import { neighbours } from "./hex.js";
import type { Game, House } from "./types.js";
import { BREAKTHROUGHS, breakthroughsFor, LEGACIES, legacyFull, legacyPoints } from "./visions.js";
import { newGame } from "./worldgen.js";

const start = (short = true): Game => { const game = newGame(5, undefined, { short }); landRivals(game); return game; };
const houseOf = (game: Game, id: number): House => { const house = game.houses[id]; if (!house) throw new Error("no House"); return house; };

describe("breakthroughs", () => {
  it("opens one choice of three on each of two days, and waits if you do", () => {
    const game = start();
    const me = houseOf(game, 0);
    expect(breakthroughsFor(game, me)).toEqual([]);
    game.day = RULES.breakthroughDays.short[0] + 1;
    const first = breakthroughsFor(game, me);
    expect(first).toHaveLength(3);
    act(game, 0, { type: "adopt", breakthrough: first[0] ?? "" });
    expect(check(game, 0, { type: "adopt", breakthrough: first[1] ?? "" }).ok).toBe(false);
    game.day = RULES.breakthroughDays.short[1];
    const second = breakthroughsFor(game, me);
    expect(second).toHaveLength(3);
    expect(second.some((id) => first.includes(id))).toBe(false);
  });

  it("changes what a hex is worth on the map from the moment it is chosen", () => {
    const game = start();
    const me = houseOf(game, 0);
    const wet = game.hexes.findIndex((at) => at.terrain === "land" && at.owner < 0);
    for (const hex of [wet + 1]) Object.assign(game.hexes[hex] ?? {}, { terrain: "ocean", owner: -1, piece: undefined });
    const before = pointsIf(game, 0, wet, "forest");
    me.breakthroughs.push("living-shores");
    expect(pointsIf(game, 0, wet, "forest")).toBe(before + 1);
  });

  it("is taken by every rival in a real contest, and no single one is taken by all", () => {
    const game = start();
    while (game.phase === "day") { playRivals(game); endDay(game); }
    for (const house of game.houses) { expect(house.breakthroughs).toHaveLength(2); expect(house.legacy).toBeDefined(); }
    for (const turn of [0, 1]) expect(new Set(game.houses.map((house) => house.breakthroughs[turn])).size).toBeGreaterThan(1);
    expect(new Set(BREAKTHROUGHS.map(({ id }) => id)).size).toBe(8);
  });
});

describe("legacies", () => {
  it("pays in full unless a greater one of the same kind is left, and only once the contest is over", () => {
    const game = start();
    const [me, rival] = [houseOf(game, 0), houseOf(game, 1)];
    expect(check(game, 0, { type: "legacy", legacy: game.legacies[0] ?? "" }).ok).toBe(false);
    const archive = LEGACIES.find(({ id }) => id === "archive");
    if (!archive) throw new Error("no archive");
    me.played.push(...Array.from({ length: 6 }, () => ({ id: "seed-barrage", points: 0 })));
    rival.played.push(...Array.from({ length: 9 }, () => ({ id: "seed-barrage", points: 0 })));
    me.legacy = "archive";
    expect(legacyPoints(game, me)).toBe(6);
    rival.legacy = "archive";
    expect(legacyPoints(game, me)).toBe(3);
    expect(legacyPoints(game, rival)).toBe(legacyFull(game, rival, archive));
    const total = scoreOf(game, me).total;
    game.phase = "over";
    expect(scoreOf(game, me).total).toBe(total + 3);
  });
});

describe("points that are safe", () => {
  it("never drop because a rival passed you for an award", () => {
    // Playtest: "I woke to 44 after going to bed on 52". Awards are held apart until the end.
    const game = start();
    const me = houseOf(game, 0);
    game.hexes.forEach((at) => { if (at.owner < 0 && at.terrain === "land") at.owner = 0; });
    const before = scoreOf(game, me);
    game.hexes.forEach((at) => { if (at.owner === 0 && !at.piece) at.owner = 1; });
    const after = scoreOf(game, me);
    expect(after.awards).toBeLessThanOrEqual(before.awards);
    expect(firmOf(after)).toBe(firmOf(before));
  });
});

describe("the prizes on a planet", () => {
  it("never races Houses for forests alone: each planet has one race for growing, one for settling and one for building", () => {
    // Playtest: two planets in a row had the same four milestones, and half of them were forests.
    const kinds = [["forester", "warden", "reefkeeper"], ["founder", "harbourmaster", "pathfinder"], ["machinist", "patron", "works"]];
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const ids = milestonesOf(newGame(seed, undefined, { short: true })).map(({ id }) => id);
      expect(ids).toHaveLength(4);
      for (const kind of kinds) expect(ids.filter((id) => kind.includes(id))).toHaveLength(1);
      ids.forEach((id) => seen.add(id));
    }
    expect(seen.size).toBe(10);
  });
});

describe("points on show", () => {
  it("counts a breakthrough in what letting a forest grow wild adds, and leaves the map as it was", () => {
    // Playtest: the button promised 2 points and paid 3.
    const game = start();
    const me = houseOf(game, 0);
    const hex = game.hexes.findIndex((at) => at.terrain === "land" && at.owner < 0);
    const at = game.hexes[hex];
    if (!at) throw new Error("no hex");
    Object.assign(at, { owner: 0, piece: { kind: "forest" } });
    expect(growthPoints(game, hex)).toBe(RULES.growForest.points);
    me.breakthroughs = ["old-growth"];
    expect(growthPoints(game, hex)).toBe(RULES.growForest.points + 1);
    expect(at.piece?.grown).toBeFalsy();
  });

  it("orders Houses by the points shown, and keeps awards apart until the end", () => {
    // Playtest: a House with 89 was listed above one with 94, because awards still to be won were counted in.
    const game = start();
    game.dawn = game.houses.map((house) => ({ ...scoreOf(game, house), awards: house.id === 1 ? 10 : 0, total: scoreOf(game, house).total + (house.id === 1 ? 10 : 0) }));
    houseOf(game, 2).rating += 5;
    game.dawn = game.dawn.map((score, id) => (id === 2 ? { ...score, rating: score.rating + 5, total: score.total + 5 } : score));
    expect(dawnPlace(game, 2)).toBe(1);
    expect(dawnPlace(game, 1)).toBe(2);
    const shown = standings(game).map(({ score }) => firmOf(score));
    expect(shown).toEqual([...shown].sort((a, b) => b - a));
  });

  it("tells points from a breakthrough apart from points for an award", () => {
    // Playtest: "3 points, 2 of them for an award", when the 2 came at once from Deep woods.
    const game = start();
    const me = houseOf(game, 0);
    me.breakthroughs = ["living-shores"];
    const sea = game.basins[0]?.hexes[0] ?? -1;
    const drowned = game.hexes[sea];
    if (!drowned) throw new Error("no basin");
    drowned.terrain = "ocean";
    const shore = neighbours(game.grid, sea).find((n) => game.hexes[n]?.terrain === "land" && (game.hexes[n]?.owner ?? 0) < 0) ?? -1;
    expect(gainIf(game, 0, shore, "forest")).toMatchObject({ breakthroughs: 1, awards: 0 });
  });

  it("warns where you are heading when rivals have yet to move", () => {
    // Playtest: 1st in Standings all day, then 7th by morning.
    const game = start();
    const scores = game.houses.map((house) => scoreOf(game, house));
    game.yesterday = scores;
    game.dawn = scores.map((score, id) => (id === 0 ? score : { ...score, rating: score.rating + 6, total: score.total + 6 }));
    houseOf(game, 0).rating += 8;
    expect(likelyPlace(game, 0)).toBe(8);
    expect(likelyPlace(game, 0, 5)).toBe(1);
  });
});

describe("gentle rivals", () => {
  it("leave the ground around your lander free for the first days", () => {
    // Playtest: a rival's flags and city stood against the first forest by day 3.
    const near = (gentle: boolean, day: number): (string | undefined)[] => {
      const game = newGame(5, undefined, { short: true, gentle });
      landRivals(game);
      game.day = day;
      const home = houseOf(game, 0).afc;
      const spot = neighbours(game.grid, home).find((n) => game.hexes[n]?.terrain === "land" && (game.hexes[n]?.owner ?? 0) < 0) ?? -1;
      // Even a rival that already owns ground beside it.
      const rival = houseOf(game, 1);
      Object.assign(rival, { afc: spot });
      return neighbours(game.grid, spot).filter((n) => n !== home && game.hexes[n]?.terrain === "land" && neighbours(game.grid, home).includes(n)).map((hex) => { const verdict = check(game, 1, { type: "claim", hex }); return verdict.ok ? undefined : verdict.reason; });
    };
    const guarded = near(true, 1);
    expect(guarded.length).toBeGreaterThan(0);
    expect(guarded.every((reason) => reason === "Too close to a new settlement")).toBe(true);
    expect(near(true, RULES.elbowRoom.until)).not.toContain("Too close to a new settlement");
    expect(near(false, 1)).not.toContain("Too close to a new settlement");
  });
});
