import { describe, expect, it } from "vitest";
import { playRivals } from "./ai.js";
import { act, endDay, landRivals } from "./engine.js";
import { hatchPlot, plotTonight } from "./plots.js";
import { scoreOf } from "./score.js";
import type { Game } from "./types.js";
import { newGame } from "./worldgen.js";

/** Day 5, the player leading by a little and owning one arcology. */
const start = (kind = {}): { game: Game; hex: number } => {
  const game = newGame(6, "verdant", { short: true, ...kind });
  landRivals(game);
  while (game.day < 5) endDay(game);
  const hex = game.hexes.findIndex((at) => at.terrain === "land" && at.owner < 0 && at.basin < 0);
  Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "city", grown: true } });
  game.plot = undefined;
  const me = game.houses[0];
  if (!me) throw new Error("no House");
  const score = scoreOf(game, me);
  game.dawn = game.houses.map((_, id) => ({ ...score, total: 60 - id }));
  hatchPlot(game);
  for (const house of game.houses) house.resources.coins = 80;
  return { game, hex };
};

describe("plots against the player", () => {
  it("are seen at dawn, made by whoever is closest, and carried out that night", () => {
    const { game, hex } = start();
    expect(plotTonight(game)).toEqual({ house: 1, day: 5, hex });
    const events = playRivals(game);
    expect(events).toContainEqual(expect.objectContaining({ type: "raided", house: 1, target: 0, hex, turned: false }));
    expect(game.hexes[hex]?.piece?.grown).toBe(false);
  });

  it("run into a night watch posted after they were seen", () => {
    const { game, hex } = start();
    act(game, 0, { type: "guard" });
    expect(playRivals(game)).toContainEqual(expect.objectContaining({ type: "raided", house: 1, target: 0, turned: true }));
    expect(game.hexes[hex]?.piece?.grown).toBe(true);
  });

  it("never happen to a player whose rivals are gentle, or who is far from the lead of a fair contest", () => {
    expect(plotTonight(start({ gentle: true }).game)).toBeUndefined();
    const { game } = start();
    game.plot = undefined;
    game.dawn = game.dawn.map((score, id) => ({ ...score, total: id === 0 ? 10 : 60 }));
    hatchPlot(game);
    expect(plotTonight(game)).toBeUndefined();
  });
});
