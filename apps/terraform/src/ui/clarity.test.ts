import { describe, expect, it } from "vitest";
import { act, check, landRivals } from "../rules/engine.js";
import { RULES } from "../rules/content.js";
import { scoreOf } from "../rules/score.js";
import { canLand, goodSites, newGame } from "../rules/worldgen.js";
import { neighbours } from "../rules/hex.js";
import { groveWorth } from "./advice.js";
import { withArticle } from "./dom.js";
import { secondLook } from "./headlines.js";
import { promiseOf } from "./hexSheet.js";
import { surgeOf } from "./report.js";

const landed = (seed: number) => {
  const game = newGame(seed, undefined, { short: true });
  landRivals(game);
  const me = game.houses[0];
  if (!me) throw new Error("no House");
  return { game, me };
};

describe("numbers and words a player can trust", () => {
  it("says who had the best day and why", () => {
    const { game } = landed(4);
    game.day = 5;
    const zero = scoreOf(game, game.houses[0] ?? (() => { throw new Error("no House"); })());
    game.yesterday = game.houses.map(() => ({ ...zero }));
    game.dawn = game.houses.map((_, i) => (i === 3 ? { ...zero, cities: zero.cities + 20, total: zero.total + 20 } : { ...zero }));
    expect(surgeOf(game)?.text).toContain(`${game.houses[3]?.name} made 20 points yesterday, to your 0`);
    game.dawn = game.yesterday;
    expect(surgeOf(game)).toBeUndefined();
  });

  it("explains the name floating over a hex when that hex is tapped", () => {
    // Playtest: "'Garden city?' floated over the map. Tapping it opened the ordinary hex menu, with no explanation."
    const { game } = landed(4);
    const hex = 5 * game.grid.width + 10;
    const around = neighbours(game.grid, hex);
    for (const near of [hex, ...around]) Object.assign(game.hexes[near] ?? {}, { terrain: "land", basin: -1, owner: 0, piece: undefined });
    expect(promiseOf(game, hex)).toEqual([]);
    around.slice(0, 4).forEach((near) => Object.assign(game.hexes[near] ?? {}, { piece: { kind: "forest" } }));
    expect(promiseOf(game, hex).join(" ")).toContain("Garden city: a city touching 4 of your forests. A city here would make one");
  });

  it("promises exactly what growing several forests at once will add", () => {
    const { game, me } = landed(4);
    Object.assign(game.meters, game.goals);
    me.resources.coins = 200;
    const centre = game.hexes.findIndex((hex, i) => hex.terrain === "land" && neighbours(game.grid, i).filter((n) => game.hexes[n]?.terrain === "land").length >= 4);
    const grove = [centre, ...neighbours(game.grid, centre).filter((n) => game.hexes[n]?.terrain === "land").slice(0, 4)];
    for (const hex of grove) Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "forest" } });
    const ready = grove.filter((hex) => check(game, 0, { type: "grow", hex }).ok);
    expect(ready.length).toBeGreaterThan(2);
    const promised = groveWorth(game, ready);
    const before = scoreOf(game, me).total;
    for (const hex of ready) act(game, 0, { type: "grow", hex });
    expect(scoreOf(game, me).total - before).toBe(promised);
  });

  it("turns spare plants into coins", () => {
    const { game, me } = landed(4);
    Object.assign(me.resources, { coins: 3, plants: RULES.sellSpare.amount + 1, heat: 0 });
    act(game, 0, { type: "shift", pay: "plants" });
    expect(me.resources).toEqual({ coins: 3 + RULES.sellSpare.coins, plants: 1, heat: 0 });
    expect(check(game, 0, { type: "shift", pay: "plants" }).ok).toBe(false);
  });

  it("suggests good landings all over the map, each one legal", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const game = newGame(seed, undefined, { short: true });
      const sites = [...goodSites(game)];
      expect(sites.length).toBeGreaterThan(3);
      expect(sites.length).toBeLessThan(game.hexes.length / 6);
      expect(sites.every((hex) => canLand(game, hex))).toBe(true);
    }
  });

  it("asks once more before a day with nothing ordered", () => {
    const { game, me } = landed(4);
    expect(secondLook(game)).toContain("nothing");
    me.today.claims = 1;
    expect(secondLook(game)).toBeUndefined();
  });

  it("names places in good English", () => {
    expect([withArticle("hanging terraces"), withArticle("elder grove"), withArticle("green belt")]).toEqual(["hanging terraces", "an elder grove", "a green belt"]);
  });
});
