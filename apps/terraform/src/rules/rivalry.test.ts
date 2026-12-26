import { describe, expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { RULES } from "./content.js";
import { act, check, costOf, endDay, landRivals } from "./engine.js";
import { neighbours } from "./hex.js";
import { reachChanged, reachOf, rivalsReaching } from "./reach.js";
import { pointsIf, scoreOf } from "./score.js";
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

  it("keeps rivals off the hexes touching your cities", () => {
    const game = start();
    const city = [...reachOf(game, 1)].find((hex) => { const at = game.hexes[hex]; return at?.terrain === "land" && at.owner < 0 && neighbours(game.grid, hex).some((n) => reachOf(game, 1).has(n) && game.hexes[n]?.owner === -1 && game.hexes[n]?.terrain === "land"); }) ?? -1;
    Object.assign(game.hexes[city] ?? {}, { owner: 0, piece: { kind: "city" } });
    reachChanged(game);
    const theirs = game.houses.slice(1).map((house) => house.afc);
    for (const hex of neighbours(game.grid, city)) if (!theirs.some((afc) => neighbours(game.grid, afc).includes(hex))) expect(rivalsReaching(game, 0, hex)).toEqual([]);
  });

  it("previews exactly what a placement will add to the score, and changes nothing", () => {
    const game = start();
    const me = houseOf(game, 0);
    me.resources.plants = 60;
    me.manpower = 500;
    const hex = [...reachOf(game, 0)].find((i) => check(game, 0, { type: "forest", hex: i, pay: "plants" }).ok && rivalsReaching(game, 0, i).length === 0) ?? -1;
    const before = scoreOf(game, me).total;
    const promised = pointsIf(game, 0, hex, "forest");
    expect(scoreOf(game, me).total).toBe(before);
    act(game, 0, { type: "forest", hex, pay: "plants" });
    expect(scoreOf(game, me).total - before).toBe(promised);
  });

  it("gives a milestone to both Houses when they reach it level on the same night", () => {
    const game = start();
    houseOf(game, 2).rating = 31;
    houseOf(game, 4).rating = 31;
    endDay(game);
    expect(game.milestones["shaper"]).toEqual([2, 4]);
  });

  it("has fair rivals sabotage only a House that is running away with it", () => {
    let seen = 0;
    for (const setup of [{}, { ruthless: true }]) {
      const game = start(setup);
      while (game.phase === "day") {
        const [first, second] = game.dawn.map((score, id) => ({ id, total: score.total })).sort((a, b) => b.total - a.total);
        const runaway = (first?.total ?? 0) - (second?.total ?? 0) >= RULES.runaway;
        for (const event of playRivals(game)) {
          if (event.type !== "struck" || event.project !== "sabotage") continue;
          seen += 1;
          if (!game.kind.ruthless) { expect(runaway).toBe(true); expect(event.target).toBe(first?.id); }
        }
        endDay(game);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
