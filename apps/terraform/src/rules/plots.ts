import { RULES, SABOTAGE } from "./content.js";
import { onWatch, runawayHouse, schemeDay, strikeLoss } from "./rivalry.js";
import { inGreatPlace } from "./places.js";
import { canBeRaided, raidLoss, softSpots } from "./raids.js";
import { bestLegacy } from "./visions.js";
import type { Action, Game, House, Plot } from "./types.js";

const wrongedLately = (game: Game, house: House): boolean => house.wronged !== undefined && game.day - house.wronged === 1;

/**
 * Some mornings rivals make up their minds to strike at the player that night, and are seen to. Nothing else they do to the player
 * is a strike, so knowing who, at what and at what cost makes the night watch a sum and not a guess. A House the player struck
 * yesterday comes first; after that whoever is closest in points. Only ruthless rivals plot two at once: one goes for land and the other for coins,
 * and a watch can only stand in one place.
 */
export const hatchPlot = (game: Game): void => {
  const me = game.houses[0];
  const last = game.plots?.[0];
  if (!me || game.kind.gentle || game.day < schemeDay(game) + 1) return;
  const mine = game.dawn[0]?.total ?? 0;
  // Ruthless rivals count what the end will pay too, so a quiet favourite is found out.
  const bound = (house: House): number => (game.dawn[house.id]?.total ?? 0) + (game.kind.ruthless ? bestLegacy(game, house) : 0);
  const leads = game.houses.every((house) => bound(house) <= bound(me));
  const angry = (house: House): boolean => wrongedLately(game, house);
  const grudges = game.houses.filter((house) => house.id > 0 && angry(house)).length;
  const quiet = me.alertUntil > game.day || me.guarded || game.day - (last?.day ?? -9) < (game.kind.ruthless && leads ? 1 : RULES.plotEvery);
  // Nobody bothers with a House that is out of the running, unless they are ruthless.
  const beneath = !game.kind.ruthless && game.dawn.filter(({ total }) => total > mine).length >= RULES.plotAgainstBest;
  if (!grudges && (quiet || beneath)) return;
  const near = (house: House): number => Math.abs((game.dawn[house.id]?.total ?? 0) - mine) - (angry(house) ? 1000 : 0);
  const pack = game.kind.ruthless && (game.lastDay || runawayHouse(game) === me || game.day >= schemeDay(game) + RULES.packAfter && leads) ? 2 : 1;
  const plotters = game.houses.filter(({ id }) => id > 0).sort((a, b) => near(a) - near(b)).slice(0, pack);
  const hex = softSpots(game, 0)[0]?.hex;
  // One plotter at a time takes turns: land one night, coins the next.
  const first = pack === 1 && last?.hex !== undefined ? 1 : 0;
  game.plots = plotters.map((house, i) => ({ house: house.id, day: game.day, ...(hex === undefined || i + first > 0 ? {} : { hex }), ...(angry(house) ? { grudge: true } : {}) }));
};

/** Tonight's plots against the player. */
export const plotsTonight = (game: Game): readonly Plot[] => (game.plots ?? []).filter((plot) => plot.day === game.day && !plot.settled);

/** Paying a plotter off stops one strike wherever it was aimed, so a watch can stand against the other. Once a day, and not with a House out for revenge. */
export const truceProblem = (game: Game, house: House, target: number, onto?: number): string | undefined => {
  const plot = plotsTonight(game).find((entry) => entry.house === target);
  if (house.id !== 0 || !plot) return "They plan nothing against you";
  if ((game.plots ?? []).some(({ day, settled }) => day === game.day && settled)) return "One truce a day";
  if (onto !== undefined && (onto === 0 || onto === target || !game.houses[onto])) return "Choose another rival";
  return plot.grudge ? "You struck them, so they won't take your coins" : undefined;
};
export const makeTruce = (game: Game, target: number, onto?: number): void => {
  game.plots = (game.plots ?? []).map((plot) => (plot.house === target && plot.day === game.day ? { ...plot, settled: true, ...(onto === undefined ? {} : { onto }) } : plot));
  const rival = game.houses[target];
  if (rival) rival.resources.coins += onto === undefined ? RULES.truceCoins : RULES.hireCoins;
};

/** Whether a plot goes for something on the player's land, and not for coins. */
export const atLand = (game: Game, plot: Plot): boolean => { const at = plot.hex === undefined ? undefined : game.hexes[plot.hex]; return at?.owner === 0 && canBeRaided(at) && !inGreatPlace(game, plot.hex ?? -1); };

/** What a plot costs the player if nothing stops it. */
export const plotCost = (game: Game, plot: Plot): { readonly points: number; readonly coins: number } => {
  const me = game.houses[0];
  if (atLand(game, plot)) return { points: raidLoss(game, plot.hex ?? -1), coins: 0 };
  return game.lastDay || !me ? { points: RULES.sabotage.points, coins: 0 } : { points: 0, coins: strikeLoss(game, me, SABOTAGE) };
};

/** The plots tonight that no watch stands against. */
export const openPlots = (game: Game): readonly Plot[] => plotsTonight(game).filter((plot) => { const [me] = game.houses; return me !== undefined && !onWatch(game, me, atLand(game, plot) ? "land" : "lander"); });

/** The House this one was paid to strike at tonight. */
const hiredFor = (game: Game, id: number): number | undefined => (game.plots ?? []).find((plot) => plot.house === id && plot.day === game.day)?.onto;
/** Whom a paid plotter would be sent after: the best placed rival that isn't the plotter. */
export const markFor = (game: Game, plotter: number): House | undefined => game.houses.filter(({ id }) => id > 0 && id !== plotter).sort((a, b) => (game.dawn[b.id]?.total ?? 0) - (game.dawn[a.id]?.total ?? 0))[0];

/** What the plotter does when its day comes. It has made up its mind, so a watch posted since doesn't put it off. */
export const plotAction = (game: Game, house: House): Action | undefined => {
  const onto = hiredFor(game, house.id);
  if (onto !== undefined) { const [spot] = softSpots(game, onto); return spot ? { type: "raid", hex: spot.hex } : { type: "sabotage", target: onto }; }
  const plot = plotsTonight(game).find((entry) => entry.house === house.id);
  if (!plot) return undefined;
  return atLand(game, plot) && plot.hex !== undefined ? { type: "raid", hex: plot.hex } : { type: "sabotage", target: 0 };
};
