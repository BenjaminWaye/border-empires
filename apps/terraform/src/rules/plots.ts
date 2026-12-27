import { RULES } from "./content.js";
import { schemeDay } from "./rivalry.js";
import type { Action, Game, House, Plot } from "./types.js";

/** What the player has that a rival would most like to see gone: an arcology, else a wild forest. */
const prizeOf = (game: Game): number | undefined => {
  const grown = game.hexes.flatMap((at, hex) => (at.owner === 0 && at.piece?.grown && at.piece.kind !== "building" ? [{ hex, city: at.piece.kind === "city" }] : []));
  return (grown.find(({ city }) => city) ?? grown[0])?.hex;
};

/**
 * Now and then a rival makes up its mind at dawn to strike at the player that night, and is seen to. Knowing who, and at what,
 * makes a night watch a choice. The plotter is whoever is closest in points, so it is the player's own race that bites back.
 */
export const hatchPlot = (game: Game): void => {
  const me = game.houses[0];
  const last = game.plot?.day ?? -9;
  if (!me || game.kind.gentle || game.day < schemeDay(game) + 1 || me.alertUntil > game.day || me.guarded || game.day - last < RULES.plotEvery[game.kind.ruthless ? "ruthless" : "fair"]) return;
  const mine = game.dawn[0]?.total ?? 0;
  // Nobody bothers with a House that is out of the running, unless they are ruthless.
  if (!game.kind.ruthless && game.dawn.filter(({ total }) => total > mine).length >= RULES.plotAgainstBest) return;
  const [plotter] = game.houses.filter(({ id }) => id > 0).sort((a, b) => Math.abs((game.dawn[a.id]?.total ?? 0) - mine) - Math.abs((game.dawn[b.id]?.total ?? 0) - mine));
  if (!plotter) return;
  const hex = prizeOf(game);
  game.plot = { house: plotter.id, day: game.day, ...(hex === undefined ? {} : { hex }) };
};

/** Tonight's plot against the player, if there is one. */
export const plotTonight = (game: Game): Plot | undefined => (game.plot?.day === game.day ? game.plot : undefined);

/** What the plotter does when its day comes. It has made up its mind, so a watch posted since doesn't put it off. */
export const plotAction = (game: Game, house: House): Action | undefined => {
  const plot = plotTonight(game);
  if (plot?.house !== house.id) return undefined;
  const at = plot.hex === undefined ? undefined : game.hexes[plot.hex];
  return plot.hex !== undefined && at?.owner === 0 && at.piece?.grown ? { type: "raid", hex: plot.hex } : { type: "sabotage", target: 0 };
};
