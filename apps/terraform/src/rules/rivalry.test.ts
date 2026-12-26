import { describe, expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { RULES } from "./content.js";
import { act, check, costOf, endDay, landRivals } from "./engine.js";
import { scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { newGame } from "./worldgen.js";

const start = (setup = {}): Game => { const game = newGame(7, undefined, setup); landRivals(game); return game; };
const houseOf = (game: Game, id: number): House => { const house = game.houses[id]; if (!house) throw new Error("no House"); return house; };

describe("rivalry", () => {
  it("sells sabotage any day after the opening, for a price that rises", () => {
    const game = start();
    const me = houseOf(game, 0);
    expect(check(game, 0, { type: "sabotage", target: 3 }).ok).toBe(false);
    while (game.day < RULES.schemesFrom) endDay(game);
    me.resources.coins = 200;
    const first = costOf(me, { type: "sabotage", target: 3 }).coins ?? 0;
    act(game, 0, { type: "sabotage", target: 3 });
    expect(houseOf(game, 3).struck.coins).toBe(RULES.sabotage.takes);
    expect(costOf(me, { type: "sabotage", target: 4 }).coins).toBe(first + RULES.sabotage.rise);
    expect(check(game, 0, { type: "sabotage", target: 3 })).toEqual({ ok: false, reason: "That House is on alert" });
    expect(check(game, 0, { type: "sabotage", target: 0 }).ok).toBe(false);
  });

  it("gives the World fair to the biggest bid, and only on the last day", () => {
    const game = start();
    expect(check(game, 0, { type: "fair", bid: 5 }).ok).toBe(false);
    game.lastDay = true;
    const me = houseOf(game, 0);
    me.resources.coins = 30;
    houseOf(game, 2).resources.coins = 25;
    act(game, 0, { type: "fair", bid: 10 });
    act(game, 0, { type: "fair", bid: 26 });
    expect(me.resources.coins).toBe(4);
    expect(check(game, 0, { type: "fair", bid: 31 }).ok).toBe(false);
    act(game, 2, { type: "fair", bid: 25 });
    const before = scoreOf(game, me).projects;
    expect(endDay(game)).toContainEqual({ type: "fair", house: 0, bid: 26 });
    expect(scoreOf(game, me).projects).toBe(before + RULES.fairPoints);
    expect(game.fair.winner).toBe(0);
  });

  it("clears a building and what it paid, and nothing else", () => {
    const game = start();
    const me = houseOf(game, 0);
    const hex = game.hexes.findIndex((at) => at.terrain === "land" && at.owner < 0);
    Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "building", project: "sun-field" } });
    const before = me.production.coins + me.production.heat + me.production.plants;
    act(game, 0, { type: "clear", hex });
    expect(game.hexes[hex]?.piece).toBeUndefined();
    expect(game.hexes[hex]?.owner).toBe(0);
    expect(me.production.coins + me.production.heat + me.production.plants).toBeLessThan(before);
    expect(check(game, 0, { type: "clear", hex: me.afc }).ok).toBe(false);
  });

  it("has only ruthless rivals sabotage", () => {
    const seen = (setup: object): number => {
      const game = start(setup);
      let count = 0;
      while (game.phase === "day") { count += playRivals(game).filter((event) => event.type === "struck" && event.project === "sabotage").length; endDay(game); }
      return count;
    };
    expect(seen({})).toBe(0);
    expect(seen({ ruthless: true })).toBeGreaterThan(0);
  });
});
