import { legacyHope } from "./aiVisions.js";
import { RULES } from "./content.js";
import { firmOf, scoreOf } from "./score.js";
import type { Game, House } from "./types.js";
import { legaciesOf, legacyFull } from "./visions.js";

const bestLegacy = (game: Game, house: House): number => Math.max(0, ...legaciesOf(game).map((legacy) => legacyFull(game, house, legacy)));
/** What a House usually still makes: its awards, its legacy and a little more, and what its coins buy. Measured over 18 simulated last days. */
const comingTo = (game: Game, house: House): number => scoreOf(game, house).awards + 1.45 * bestLegacy(game, house) + 0.086 * house.resources.coins;

/** A fair reading of what a rival could still gain on the last day. Four in five land inside it. Everything it uses is open to all. */
export const stillToCome = (game: Game, house: House): { readonly low: number; readonly high: number } => {
  const middle = comingTo(game, house);
  return { low: Math.max(0, Math.round(middle - 6)), high: Math.round(middle + 6) };
};

/** How close a House is to winning, counting what it has yet to spend. */
export const threatOf = (game: Game, house: House): number => firmOf(scoreOf(game, house)) + comingTo(game, house);

/** Whether the player is near enough to winning that the rival next door makes it personal. */
export const isPlayerClose = (game: Game): boolean => {
  const me = game.houses[0];
  return me !== undefined && Math.max(...game.houses.map((house) => threatOf(game, house))) - threatOf(game, me) <= RULES.nemesisWithin;
};

/** Where the last day is heading: the player's likely total beside the rival likeliest to win. A legacy counts only as far as it is likely to pay, and coins not yet spent count for what they usually buy, as they do for the rival. */
export const forecast = (game: Game, ordered: number): { readonly mine: number; readonly rival: House; readonly theirs: number } | undefined => {
  const me = game.houses[0];
  const [rival] = game.houses.slice(1).sort((a, b) => threatOf(game, b) - threatOf(game, a));
  if (!me || !rival || !game.lastDay) return undefined;
  const score = scoreOf(game, me);
  const legacy = legaciesOf(game).find(({ id }) => id === me.legacy);
  return { mine: Math.round(firmOf(score) + score.awards + ordered + (legacy ? legacyHope(game, me, legacy) : Math.max(0, ...legaciesOf(game).map((one) => legacyHope(game, me, one)))) + 0.086 * me.resources.coins), rival, theirs: Math.round(threatOf(game, rival)) };
};
