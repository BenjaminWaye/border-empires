import { expect, it } from "vitest";
import { landRivals } from "./engine.js";
import { landOf, placeIn, scoreOf, standings } from "./score.js";
import { newGame } from "./worldgen.js";

it("parts Houses level on points by who holds more land", () => {
  // Playtest: "You share the win. A ladder player wants a tiebreak."
  const game = newGame(4, undefined, { short: true });
  landRivals(game);
  game.phase = "over";
  const [me, rival] = game.houses;
  if (!me || !rival) throw new Error("no Houses");
  me.projectPoints = 200 - scoreOf(game, me).total;
  rival.projectPoints = 200 - scoreOf(game, rival).total;
  const free = game.hexes.findIndex((hex) => hex.owner < 0 && hex.terrain === "land");
  Object.assign(game.hexes[free] ?? {}, { owner: 1 });
  expect(scoreOf(game, me).total).toBe(scoreOf(game, rival).total);
  while (landOf(game, 0) >= landOf(game, 1)) Object.assign(game.hexes[game.hexes.findIndex((hex) => hex.owner < 0 && hex.terrain === "land")] ?? {}, { owner: 1 });
  expect(placeIn(game, 1)).toBe(1);
  expect(placeIn(game, 0)).toBe(2);
  expect(standings(game)[0]?.house.id).toBe(1);
});
