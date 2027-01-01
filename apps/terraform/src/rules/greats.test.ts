import { plotsTonight } from "./plots.js";
import { describe, expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { GREATS, PROJECTS, RULES } from "./content.js";
import { act, check, endDay, incomeOf, landRivals } from "./engine.js";
import { houseAt } from "./reach.js";
import { greatTonight } from "./rivalry.js";
import { scoreOf } from "./score.js";
import type { Game } from "./types.js";
import { breakthroughsFor, legacyFull, legaciesOf, legacyPoints, sharedLegacy } from "./visions.js";
import { newGame } from "./worldgen.js";

const on = (day: number): Game => {
  const game = newGame(3, undefined, { short: true });
  landRivals(game);
  game.day = day;
  return game;
};

describe("great works", () => {
  it("share no id or name with a card, so none can be drawn for free", () => {
    const all = [...PROJECTS, ...GREATS];
    expect(new Set(all.map(({ id }) => id)).size).toBe(all.length);
    expect(new Set(all.map(({ name }) => name)).size).toBe(all.length);
  });

  it("come up one a night from their day, never the same twice, and not on the last day", () => {
    const game = on(RULES.greatFrom.short - 1);
    expect(greatTonight(game)).toBeUndefined();
    expect(check(game, 0, { type: "fair", bid: 1 }).ok).toBe(false);
    const seen = GREATS.map((_, night) => { game.day = RULES.greatFrom.short + night; return greatTonight(game); });
    expect(new Set(seen).size).toBe(GREATS.length);
    expect(seen).not.toContain(undefined);
    game.day = RULES.greatFrom.short;
    game.lastDay = true;
    expect(greatTonight(game)).toBeUndefined();
  });

  it("go to the biggest bid, score and work for the winner, and give every other House its coins back", () => {
    const game = on(RULES.greatFrom.short);
    Object.assign(game, { greats: ["star-harbour"] });
    const [me, rival] = [houseAt(game, 0), houseAt(game, 2)];
    me.resources.coins = 30;
    rival.resources.coins = 30;
    const [mine, theirs, points] = [incomeOf(game, me).coins, incomeOf(game, rival).coins, scoreOf(game, me).projects];
    act(game, 2, { type: "fair", bid: 19 });
    act(game, 0, { type: "fair", bid: 20 });
    expect(endDay(game)).toContainEqual({ type: "great", project: "star-harbour", house: 0, bid: 20, mine: 0 });
    expect(incomeOf(game, me).coins).toBeGreaterThanOrEqual(mine + 9);
    expect(scoreOf(game, me).projects).toBe(points + 8);
    expect(me.resources.coins).toBeLessThan(10 + incomeOf(game, me).coins + RULES.relief.most + 1);
    expect(rival.resources.coins).toBeGreaterThanOrEqual(30 + theirs);
    expect(game.fair.bids).toEqual({});
  });
});

describe("gentle contests", () => {
  it("leave out great works and pledges, and no rival leaps ahead in one night", () => {
    // Playtest: "I went to bed 9 points clear and woke up 3rd, because Aurelin had made 42 points overnight."
    for (const seed of [2, 4, 6]) {
      const game = newGame(seed, undefined, { short: true, gentle: true });
      landRivals(game);
      while (game.day < 8 && !game.lastDay && game.phase === "day") {
        expect(greatTonight(game)).toBeUndefined();
        const before = game.houses.map((house) => scoreOf(game, house).total);
        playRivals(game);
        endDay(game);
        for (const house of game.houses.slice(1)) expect(scoreOf(game, house).total - (before[house.id] ?? 0)).toBeLessThanOrEqual(30);
      }
      expect(game.houses.some((house) => house.pledged)).toBe(false);
    }
  });
});

describe("rivals who hit back", () => {
  it("answer a strike by the player with one of their own", () => {
    // Playtest: "across 14 nights I saw one strike aimed at me ... The rivals race hard but don't fight."
    const hits = [3, 5, 7, 9].filter((seed) => {
      const game = newGame(seed, undefined, { short: true });
      landRivals(game);
      game.day = 5;
      for (const house of game.houses) house.resources.coins = 200;
      act(game, 0, { type: "sabotage", target: 3 });
      expect(houseAt(game, 3).wronged).toBe(5);
      playRivals(game);
      endDay(game);
      expect(plotsTonight(game)[0]).toMatchObject({ house: 3, grudge: true });
      return playRivals(game).some((event) => (event.type === "struck" || event.type === "raided") && event.target === 0 && event.house === 3);
    });
    expect(hits.length).toBeGreaterThanOrEqual(3);
  });
});

describe("the bounty on the leader", () => {
  it("pays the first House each day to land a strike on whoever led that morning", () => {
    const game = on(5);
    const [me, leader, other] = [houseAt(game, 0), houseAt(game, 3), houseAt(game, 4)];
    const score = scoreOf(game, me);
    game.dawn = game.houses.map((_, id) => ({ ...score, total: id === 3 ? 90 : 60 }));
    for (const house of [me, other]) house.resources.coins = 200;
    const before = me.projectPoints;
    act(game, 0, { type: "sabotage", target: 4 });
    expect(me.projectPoints).toBe(before);
    act(game, 0, { type: "sabotage", target: 3 });
    expect(me.projectPoints).toBe(before + RULES.bounty);
    act(game, 4, { type: "sabotage", target: 3 });
    expect(other.projectPoints).toBe(0);
    game.day += 3;
    leader.guarded = true;
    act(game, 0, { type: "sabotage", target: 3 });
    expect(me.projectPoints).toBe(before + RULES.bounty);
  });
});

describe("choices that can't wait or ruin a contest", () => {
  it("closes a breakthrough once three Houses hold it", () => {
    // Playtest: "Waiting costs nothing and gives more information, so I just ignored it."
    const game = on(RULES.breakthroughDays.short[0]);
    const me = houseAt(game, 0);
    const [first, second] = breakthroughsFor(game, me);
    for (const id of [1, 2]) act(game, id, { type: "adopt", breakthrough: first ?? "" });
    expect(breakthroughsFor(game, me)).toContain(first);
    act(game, 3, { type: "adopt", breakthrough: first ?? "" });
    expect(breakthroughsFor(game, me)).not.toContain(first);
    expect(check(game, 0, { type: "adopt", breakthrough: first ?? "" }).ok).toBe(false);
    expect(check(game, 0, { type: "adopt", breakthrough: second ?? "" }).ok).toBe(true);
  });

  it("leaves two thirds of a legacy a rival had more of", () => {
    const game = on(6);
    Object.assign(game, { legacies: ["archive"], lastDay: true });
    const [me, rival] = [houseAt(game, 0), houseAt(game, 1)];
    const card = { id: "landing-day", points: 0 };
    me.played = Array.from({ length: 12 }, () => card);
    rival.played = Array.from({ length: 13 }, () => card);
    me.legacy = rival.legacy = "archive";
    const [legacy] = legaciesOf(game);
    if (!legacy) throw new Error("no legacy");
    expect(legacyPoints(game, me)).toBe(sharedLegacy(legacyFull(game, me, legacy)));
    expect(legacyPoints(game, me)).toBe(6);
    expect(legacyPoints(game, rival)).toBe(10);
  });
});
