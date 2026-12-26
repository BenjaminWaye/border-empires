import { describe, expect, it } from "vitest";
import { RULES } from "./content.js";
import { act, check, endDay, landRivals, reachOf } from "./engine.js";
import { neighbours } from "./hex.js";
import { reachChanged } from "./reach.js";
import { pointsIf, scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { newGame } from "./worldgen.js";

const start = (): Game => { const game = newGame(7, undefined); landRivals(game); return game; };
const me = (game: Game): House => { const house = game.houses[0]; if (!house) throw new Error("no House"); return house; };
/** Two touching hexes in reach, turned to open sea. */
const openSea = (game: Game): readonly [number, number] => {
  const reach = reachOf(game, 0);
  for (const a of reach) for (const b of neighbours(game.grid, a)) {
    if (!reach.has(b) || [a, b].some((hex) => game.hexes[hex]?.owner !== -1)) continue;
    for (const hex of [a, b]) Object.assign(game.hexes[hex] ?? {}, { terrain: "ocean", piece: undefined, bonus: undefined });
    return [a, b];
  }
  throw new Error("no sea");
};

describe("reefs", () => {
  it("grow at once on open sea in reach, one to a hex, and score more side by side", () => {
    const game = start();
    const [a, b] = openSea(game);
    const house = me(game);
    house.resources.plants = 50;
    expect(check(game, 0, { type: "reef", hex: house.afc, pay: "plants" }).ok).toBe(false);
    const before = scoreOf(game, house).forests;
    act(game, 0, { type: "reef", hex: a, pay: "plants" });
    expect(scoreOf(game, house).forests).toBe(before + 1);
    expect(check(game, 0, { type: "reef", hex: a, pay: "plants" }).ok).toBe(false);
    expect(pointsIf(game, 0, b, "reef")).toBe(3);
    act(game, 0, { type: "reef", hex: b, pay: "plants" });
    expect(scoreOf(game, house).forests).toBe(before + 4);
  });

  it("score 1 more beside your own city, not a rival's", () => {
    const game = start();
    const [a, b] = openSea(game);
    Object.assign(game.hexes[b] ?? {}, { terrain: "land", owner: 1, piece: { kind: "city" } });
    reachChanged(game);
    expect(pointsIf(game, 0, a, "reef")).toBe(1);
    Object.assign(game.hexes[b] ?? {}, { owner: 0 });
    expect(pointsIf(game, 0, a, "reef")).toBe(2);
  });
});

describe("relief", () => {
  it("sends coins to Houses well behind the leader, and none to the leader or on the first days", () => {
    const game = start();
    const [leader, trailing] = [game.houses[3], game.houses[5]];
    if (!leader || !trailing) throw new Error("no House");
    leader.projectPoints += 30;
    endDay(game);
    expect(trailing.relief).toBe(0);
    while (game.day < RULES.relief.from) endDay(game);
    expect(leader.relief).toBe(0);
    expect(trailing.relief).toBe(RULES.relief.most);
  });
});
