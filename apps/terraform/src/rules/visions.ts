// The two big choices of a contest: breakthroughs that change how a House's map scores, and the legacy it leaves.
import { projectOf, RULES, traitOf, lengthOf } from "./content.js";
import { byTheSea, coast, owned, ownBeside, pieces, reefsOf, wildWoods } from "./tally.js";
import type { Game, GameEvent, House } from "./types.js";

export type Breakthrough = { readonly id: string; readonly name: string; readonly text: string; readonly count: (game: Game, house: House) => number; readonly each: number };
export const BREAKTHROUGHS: readonly Breakthrough[] = [
  { id: "living-shores", name: "Living shores", text: "Each forest you add beside the ocean scores 1 more.", each: 1, count: (game, house) => pieces(game, house, "forest").filter((hex) => byTheSea(game, hex)).length },
  { id: "coral-gardens", name: "Coral gardens", text: "Each reef you add scores 2 more.", each: 2, count: reefsOf },
  { id: "company-towns", name: "Company towns", text: "Each building you add touching one of your cities scores 2.", each: 2, count: (game, house) => pieces(game, house, "building").filter((hex) => ownBeside(game, house, hex, "city") > 0).length },
  { id: "harbour-cities", name: "Harbour cities", text: "Each city you add beside the ocean scores 3 more. Cities can't touch each other.", each: 3, count: (game, house) => pieces(game, house, "city").filter((hex) => byTheSea(game, hex)).length },
  { id: "old-growth", name: "Ancient trees", text: "Each forest you let grow wild scores 1 more.", each: 1, count: wildWoods },
  { id: "deep-woods", name: "Deep woods", text: "Each more forest touching 3 or more of your forests scores 2 more.", each: 2, count: (game, house) => pieces(game, house, "forest").filter((hex) => ownBeside(game, house, hex, "forest") >= 3).length },
  { id: "great-works", name: "World shapers", text: "Every 2 planet steps you order from now on score 1 more.", each: 1, count: (_, house) => Math.floor((house.rating - RULES.startRating) / 2) },
  { id: "open-archive", name: "Open archive", text: "Every 3 projects you play from now on score 1.", each: 1, count: (_, house) => Math.floor(house.played.length / 3) }
];
export const breakthroughOf = (id: string): Breakthrough | undefined => BREAKTHROUGHS.find((entry) => entry.id === id);
/** Every breakthrough is worth the same on the day it is chosen, and then pays for what is added. So the choice is about the days to come, not about adding up what is there. */
const sinceChosen = (house: House, id: string, paid: number): number => { const before = house.headStart?.[id]; return before === undefined ? paid : Math.max(0, RULES.breakthroughAtOnce + paid - before); };
export const breakthroughPoints = (game: Game, house: House, ids: readonly string[] = house.breakthroughs): number =>
  ids.reduce((sum, id) => { const entry = breakthroughOf(id); return sum + (entry ? sinceChosen(house, id, entry.count(game, house) * entry.each) : 0); }, 0);

export const breakthroughDays = (game: Game): readonly number[] => RULES.breakthroughDays[lengthOf(game)];
/** How many Houses hold a breakthrough. */
export const takersOf = (game: Game, id: string): number => game.houses.filter((house) => house.breakthroughs.includes(id)).length;
/** The three a House may choose from now, or none. Every House is offered the same ones, and each has room for only so many Houses. */
export const breakthroughsFor = (game: Game, house: House): readonly string[] => {
  const turn = house.breakthroughs.length;
  const opens = breakthroughDays(game)[turn];
  return opens === undefined || game.day < opens || game.lastDay ? [] : game.breakthroughs.slice(turn * 3, turn * 3 + 3).filter((id) => takersOf(game, id) < RULES.breakthroughPlaces);
};
export const breakthroughProblem = (game: Game, house: House, id: string): string | undefined => (breakthroughsFor(game, house).includes(id) ? undefined : "Not open to you now");

/** A breakthrough that pays for buildings is no use without one, so a building joins the day's offer if none is there. */
export const takeBreakthrough = (game: Game, house: House, id: string): void => {
  house.headStart = { ...house.headStart, [id]: breakthroughPoints(game, house, [id]) };
  house.breakthroughs.push(id);
  const isBuilding = (project: string): boolean => projectOf(project).kind === "building";
  if (id !== "company-towns" || [...house.hand, ...house.offer].some(isBuilding)) return;
  const at = game.deck.findIndex(isBuilding);
  const [building] = at < 0 ? [] : game.deck.splice(at, 1);
  if (building === undefined) return;
  const [out] = house.offer.splice(0, 1, building);
  if (out !== undefined) game.deck.unshift(out);
};

/** Whether a House that lives by its buildings still has none to choose from, so the next card dealt should be one. */
export const wantsBuilding = (house: House): boolean => (house.breakthroughs.includes("company-towns") || traitOf(house.traitId).perks.buildCoins !== undefined) && ![...house.hand, ...house.offer].some((id) => projectOf(id).kind === "building");

export type Legacy = { readonly id: string; readonly name: string; readonly text: string; readonly count: (game: Game, house: House) => number; readonly each: number; readonly every: number };
export const LEGACIES: readonly Legacy[] = [
  { id: "reserve", name: "The great reserve", text: "2 points for each wild forest", each: 2, every: 1, count: wildWoods },
  { id: "metropolis", name: "The metropolis", text: "3 points for every 2 cities", each: 3, every: 2, count: (game, house) => pieces(game, house, "city").length },
  { id: "archive", name: "The archive", text: "1 point for each project you have played after the first 3", each: 1, every: 1, count: (_, house) => Math.max(0, house.played.length - 3) },
  { id: "blue-world", name: "The blue world", text: "1 point for each reef, and each of your hexes beside the ocean", each: 1, every: 1, count: (game, house) => coast(game, house) + reefsOf(game, house) },
  { id: "homeland", name: "The homeland", text: "1 point for every 2 hexes you own", each: 1, every: 2, count: (game, house) => owned(game, house).length },
  { id: "guild", name: "The guild", text: "2 points for each building, not counting cities", each: 2, every: 1, count: (game, house) => pieces(game, house, "building").length }
];
export const legaciesOf = (game: Game): readonly Legacy[] => LEGACIES.filter(({ id }) => game.legacies.includes(id));
/** What a legacy is worth in full, whoever else picks it. */
export const legacyFull = (game: Game, house: House, legacy: Legacy): number => Math.min(RULES.legacyMost[lengthOf(game)], Math.floor(legacy.count(game, house) / legacy.every) * legacy.each);
/** The most a House could leave behind if the contest ended now. */
export const bestLegacy = (game: Game, house: House): number => Math.max(0, ...legaciesOf(game).map((legacy) => legacyFull(game, house, legacy)));
export const sharedLegacy = (points: number): number => Math.floor(points * RULES.sharedLegacy);
/** Two Houses that leave the same legacy are compared: the greater is remembered in full, any lesser one for two thirds. A pledge is never cut: it only loses its bonus. */
export const legacyPoints = (game: Game, house: House): number => {
  const legacy = LEGACIES.find(({ id }) => id === house.legacy);
  if (!legacy) return 0;
  const mine = legacyFull(game, house, legacy);
  const beaten = game.houses.some((other) => other !== house && other.legacy === house.legacy && legacyFull(game, other, legacy) > mine);
  if (house.pledged) return mine + (beaten || mine === 0 ? 0 : RULES.pledgeBonus);
  // Gentle rivals never spoil what the player leaves behind.
  return beaten && !(game.kind.gentle && house.id === 0) ? sharedLegacy(mine) : mine;
};
/** Gentle contests, and a player's first, have no pledges, only the choice on the last day: one thing less to learn. */
export const pledgeDay = (game: Game): number => game.kind.gentle || game.kind.first ? Infinity : RULES.pledgeFrom[lengthOf(game)];
export const legacyProblem = (game: Game, house: House, id: string): string | undefined => {
  if (!game.legacies.includes(id)) return "Not a legacy of this planet";
  if (house.pledged) return "You have pledged yours, and a pledge can't be changed";
  return game.day < pledgeDay(game) && !game.lastDay ? pledgeDay(game) === Infinity ? "Legacies are chosen on the last day" : `Legacies can be pledged from day ${pledgeDay(game)}` : undefined;
};
/** On the last day the choice is secret and can be changed. Any earlier it is a pledge, which everyone hears of. */
export const takeLegacy = (game: Game, house: House, id: string, events: GameEvent[]): void => {
  house.legacy = id;
  if (game.lastDay) return;
  house.pledged = true;
  events.push({ type: "pledged", house: house.id, legacy: id });
};
