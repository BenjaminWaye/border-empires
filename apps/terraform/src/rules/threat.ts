import { legacyHope } from "./aiVisions.js";
import { RULES } from "./content.js";
import { scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { legaciesOf, legacyFull } from "./visions.js";

const bestLegacy = (game: Game, house: House): number => Math.max(0, ...legaciesOf(game).map((legacy) => legacyFull(game, house, legacy)));
/** What a House usually still makes: its legacy, what its pledge adds, and what its coins buy. Fitted to 176 Houses' last days in simulated contests. */
const COIN = 0.094;
const comingTo = (game: Game, house: House): number => 1.23 * bestLegacy(game, house) + COIN * house.resources.coins + (house.pledged ? 4.6 : 0) + 1.6;

/** A fair reading of what a rival could still gain on the last day. Six in seven land inside it. Everything it uses is open to all. */
export const stillToCome = (game: Game, house: House): { readonly low: number; readonly high: number } => {
  const middle = comingTo(game, house);
  return { low: Math.max(0, Math.round(middle - 7)), high: Math.round(middle + 7) };
};

/** How close a House is to winning, counting what it has yet to spend. */
export const threatOf = (game: Game, house: House): number => scoreOf(game, house).total + comingTo(game, house);

/** Whether the player is near enough to winning that the rival next door makes it personal. */
export const isPlayerClose = (game: Game): boolean => {
  const me = game.houses[0];
  return me !== undefined && Math.max(...game.houses.map((house) => threatOf(game, house))) - threatOf(game, me) <= RULES.nemesisWithin;
};

/** Your planet steps ordered today. They score tonight whatever rivals do, so they are counted already. */
export const stepsOrdered = (game: Game): number =>
  [...game.pending.warm, ...game.pending.pours.map((pour) => pour.house), ...(game.meters.oxygen < game.goals.oxygen ? game.pending.green : [])].filter((id) => id === 0).length;

/** Where the last day is heading: the player's likely total beside the rival likeliest to win. A legacy counts only as far as it is likely to pay, and coins not yet spent count for what they usually buy, as they do for the rival. */
export const forecast = (game: Game): { readonly mine: number; readonly rival: House; readonly theirs: number } | undefined => {
  const me = game.houses[0];
  const [rival] = game.houses.slice(1).sort((a, b) => threatOf(game, b) - threatOf(game, a));
  if (!me || !rival || !game.lastDay) return undefined;
  const score = scoreOf(game, me);
  const legacy = legaciesOf(game).find(({ id }) => id === me.legacy);
  const later = legacy ? (me.pledged ? legacyFull(game, me, legacy) + RULES.pledgeBonus / 2 : legacyHope(game, me, legacy)) : Math.max(0, ...legaciesOf(game).map((one) => legacyHope(game, me, one)));
  // Coins in a sealed envelope are not gone: they buy something tonight or come back.
  const sealed = game.pending.sealed.filter((order) => order.house === 0);
  const coins = me.resources.coins + (game.fair.bids[0] ?? 0) + sealed.reduce((sum, order) => sum + order.bid + (order.cost.coins ?? 0), 0);
  return { mine: Math.round(score.total + stepsOrdered(game) + later + COIN * coins), rival, theirs: Math.round(threatOf(game, rival)) };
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
