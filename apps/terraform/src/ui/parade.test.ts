import { expect, it } from "vitest";
import { atRisk } from "../rules/risk.js";
import { landRivals } from "../rules/engine.js";
import { neighbours } from "../rules/hex.js";
import type { Action } from "../rules/types.js";
import { bestSite, canLand, newGame } from "../rules/worldgen.js";
import { parade } from "./parade.js";

it("shows a big move one hex at a time, with a running total", () => {
  let points = 10;
  const seen: [number, string, number | undefined][] = [];
  let at = 0;
  const actions: Action[] = [4, 7, 9].map((hex) => ({ type: "grow", hex }));
  parade(actions, { give: () => { points += 3; }, points: () => points, later: (wait, run) => { at = wait; run(); }, show: (text, hex) => seen.push([at, text, hex]) });
  expect(seen).toEqual([[0, "3 more points", 4], [900, "6 more points", 7], [1800, "9 more points", 9]]);
});

it("opens every planet on a hex where the player can land", () => {
  for (let seed = 1; seed <= 12; seed += 1) { const game = newGame(seed, "verdant"); expect(canLand(game, bestSite(game) ?? -1)).toBe(true); }
});

it("warns of a building a rival has half surrounded, until it is upgraded or watched over", () => {
  const game = newGame(4, "verdant", { short: true });
  landRivals(game);
  game.day = 6;
  const hex = game.hexes.findIndex((at, i) => at.terrain === "land" && at.owner < 0 && neighbours(game.grid, i).every((n) => game.hexes[n]?.owner === -1 && game.hexes[n]?.terrain === "land"));
  Object.assign(game.hexes[hex] ?? {}, { owner: 0, piece: { kind: "forest" } });
  for (const n of neighbours(game.grid, hex)) Object.assign(game.hexes[n] ?? {}, { owner: 2, piece: { kind: "forest" } });
  for (const house of game.houses) house.resources.coins = 90;
  expect(atRisk(game).map(({ hex: at, rival }) => [at, rival.id])).toEqual([[hex, 2]]);
  const [me] = game.houses;
  if (me) me.guarded = true;
  expect(atRisk(game)).toEqual([]);
});
