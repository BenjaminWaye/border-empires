import { legacyHope } from "./aiVisions.js";
import { RULES } from "./content.js";
import { tonight } from "./foresee.js";
import { openPlots, plotCost } from "./plots.js";
import { standLoss, takeoverLoss } from "./risk.js";
import { scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { bestLegacy, legaciesOf, legacyFull } from "./visions.js";

/** What a House usually still makes: its legacy, what its pledge adds, and what its coins buy. Fitted to 176 Houses' last days in simulated contests. */
export const COIN = 0.094;
const comingTo = (game: Game, house: House): number => 1.23 * bestLegacy(game, house) + COIN * house.resources.coins + (house.pledged ? 4.6 : 0) + 1.6;

/** A fair reading of what a rival could still gain on the last day, from playing it out with other dice. Six in seven land inside it. */
export const stillToCome = (game: Game, house: House): { readonly low: number; readonly high: number } => {
  const middle = tonight(game)[house.id] ?? 0;
  return { low: Math.max(0, middle - RULES.foreseeWithin), high: middle + RULES.foreseeWithin };
};

/** How close a House is to winning, counting what it has yet to spend. */
export const threatOf = (game: Game, house: House): number => scoreOf(game, house).total + comingTo(game, house);

/** Your planet steps ordered today. They score tonight whatever rivals do, so they are counted already. */
export const stepsOrdered = (game: Game): number =>
  [...game.pending.warm, ...game.pending.pours.map((pour) => pour.house), ...(game.meters.oxygen < game.goals.oxygen ? game.pending.green : [])].filter((id) => id === 0).length;

/** The most any rival could still finish on. Which of them it is says who to watch, and who to strike. */
export const toBeat = (game: Game): { readonly rival: House; readonly points: number } | undefined =>
  game.houses.slice(1).map((rival) => ({ rival, points: scoreOf(game, rival).total + stillToCome(game, rival).high })).sort((a, b) => b.points - a.points)[0];

const endsOn = (game: Game, house: House): number => scoreOf(game, house).total + (tonight(game)[house.id] ?? 0);
/** Where the last day is heading: the player's likely total beside the rival likeliest to win. A legacy counts only as far as it is likely to pay, and coins not yet spent count for what they usually buy, as they do for the rival. */
export const forecast = (game: Game): { readonly mine: number; /** The same without the coins still in hand: what is there to be counted. */ readonly now: number; readonly rival: House; readonly theirs: readonly [number, number]; /** Points that announced strikes would cost, with nothing to stop them. */ readonly atStake: number; /** And what the worst takeover would, with a last stand on top. */ readonly takeover: number } | undefined => {
  const me = game.houses[0];
  const [rival] = game.houses.slice(1).sort((a, b) => (game.lastDay ? endsOn(game, b) - endsOn(game, a) : 0));
  if (!me || !rival || !game.lastDay) return undefined;
  const score = scoreOf(game, me);
  const legacy = legaciesOf(game).find(({ id }) => id === me.legacy);
  const later = legacy ? (me.pledged ? legacyFull(game, me, legacy) + RULES.pledgeBonus / 2 : legacyHope(game, me, legacy)) : Math.max(0, ...legaciesOf(game).map((one) => legacyHope(game, me, one)));
  const soon = stillToCome(game, rival);
  // Coins in a sealed envelope are not gone: they buy something tonight or come back.
  const sealed = game.pending.sealed.filter((order) => order.house === 0);
  const coins = me.resources.coins + (game.fair.bids[0] ?? 0) + sealed.reduce((sum, order) => sum + order.bid + (order.cost.coins ?? 0), 0);
  return { mine: Math.round(score.total + stepsOrdered(game) + later + COIN * coins), now: Math.round(score.total + stepsOrdered(game) + later), rival, theirs: [scoreOf(game, rival).total + soon.low, scoreOf(game, rival).total + soon.high], atStake: openPlots(game).reduce((sum, plot) => sum + plotCost(game, plot).points, 0), takeover: takeoverLoss(game) + standLoss(game) };
};

/** Points a House would end on if nothing more were built: what it has and its best legacy. */
const ifOver = (game: Game, house: House): number => { const score = scoreOf(game, house); return score.total + bestLegacy(game, house) + (house.pledged ? RULES.pledgeBonus : 0); };
/** Who leads once the end bonuses are counted, and by how much over the player, or the player over the next. */
export const leadWithBonuses = (game: Game): { readonly house: House; readonly by: number } | undefined => {
  const [first, second] = [...game.houses].sort((a, b) => ifOver(game, b) - ifOver(game, a));
  const me = game.houses[0];
  if (!first || !second || !me) return undefined;
  return { house: first, by: Math.round(ifOver(game, first) - ifOver(game, first === me ? second : me)) };
};
