import { RULES, SABOTAGE } from "./content.js";
import { runawayHouse, schemeDay, strikeLoss } from "./rivalry.js";
import type { Action, Game, House, Plot } from "./types.js";

/** What the player has that a rival would most like to see gone: an arcology, else a wild forest. */
const prizeOf = (game: Game): number | undefined => {
  const grown = game.hexes.flatMap((at, hex) => (at.owner === 0 && at.piece?.grown && at.piece.kind !== "building" ? [{ hex, city: at.piece.kind === "city" }] : []));
  return (grown.find(({ city }) => city) ?? grown[0])?.hex;
};

const wrongedLately = (game: Game, house: House): boolean => house.wronged !== undefined && game.day - house.wronged === 1;

/**
 * Some mornings rivals make up their minds to strike at the player that night, and are seen to. Nothing else they do to the player
 * is a strike, so knowing who, at what and at what cost makes the night watch a sum and not a guess. A House the player struck
 * yesterday comes first; after that whoever is closest in points. When two plot at once, one goes for land and the other for coins,
 * and a watch can only stand in one place.
 */
export const hatchPlot = (game: Game): void => {
  const me = game.houses[0];
  const last = game.plots?.[0];
  if (!me || game.kind.gentle || game.day < schemeDay(game) + 1) return;
  const mine = game.dawn[0]?.total ?? 0;
  const leads = game.dawn.every(({ total }) => total <= mine);
  const angry = (house: House): boolean => wrongedLately(game, house);
  const grudges = game.houses.filter((house) => house.id > 0 && angry(house)).length;
  const quiet = me.alertUntil > game.day || me.guarded || game.day - (last?.day ?? -9) < (game.kind.ruthless && leads ? 1 : RULES.plotEvery);
  // Nobody bothers with a House that is out of the running, unless they are ruthless.
  const beneath = !game.kind.ruthless && game.dawn.filter(({ total }) => total > mine).length >= RULES.plotAgainstBest;
  if (!grudges && (quiet || beneath)) return;
  const near = (house: House): number => Math.abs((game.dawn[house.id]?.total ?? 0) - mine) - (angry(house) ? 1000 : 0);
  const pack = game.lastDay || runawayHouse(game) === me || (game.kind.ruthless && game.day >= schemeDay(game) + RULES.packAfter && leads) ? 2 : 1;
  const plotters = game.houses.filter(({ id }) => id > 0).sort((a, b) => near(a) - near(b)).slice(0, pack);
  const hex = prizeOf(game);
  // One plotter at a time takes turns: land one night, coins the next.
  const first = pack === 1 && last?.hex !== undefined ? 1 : 0;
  game.plots = plotters.map((house, i) => ({ house: house.id, day: game.day, ...(hex === undefined || i + first > 0 ? {} : { hex }), ...(angry(house) ? { grudge: true } : {}) }));
};

/** Tonight's plots against the player. */
export const plotsTonight = (game: Game): readonly Plot[] => (game.plots ?? []).filter((plot) => plot.day === game.day);

/** Whether a plot goes for something the player has grown, and not for coins. */
export const atLand = (game: Game, plot: Plot): boolean => { const at = plot.hex === undefined ? undefined : game.hexes[plot.hex]; return at?.owner === 0 && at.piece?.grown === true; };

/** What a plot costs the player if nothing stops it. */
export const plotCost = (game: Game, plot: Plot): { readonly points: number; readonly coins: number } => {
  const me = game.houses[0];
  if (atLand(game, plot)) return game.hexes[plot.hex ?? -1]?.piece?.kind === "city" ? { points: RULES.growCity.points, coins: 0 } : { points: RULES.growForest.points, coins: 0 };
  return game.lastDay || !me ? { points: RULES.sabotage.points, coins: 0 } : { points: 0, coins: strikeLoss(game, me, SABOTAGE) };
};

/** What the plotter does when its day comes. It has made up its mind, so a watch posted since doesn't put it off. */
export const plotAction = (game: Game, house: House): Action | undefined => {
  const plot = plotsTonight(game).find((entry) => entry.house === house.id);
  if (!plot) return undefined;
  return atLand(game, plot) && plot.hex !== undefined ? { type: "raid", hex: plot.hex } : { type: "sabotage", target: 0 };
};
