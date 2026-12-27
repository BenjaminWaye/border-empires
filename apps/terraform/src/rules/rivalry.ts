import { inGreatPlace } from "./places.js";
import { shiftIncome } from "./ground.js";
import { projectOf, RULES, SABOTAGE, type Project, lengthOf } from "./content.js";
import { incomeOf } from "./engine.js";
import { afterRaid, canBeRaided, raidLoss } from "./raids.js";
import { houseAt, reachChanged } from "./reach.js";
import type { Cost, Game, GameEvent, Guards, House } from "./types.js";

/** The first day anyone may strike. */
export const schemeDay = (game: Game): number => RULES.schemesFrom[game.kind.ruthless ? "ruthless" : "fair"];
/** The coins a strike takes from this House tomorrow: what the card says, or a share of what it earns if that is more. */
export const strikeLoss = (game: Game, target: House, project: Project): number => Math.max(project.strike?.coins ?? 0, Math.round(incomeOf(game, target).coins * RULES.strikeShare));

/** A House that was just struck gets a few days in peace. */
export const ON_ALERT = `Struck in the last ${RULES.alertDays} days, so it is on its guard`;

/** The House a strike would hit: this morning's leader, or the runner-up when that is you. Rivals never pick the player this way: what they do to the player is plotted in the open. */
export const strikeTarget = (game: Game, id: number): House | undefined => game.houses.filter((house) => house.id !== id && (id === 0 || house.id !== 0) && house.alertUntil <= game.day).sort((a, b) => (game.dawn[b.id]?.total ?? 0) - (game.dawn[a.id]?.total ?? 0))[0];

/** Whether a House that was just struck is still off limits. The leader never is: it only costs more, so whoever is winning can always be fought. A plot already announced goes ahead too. */
const topRival = (game: Game, id: number): number => game.houses.filter((house) => house.id !== id).sort((a, b) => (game.dawn[b.id]?.total ?? 0) - (game.dawn[a.id]?.total ?? 0))[0]?.id ?? -1;
const offLimits = (game: Game, id: number, target: number): boolean => houseAt(game, target).alertUntil > game.day && topRival(game, id) !== target && !game.plots?.some((plot) => plot.house === id && plot.day === game.day && (plot.onto ?? 0) === target);
export const alertPrice = (game: Game, target: number): number => (houseAt(game, target).alertUntil > game.day ? RULES.alertCoins : 0);

/** What a strike at this House costs on top: more if it was just hit, less if it is far ahead of whoever strikes. */
export const isChasing = (game: Game, house: House, target: number): boolean => (game.dawn[target]?.total ?? 0) - (game.dawn[house.id]?.total ?? 0) >= RULES.chase.behind;
export const strikePrice = (game: Game, house: House, target: number): number => alertPrice(game, target) - (isChasing(game, house, target) ? RULES.chase.coins : 0);

/** The House running away with the contest this morning, if any: everyone may turn on it. */
export const runawayHouse = (game: Game): House | undefined => {
  const [first, second] = game.houses.map((house) => ({ house, total: game.dawn[house.id]?.total ?? 0 })).sort((a, b) => b.total - a.total);
  return first && first.total - (second?.total ?? 0) >= RULES.runaway ? first.house : undefined;
};
/** A House just hit is left alone for a while. Only ruthless rivals hit a runaway leader every night. */
const alertFrom = (game: Game, house: House): number => game.day + (game.kind.ruthless && runawayHouse(game) === house ? 1 : RULES.alertDays);

export const onWatch = (game: Game, house: House, what?: Guards): boolean => (house.guarded || house.caughtOn === game.day) && (what === undefined || house.guards === undefined || house.guards === what);
/** Whether a watch stops this strike. The first one it stops uses it up, but only once the night is over. */
const caught = (game: Game, target: House, what: Guards): boolean => {
  if (!onWatch(game, target, what)) return false;
  target.guarded = false;
  target.caughtOn = game.day;
  return true;
};

/** Whether a strike at this House would earn the day's bounty: it led this morning, and nobody has hit it yet today. */
export const hasBounty = (game: Game, house: House, target: number): boolean => {
  const best = Math.max(...game.dawn.map((score) => score.total));
  return target !== house.id && game.bountyOn !== game.day && game.dawn[target]?.total === best && (game.dawn[house.id]?.total ?? 0) < best;
};
const claimBounty = (game: Game, house: House, target: House): { readonly bounty?: number } => {
  if (!hasBounty(game, house, target.id)) return {};
  game.bountyOn = game.day;
  house.projectPoints += RULES.bounty;
  return { bounty: RULES.bounty };
};

/** A scheme lands tomorrow morning, on its target or, if that House is on watch, on whoever sent it. */
export const scheme = (game: Game, house: House, project: Project, chosen: number | undefined, events: GameEvent[]): void => {
  if (project.guard) Object.assign(house, { guarded: true, guards: undefined, watchedOn: game.day });
  const target = chosen === undefined || chosen === house.id ? strikeTarget(game, house.id) : game.houses[chosen];
  if (!project.strike || !target) return;
  if (house.id === 0) target.wronged = game.day;
  const turned = caught(game, target, "lander");
  const hit = turned ? house : target;
  const points = game.lastDay ? RULES.sabotage.points : 0;
  if (points) hit.projectPoints -= points;
  const coins = points ? 0 : strikeLoss(game, hit, project);
  hit.struck.coins += coins;
  hit.alertUntil = alertFrom(game, hit);
  events.push({ type: "struck", house: house.id, target: target.id, project: project.id, ...(points ? { points } : { coins }), ...(turned ? { turned } : claimBounty(game, house, target)) });
};

/** Sabotage needs no project, but every time a House does it the next one costs more. */
export const sabotageCost = (house: House): Cost => ({ coins: RULES.sabotage.coins + RULES.sabotage.rise * house.sabotages });

export const guardCost = (house: Pick<House, "watches">): Cost => ({ coins: RULES.guard.coins + RULES.guard.rise * house.watches });
export const guardProblem = (game: Game, house: House): string | undefined => {
  if (onWatch(game, house)) return "You are already on watch";
  if (game.kind.gentle) return "Gentle rivals never strike";
  return game.day < schemeDay(game) - 1 ? `Nobody strikes before day ${schemeDay(game)}` : undefined;
};
export const postWatch = (game: Game, house: House, what?: Guards): void => { Object.assign(house, { guarded: true, guards: what, watchedOn: game.day }); house.watches += 1; };
/** The last thing at night, once takeovers and last stands are settled. A watch nobody tested goes home after a while, so it is a choice each time and not a wall for the rest of the contest. */
export const restWatches = (game: Game): void => { for (const house of game.houses) if (house.watchedOn !== undefined && game.day - house.watchedOn >= RULES.watchNights - 1) house.guarded = false; };

export const raidCost = (house: House): Cost => ({ coins: RULES.raid.coins + RULES.sabotage.rise * house.sabotages });

export const raidProblem = (game: Game, house: House, hex: number): string | undefined => {
  const at = game.hexes[hex];
  if (!at || at.owner < 0 || at.owner === house.id || !canBeRaided(at)) return "Only a rival's forests, arcologies and second storeys can be raided";
  if (inGreatPlace(game, hex)) return "This is part of a great place, so it can't be raided";
  if (game.day < schemeDay(game)) return `No schemes before day ${schemeDay(game)}`;
  return offLimits(game, house.id, at.owner) ? ON_ALERT : undefined;
};

/** Burns a wild forest back to young trees and a young one to the ground, darkens an arcology's towers, or brings down a second storey. A House on watch loses nothing. */
export const raid = (game: Game, house: House, hex: number, events: GameEvent[]): void => {
  const at = game.hexes[hex];
  const kind = at?.piece?.kind;
  if (!at?.piece || kind === undefined || kind === "afc") return;
  const target = houseAt(game, at.owner);
  if (house.id === 0) target.wronged = game.day;
  const turned = caught(game, target, "land");
  const points = turned ? 0 : raidLoss(game, hex);
  const burnt = !turned && !at.piece.grown;
  if (!turned) {
    at.piece = afterRaid(at.piece);
    if (at.piece?.kind === "building") shiftIncome(at.piece, target, -1);
    if (burnt) at.claimedOn = game.day;
  }
  target.alertUntil = alertFrom(game, target);
  house.sabotages += 1;
  events.push({ type: "raided", house: house.id, target: target.id, hex, kind, points, ...(burnt ? { burnt } : {}), turned, ...(turned ? {} : claimBounty(game, house, target)) });
};

export const sabotageProblem = (game: Game, house: House, target: number): string | undefined => {
  if (game.day < schemeDay(game)) return `No schemes before day ${schemeDay(game)}`;
  const other = game.houses[target];
  if (!other || other.id === house.id) return "Choose a rival";
  return offLimits(game, house.id, target) ? ON_ALERT : undefined;
};

export const sabotage = (game: Game, house: House, target: number, events: GameEvent[]): void => {
  house.sabotages += 1;
  scheme(game, house, SABOTAGE, target, events);
};

export const clearProblem = (game: Game, house: House, hex: number): string | undefined => {
  const at = game.hexes[hex];
  return at?.owner === house.id && at.piece?.kind === "building" ? undefined : "Only your own buildings can be cleared";
};

/** Takes down one of your buildings, and what it paid each day, so the hex can hold something else. */
export const clearSite = (game: Game, house: House, hex: number): void => {
  const at = game.hexes[hex];
  if (!at?.piece?.project) return;
  shiftIncome(at.piece, house, -1);
  at.piece = undefined;
  at.claimedOn = game.day;
};

/** A new bid replaces the House's old one. */
export const bidAtFair = (game: Game, house: House, bid: number): void => {
  house.resources.coins += (game.fair.bids[house.id] ?? 0) - Math.floor(bid);
  game.fair.bids[house.id] = Math.floor(bid);
};

/** The great work up for bids tonight, if there is one. */
export const greatTonight = (game: Game): string | undefined => {
  const from = RULES.greatFrom[lengthOf(game)];
  return game.lastDay || game.kind.gentle || game.kind.first || game.day < from ? undefined : game.greats[game.day - from];
};

export const bidProblem = (game: Game, house: House, bid: number): string | undefined =>
  !game.lastDay && !greatTonight(game) ? "Nothing is up for bids tonight" : bid < 1 || bid > house.resources.coins + (game.fair.bids[house.id] ?? 0) ? "Not enough coins" : undefined;

const byBid = (game: Game): { house: House; bid: number }[] => Object.entries(game.fair.bids).map(([id, bid]) => ({ house: houseAt(game, Number(id)), bid })).sort((a, b) => b.bid - a.bid || a.house.rating - b.house.rating || a.house.id - b.house.id);

/** Tonight's great work goes to the biggest bid, and everyone else gets their coins back whole. */
export const settleGreat = (game: Game, events: GameEvent[]): void => {
  const great = greatTonight(game);
  if (!great) return;
  const [best, ...rest] = byBid(game);
  const mine = rest.find(({ house }) => house.id === 0)?.bid ?? 0;
  for (const { house, bid } of rest) house.resources.coins += bid;
  game.fair.bids = {};
  if (!best) return;
  const project = projectOf(great);
  const second = rest[0]?.house;
  if (second) second.projectPoints += RULES.greatSecond;
  best.house.modules.push(great);
  best.house.projectPoints += project.points ?? 0;
  best.house.played.push({ id: great, points: project.points ?? 0 });
  for (const resource of ["coins", "plants", "heat"] as const) best.house.production[resource] += project.production?.[resource] ?? 0;
  reachChanged(game);
  events.push({ type: "great", project: great, house: best.house.id, bid: best.bid, mine, ...(second?.id === 0 ? { second: true } : {}) });
};

/** On the last night the biggest bid takes the World fair's points. Ties go to the lower planet score. */
export const settleFair = (game: Game, events: GameEvent[]): void => {
  if (!game.lastDay) return;
  const [best, second] = byBid(game);
  if (!best) return;
  game.fair.winner = best.house.id;
  best.house.projectPoints += RULES.fairPoints;
  if (second) second.house.projectPoints += RULES.fairSecond;
  events.push({ type: "fair", house: best.house.id, bid: best.bid });
};
