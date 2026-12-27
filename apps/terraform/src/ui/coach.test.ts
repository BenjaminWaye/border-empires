import { describe, expect, it } from "vitest";
import { RULES } from "../rules/content.js";
import { act, endDay, landRivals, reachOf } from "../rules/engine.js";
import { chargesFor } from "../rules/score.js";
import type { Game } from "../rules/types.js";
import { newGame } from "../rules/worldgen.js";
import { readyToGrow } from "./advice.js";
import { coachFor, lessonOf } from "./coach.js";
import { secondLook } from "./headlines.js";

const start = (): Game => { const game = newGame(3, undefined); landRivals(game); return game; };
const fence = (game: Game): void => { for (const hex of reachOf(game, 0)) { const at = game.hexes[hex]; if (at && at.owner < 0) Object.assign(at, { owner: 2 }); } };

describe("coaching", () => {
  it("teaches that forests beside cities score twice, once planet steps have been explained", () => {
    // Playtest: "You ordered 4 planet steps, the winner 15. That was the best advice in the game, and it came after I'd lost."
    const game = start();
    game.day = 2;
    expect(coachFor(game)).toContain("a coin every day after");
    game.day = 3;
    expect(coachFor(game)).toContain("scores twice");
  });

  it("points a boxed-in player at buyouts, and at a colony when there is nothing to buy", () => {
    const game = start();
    game.day = 9;
    const me = game.houses[0];
    if (me) Object.assign(me, { resources: { ...me.resources, coins: 100 } });
    fence(game);
    expect(coachFor(game)).toContain("buy out");
    for (const hex of game.hexes) if (hex.owner === 2) hex.piece = { kind: "city" };
    expect(coachFor(game)).toContain("send a colony");
    for (const hex of game.hexes) if (hex.owner < 0) hex.terrain = "ice";
    expect(coachFor(game)).toBeUndefined();
  });

  it("never sets a goal that needs land the House can't reach", () => {
    const game = start();
    game.day = 9;
    const house = game.houses[0];
    if (!house) throw new Error("missing House");
    expect(chargesFor(game, house, 0).map(({ id }) => id)).not.toEqual(expect.arrayContaining(["claims"]));
    expect(chargesFor(game, house, 0).length).toBeGreaterThan(0);
    game.lastDay = true;
    expect(chargesFor(game, house, 20).map(({ id }) => id)).not.toContain("claims");
  });

  it("names the biggest gap to the winner", () => {
    const game = start();
    const winner = game.houses[4];
    if (!winner) throw new Error("missing House");
    winner.projectPoints = 40;
    expect(lessonOf(game, 4)).toContain("projects scored 0, the winner's 40");
    expect(lessonOf(game, 0)).toBeUndefined();
  });
});

describe("growing many forests at once", () => {
  it("offers only as many as today's coins can pay for", () => {
    const game = newGame(7, undefined);
    landRivals(game);
    const me = game.houses[0];
    if (!me) throw new Error("no House");
    const dry = game.hexes.flatMap((hex, i) => (hex.terrain === "land" && hex.basin < 0 && hex.owner < 0 ? [i] : [])).slice(0, 5);
    for (const hex of dry) Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "forest" }, bonus: undefined });
    game.meters.oxygen = game.goals.oxygen;
    me.resources.coins = RULES.growForest.coins * 3 + RULES.growForest.rise * 3 + 1;
    const grove = readyToGrow(game);
    expect(grove).toHaveLength(3);
    for (const hex of grove) act(game, 0, { type: "grow", hex });
    expect(me.resources.coins).toBe(1);
  });
});

describe("a gentle contest", () => {
  it("has neighbours come round with something, each from a House of its own", () => {
    // Playtest: "Gentle rivals, days 2-6: mostly numbers. I barely noticed them."
    const visits = (gentle: boolean): string[] => {
      const game = newGame(12, "verdant", { gentle, short: true });
      landRivals(game);
      const givers: string[] = [];
      while (game.day < 7) {
        const before = game.houses[0]?.resources.plants ?? 0;
        for (const event of endDay(game)) if (event.type === "gift") {
          givers.push(game.houses[event.house]?.name ?? "");
          if (event.what === "plants") expect(game.houses[0]?.resources.plants).toBeGreaterThanOrEqual(before + event.amount);
        }
      }
      return givers;
    };
    expect(new Set(visits(true)).size).toBe(3);
    expect(visits(false)).toEqual([]);
  });
});

describe("the last day", () => {
  it("asks before coins are thrown away", () => {
    // Playtest: "I pressed Finish with 70 coins and no World fair bid. I saw no 'are you sure?'"
    const game = newGame(12, "verdant", { gentle: true });
    landRivals(game);
    game.lastDay = true;
    const me = game.houses[0];
    if (!me) throw new Error("no House");
    me.resources.coins = 70;
    expect(secondLook(game)).toContain("70 coins");
    me.resources.coins = 4;
    expect(secondLook(game)).toBeUndefined();
  });
});
