import { isGreat, isWonder, PROJECTS, projectOf, RULES, type Project, lengthOf } from "./content.js";
import { onWatch, strikePrice, ON_ALERT, bidAtFair, bidProblem, settleGreat, clearProblem, clearSite, raid, raidCost, raidProblem, sabotage, sabotageCost, sabotageProblem, guardCost, guardProblem, postWatch, restWatches, scheme, schemeDay, settleFair, strikeTarget } from "./rivalry.js";
import { buyoutCost, buyoutPays, colonyCost, handOver, shiftIncome, coastBonus, nightsLeft, groundProblem, growProblem, percent, reefProblem, wallProblem } from "./ground.js";
import { distance, neighbours, yOf } from "./hex.js";
import { contenders, houseAt, isLate, perk, reachChanged, reachOf, share } from "./reach.js";
import { awardMilestones, settleCharges } from "./prizes.js";
import { hatchPlot, makeTruce, truceProblem } from "./plots.js";
import { playable } from "./wonders.js";
import { settleStand, standProblem } from "./stands.js";
import { growCoins, workOn, tooLate } from "./works.js";
import { random, shuffle } from "./rng.js";
import { scoreOf, pointsNow, chargesFor } from "./score.js";
import type { Action, Cost, Game, GameEvent, House, Meter, Placement, Resource, SealedOrder } from "./types.js";
import { breakthroughProblem, legacyProblem, takeBreakthrough, takeLegacy, wantsBuilding } from "./visions.js";
import { canLand, siteScore } from "./worldgen.js";

export { contenders, perk, reachOf, rivalsReaching, share } from "./reach.js";

export { sabotageCost, strikeTarget } from "./rivalry.js";
export { coastBonus, fairBid, nightsLeft, oceansBeside, poursUntilFlood, roomAt } from "./ground.js";

export type Verdict = { readonly ok: true; readonly cost: Cost; readonly sealed: boolean } | { readonly ok: false; readonly reason: string };
const no = (reason: string): Verdict => ({ ok: false, reason });
const RESOURCES: readonly Resource[] = ["coins", "plants", "heat"];

const METER_NAMES: Record<Meter, string> = { temperature: "warmth", oxygen: "oxygen", oceans: "oceans" };

/** On the last day, only points, coins and plants still count for anything. */
const uselessNow = (game: Game, house: House, project: Project): boolean => !pointsNow(game, house, project) && (project.strike !== undefined || !(project.gain?.coins || project.gain?.plants));

const projectProblem = (game: Game, house: House, project: Project, action: Extract<Action, { type: "play" }>): string | undefined => {
  if (!playable(game, house).includes(project.id)) return isWonder(project.id) ? "You can raise only one wonder" : "Not on offer today";
  for (const meter of ["temperature", "oxygen", "oceans"] as const) {
    const needs = project.needs?.[meter];
    if (needs !== undefined && share(game, meter) < needs) return `Needs ${METER_NAMES[meter]} at ${percent(needs)}`;
    const before = project.before?.[meter];
    if (before !== undefined && share(game, meter) > before) return `Too late: ${METER_NAMES[meter]} is past ${percent(before)}`;
  }
  if (project.strike && (action.target === undefined ? strikeTarget(game, house.id) === undefined : houseAt(game, action.target).alertUntil > game.day)) return ON_ALERT;
  if (game.lastDay && !isWonder(project.id) && uselessNow(game, house, project)) return "Too late to help";
  if (project.kind === "module" && house.modules.filter((id) => !isGreat(id)).length >= RULES.moduleSockets) return "All six lander upgrades are fitted";
  if (project.kind === "building") return groundProblem(game, house, action.hex ?? -1, "building");
  if (project.pours) {
    const basin = game.basins[action.basin ?? -1];
    if (!basin) return "Choose a basin";
    if (basinRoom(game, action.basin ?? -1) <= 0) return "This basin takes no more water tonight";
  }
  return undefined;
};

/** Pours a basin can still take, counting those already ordered today. */
export const stepsPerNight = (game: Game): Record<Meter, number> => RULES.stepsPerNight[lengthOf(game)];

export const basinRoom = (game: Game, basin: number): number => {
  const at = game.basins[basin];
  if (!at || game.meters.oceans + game.pending.pours.length >= game.goals.oceans) return 0;
  if (game.pending.pours.length >= stepsPerNight(game).oceans) return 0;
  const queued = game.pending.pours.filter((pour) => pour.basin === basin).length;
  return Math.min(RULES.poursPerNight, (at.hexes.length - at.filled) / RULES.hexesPerPour) - queued;
};

export const costOf = (house: House, action: Action): Cost => {
  switch (action.type) {
    case "shift": return { [action.pay]: RULES.sellSpare.amount };
    case "guard": return guardCost(house);
    case "truce": return { coins: action.onto === undefined ? RULES.truceCoins : RULES.hireCoins };
    case "redraw": return { coins: RULES.redrawCoins };
    case "fair": case "adopt": case "legacy": return {};
    case "sabotage": return sabotageCost(house);
    case "raid": return raidCost(house);
    case "stand": return { coins: RULES.stand.coins };
    case "send": return { plants: RULES.sendPlants };
    case "clear": return { ...RULES.clear };
    case "keep": return { coins: house.hand.length < RULES.freeHand ? 0 : RULES.keepCoins };
    case "claim": return { coins: RULES.claimCoins + perk(house, "claimCoins") };
    case "buyout": return { ...RULES.buyout };
    case "wall": return { ...RULES.wall };
    case "reef": return action.pay === "plants" ? { plants: RULES.reef.plants + perk(house, "reefPlants") } : { coins: RULES.reef.coins + perk(house, "reefCoins") };
    case "grow": return { coins: RULES.growForest.coins };
    case "city": return { coins: RULES.cityCoins + perk(house, "cityCoins") };
    case "forest": return action.pay === "plants" ? { plants: RULES.forestPlants + perk(house, "forestPlants") } : { coins: RULES.forestCoins + perk(house, "forestCoins") };
    case "warm": return action.pay === "heat" ? { heat: RULES.warmHeat + perk(house, "warmHeat") } : { coins: RULES.warmCoins + perk(house, "warmCoins") };
    case "pour": return { coins: RULES.pourCoins + perk(house, "pourCoins") };
    case "play": {
      const project = projectOf(action.project);
      return { coins: Math.max(project.kind === "building" || project.kind === "module" ? Math.min(project.coins, RULES.leastCoins) : 0, project.coins + perk(house, "projectCoins") + (project.kind === "building" || project.kind === "module" ? perk(house, "buildCoins") : 0)), ...(project.plants ? { plants: project.plants } : {}) };
    }
  }
};

const problemWith = (game: Game, house: House, action: Action): string | undefined => {
  switch (action.type) {
    case "keep": return house.offer.includes(action.project) ? undefined : "Not on offer today";
    case "claim": case "city": case "forest": case "buyout": return groundProblem(game, house, action.hex, action.type);
    case "reef": return reefProblem(game, house, action.hex);
    case "grow": return growProblem(game, house, action.hex);
    case "wall": return wallProblem(game, house, action.hex);
    case "shift": return undefined;
    case "guard": return guardProblem(game, house);
    case "truce": return truceProblem(game, house, action.target, action.onto);
    case "redraw": return house.today.redraws > 0 ? "Once a day" : house.offer.length === 0 ? "Nothing left to swap" : undefined;
    case "fair": return bidProblem(game, house, action.bid);
    case "adopt": return breakthroughProblem(game, house, action.breakthrough);
    case "legacy": return legacyProblem(game, house, action.legacy);
    case "sabotage": return sabotageProblem(game, house, action.target);
    case "raid": return raidProblem(game, house, action.hex);
    case "stand": return standProblem(game, house);
    case "send": return isLate(game) ? undefined : "Later in the contest";
    case "clear": return clearProblem(game, house, action.hex);
    case "warm": return game.meters.temperature >= game.goals.temperature && action.pay === "coins" ? "The planet is warm enough, so coins buy no more warmth. Your heat still scores" : undefined;
    case "pour": return !game.basins[action.basin] ? "Choose a basin" : basinRoom(game, action.basin) <= 0 ? "This basin takes no more water tonight" : undefined;
    case "play": return projectProblem(game, house, projectOf(action.project), action);
  }
};

/** What an order costs here: a city costs more to upgrade than a forest, and every reef makes the next one dearer. */
export const costIn = (game: Game, house: House, action: Action): Cost => {
  const cost = costOf(house, action);
  const kind = action.type === "grow" ? game.hexes[action.hex]?.piece?.kind : undefined;
  if (action.type === "grow" && (kind === "forest" || kind === "city" || kind === "building")) return { coins: growCoins(game, house, kind) };
  if (action.type === "buyout") return buyoutCost(game, action.hex);
  if (action.type === "sabotage") return { coins: (cost.coins ?? 0) + strikePrice(game, house, action.target) };
  if (action.type === "raid") return { coins: (cost.coins ?? 0) + strikePrice(game, house, game.hexes[action.hex]?.owner ?? -1) };
  if (action.type === "city") return { coins: (cost.coins ?? 0) + colonyCost(game, house, action.hex) };
  if (action.type !== "reef" && action.type !== "forest") return cost;
  const grown = action.type === "reef" ? game.hexes.filter((hex) => hex.reef === house.id).length : 0;
  const plants = (costOf(house, { ...action, pay: "plants" }).plants ?? 0) + grown * RULES.reef.rise.plants;
  if (action.pay === "plants") return { ...cost, plants };
  // Coins only have to cover the plants a House is short of.
  const held = house.resources.plants;
  const full = (cost.coins ?? 0) + grown * RULES.reef.rise.coins;
  return held > 0 && held < plants ? { ...cost, plants: held, coins: Math.ceil((full * (plants - held)) / plants) } : { ...cost, coins: full };
};

export const check = (game: Game, id: number, action: Action): Verdict => {
  if (game.phase !== "day") return no("The day hasn't started");
  const house = houseAt(game, id);
  const problem = problemWith(game, house, action);
  if (problem) return no(problem);
  const cost = costIn(game, house, action);
  const bid = "bid" in action && action.type !== "fair" ? Math.max(0, Math.floor(action.bid ?? 0)) : 0;
  const total = { ...cost, coins: (cost.coins ?? 0) + bid };
  for (const resource of RESOURCES) if ((total[resource] ?? 0) > house.resources[resource]) return no(`Needs ${total[resource]} ${resource}`);
  const hex = "hex" in action ? action.hex : undefined;
  return { ok: true, cost, sealed: action.type === "buyout" || (action.type !== "reef" && hex !== undefined && contenders(game, id, hex).length > 0) };
};

/** Whether a House can still afford anything on the ground or for the planet today. */
export const optionsLeft = (game: Game, id: number): boolean => {
  const house = houseAt(game, id);
  const planet: Action[] = [{ type: "warm", pay: "heat" }, { type: "warm", pay: "coins" }, ...game.basins.map((_, basin): Action => ({ type: "pour", basin })), ...playable(game, house).map((project): Action => ({ type: "play", project }))];
  if (planet.some((action) => check(game, id, action).ok)) return true;
  const ground = [...reachOf(game, id), ...game.hexes.map((_, i) => i).filter((i) => game.hexes[i]?.owner === id)];
  if (ground.some((hex) => (["grow", "wall", "buyout"] as const).some((type) => check(game, id, { type, hex }).ok))) return true;
  return ground.some((hex) => (["claim", "city"] as const).some((type) => check(game, id, { type, hex }).ok) || (["plants", "coins"] as const).some((pay) => check(game, id, { type: "forest", hex, pay }).ok || check(game, id, { type: "reef", hex, pay }).ok));
};

const pay = (house: House, cost: Cost, sign: 1 | -1): void => {
  for (const resource of RESOURCES) house.resources[resource] -= sign * (cost[resource] ?? 0);
};

/** Whether a project could still do something for this House, now or later. */
const stillUseful = (game: Game, house: House, project: Project): boolean => {
  const full = (meter: Meter): boolean => game.meters[meter] >= game.goals[meter];
  if (Object.entries(project.before ?? {}).some(([meter, limit]) => share(game, meter as Meter) > limit)) return false;
  if (project.strike && game.day < schemeDay(game)) return false;
  if (project.pours && full("oceans")) return false;
  // The big scoring projects come once to each House, so the last days don't repeat themselves.
  if ((project.per || (project.points ?? 0) >= 3) && house.played.some(({ id }) => id === project.id)) return false;
  if (((project.warm && full("temperature")) || (project.green && full("oxygen"))) && !project.points && !(project.production && !game.lastDay)) return false;
  // On the last day only what still turns into points is worth offering.
  if (tooLate(game, project) || (game.lastDay && uselessNow(game, house, project))) return false;
  // Gentle rivals never strike, so a watch would guard the player against nothing.
  if (project.guard && (house.guarded || game.lastDay || (game.kind.gentle && house.id === 0))) return false;
  if (project.kind !== "module") return true;
  if (house.modules.filter((id) => !isGreat(id)).length >= RULES.moduleSockets || house.modules.includes(project.id) || game.lastDay) return false;
  return !(project.perks?.pourCoins && full("oceans")) && !(project.perks?.warmHeat && full("temperature"));
};

const drawProject = (game: Game, house: House): string | undefined => {
  const wanted = (id: string): boolean => !house.hand.includes(id) && !house.offer.includes(id) && stillUseful(game, house, projectOf(id));
  // The deck is never allowed to run dry: when nothing in it fits, every project is shuffled back in.
  if (!game.deck.some(wanted)) game.deck.push(...shuffle(game, PROJECTS.map((project) => project.id)));
  const building = wantsBuilding(house) ? game.deck.findIndex((id) => projectOf(id).kind === "building" && wanted(id)) : -1;
  const at = building >= 0 ? building : game.deck.findIndex(wanted);
  return at < 0 ? undefined : game.deck.splice(at, 1)[0];
};

const placementOf = (action: Action): Placement | undefined => (action.type === "claim" || action.type === "city" || action.type === "forest" || action.type === "buyout" ? action.type : action.type === "play" && action.hex !== undefined ? "building" : undefined);

const place = (game: Game, order: Omit<SealedOrder, "bid">, events: GameEvent[]): void => {
  const house = houseAt(game, order.house);
  const at = game.hexes[order.hex];
  if (!at) return;
  if (order.placement === "buyout") {
    houseAt(game, at.owner).resources.coins += buyoutPays(game, order.hex);
    handOver(at.piece, houseAt(game, at.owner), house);
    events.push({ type: "bought", house: house.id, from: at.owner, hex: order.hex, ...(at.piece ? { piece: at.piece } : {}) });
  }
  if (at.owner !== house.id) house.today.claims += 1;
  if (order.placement === "forest") house.today.forests += 1;
  if (order.placement === "city") house.today.cities += 1;
  if (at.owner < 0 && at.bonus) {
    if (at.bonus.kind === "project") { const drawn = drawProject(game, house); if (drawn) house.hand.push(drawn); }
    else house.resources[at.bonus.kind] += at.bonus.amount;
    at.bonus = undefined;
  }
  at.owner = house.id;
  at.claimedOn = game.day;
  at.paid += order.cost.coins ?? 0;
  if (order.placement !== "claim" && order.placement !== "buyout") {
    at.piece = order.placement === "building" && order.project ? { kind: "building", project: order.project, ...(isWonder(order.project) ? { grown: true } : {}) } : { kind: order.placement === "building" ? "city" : order.placement };
    house.resources.coins += coastBonus(game, house, order.hex);
  }
  if (order.placement === "city") reachChanged(game);
  if (order.placement === "city") house.resources.plants += perk(house, "cityPlants");
  if (order.placement === "forest") { game.pending.green.push(house.id); house.resources.coins += perk(house, "forestPays"); }
  events.push({ type: "placed", house: house.id, hex: order.hex, placement: order.placement, ...(order.project ? { project: order.project } : {}) });
};

const applyProject = (game: Game, house: House, project: Project, action: { readonly basin?: number; readonly target?: number }, events: GameEvent[]): void => {
  const { basin } = action;
  for (const resource of RESOURCES) {
    house.resources[resource] += project.gain?.[resource] ?? 0;
    house.production[resource] += project.production?.[resource] ?? 0;
  }
  const points = pointsNow(game, house, project);
  house.projectPoints += points;
  if (project.kind === "life") house.resources.coins += perk(house, "lifePays");
  house.resources.plants += perk(house, "pourPlants") * (project.pours ?? 0);
  house.today.projects += 1;
  house.today.steps += (project.warm ?? 0) + (project.pours ?? 0);
  house.played.push({ id: project.id, points });
  scheme(game, house, project, action.target, events);
  for (let i = 0; i < (project.warm ?? 0); i += 1) game.pending.warm.push(house.id);
  for (let i = 0; i < (project.green ?? 0); i += 1) game.pending.green.push(house.id);
  for (let i = 0; i < (project.pours ?? 0); i += 1) if (basin !== undefined && basinRoom(game, basin) > 0) game.pending.pours.push({ house: house.id, basin });
  if (project.kind === "module") { house.modules.push(project.id); reachChanged(game); }
  events.push({ type: "played", house: house.id, project: project.id });
};

/** Puts a House's offered projects at the bottom of the deck and deals new ones. */
const dealOffer = (game: Game, house: House, size: number): void => {
  const old = shuffle(game, house.offer);
  house.offer = [];
  for (let i = 0; i < size; i += 1) { const drawn = drawProject(game, house); if (drawn) house.offer.push(drawn); }
  game.deck.push(...old);
};

/** Carries out one order. Ground only you can reach is built at once; shared ground is sealed until the day ends. */
export const act = (game: Game, id: number, action: Action): GameEvent[] => {
  const verdict = check(game, id, action);
  if (!verdict.ok) throw new Error(verdict.reason);
  const house = houseAt(game, id);
  const events: GameEvent[] = [];
  pay(house, verdict.cost, 1);
  if (action.type === "play" && !isWonder(action.project)) { const from = house.hand.includes(action.project) ? house.hand : house.offer; from.splice(from.indexOf(action.project), 1); }
  const placement = placementOf(action);
  if (placement && "hex" in action && action.hex !== undefined) {
    const order = { house: id, hex: action.hex, placement, cost: verdict.cost, ...(action.type === "play" ? { project: action.project } : {}) };
    if (verdict.sealed) {
      const bid = Math.max(0, Math.floor("bid" in action ? action.bid ?? 0 : 0));
      house.resources.coins -= bid;
      game.pending.sealed.push({ ...order, bid });
      return events;
    }
    place(game, order, events);
  }
  if (action.type === "redraw") { const swapped = house.offer.length; dealOffer(game, house, swapped); house.today.redraws += 1; }
  if (action.type === "fair") bidAtFair(game, house, action.bid);
  if (action.type === "sabotage") sabotage(game, house, action.target, events);
  if (action.type === "raid") raid(game, house, action.hex, events);
  if (action.type === "clear") clearSite(game, house, action.hex);
  if (action.type === "keep") { house.offer.splice(house.offer.indexOf(action.project), 1); house.hand.push(action.project); }
  if (action.type === "shift") house.resources.coins += RULES.sellSpare.coins;
  if (action.type === "guard") postWatch(game, house, action.what);
  if (action.type === "truce") makeTruce(game, action.target, action.onto);
  if (action.type === "adopt") takeBreakthrough(game, house, action.breakthrough);
  if (action.type === "legacy") takeLegacy(game, house, action.legacy, events);
  if (action.type === "warm" || action.type === "pour") house.today.steps += 1;
  if (action.type === "stand") game.stand = id;
  if (action.type === "send") house.projectPoints += 1;
  workOn(game, house, action, verdict.cost, events);
  if (action.type === "warm") game.pending.warm.push(id);
  if (action.type === "pour") { game.pending.pours.push({ house: id, basin: action.basin }); house.resources.plants += perk(house, "pourPlants"); }
  if (action.type === "play") applyProject(game, house, projectOf(action.project), action, events);
  return events;
};

/** Takes back a sealed order before the day ends, with everything it cost. */
export const withdraw = (game: Game, id: number, hex: number): void => {
  const at = game.pending.sealed.findIndex((order) => order.house === id && order.hex === hex);
  const order = game.pending.sealed[at];
  if (!order) return;
  game.pending.sealed.splice(at, 1);
  const house = houseAt(game, id);
  pay(house, order.cost, -1);
  house.resources.coins += order.bid;
  if (order.project && !isWonder(order.project)) house.hand.push(order.project);
};

const settleSealed = (game: Game, events: GameEvent[]): void => {
  const byHex = new Map<number, SealedOrder[]>();
  for (const order of game.pending.sealed) byHex.set(order.hex, [...(byHex.get(order.hex) ?? []), order]);
  // Ties go to the House with the lower planet score, then to chance.
  const ranked = shuffle(game, [...byHex.values()]).map((orders) => shuffle(game, orders).sort((a, b) => b.bid - a.bid || houseAt(game, a.house).rating - houseAt(game, b.house).rating));
  game.wonBids.unshift(...ranked.filter((orders) => orders.length > 1).map((orders) => orders[0]?.bid ?? 0));
  game.wonBids.splice(6);
  for (const orders of ranked) {
    let winner: SealedOrder | undefined;
    for (const order of orders) {
      const house = houseAt(game, order.house);
      const at = game.hexes[order.hex];
      const nextToCity = order.placement === "city" && neighbours(game.grid, order.hex).some((n) => game.hexes[n]?.piece?.kind === "city");
      const free = order.placement === "buyout" ? at !== undefined && at.owner >= 0 && at.owner !== order.house && buyoutCost(game, order.hex).coins === order.cost.coins && !at.piece?.grown && !(at.piece && onWatch(game, houseAt(game, at.owner), "land")) : at !== undefined && at.owner < 0;
      if (!winner && free && !nextToCity) {
        winner = order;
        place(game, order, events);
        if (order.project) applyProject(game, house, projectOf(order.project), {}, events);
        continue;
      }
      // Beaten: coins come back in full, and the project returns to hand.
      pay(house, order.cost, -1);
      house.resources.coins += order.bid;
      if (order.project && !isWonder(order.project)) house.hand.push(order.project);
      events.push({ type: "outbid", house: order.house, winner: winner?.house ?? -1, hex: order.hex, placement: order.placement, bid: winner?.bid ?? 0, own: order.bid });
    }
  }
};

const flood = (game: Game, basinIndex: number, by: number, events: GameEvent[]): void => {
  const basin = game.basins[basinIndex];
  if (!basin) return;
  for (const hex of basin.hexes.slice(basin.filled, basin.filled + RULES.hexesPerPour)) {
    const at = game.hexes[hex];
    if (!at || at.walled) continue;
    const refund = at.owner >= 0 ? Math.floor(at.paid / 2) : 0;
    if (at.owner >= 0) houseAt(game, at.owner).resources.coins += refund;
    if (at.owner >= 0) shiftIncome(at.piece, houseAt(game, at.owner), -1);
    events.push({ type: "flooded", hex, basin: basinIndex, owner: at.owner, by, lost: at.piece, refund });
    // Sunken trees become a reef that keeps scoring for the House that planted them.
    if (at.piece?.kind === "forest") { at.reef = at.owner; houseAt(game, at.owner).resources.plants += RULES.reefPlants; }
    const drownedCity = at.piece?.kind === "city";
    Object.assign(at, { terrain: "ocean", owner: -1, piece: undefined, bonus: undefined, paid: 0 });
    if (drownedCity) reachChanged(game);
  }
  basin.filled = Math.min(basin.hexes.length, basin.filled + RULES.hexesPerPour);
};

/** Where the sea rises by itself: the basin where it drowns least, the nearest to the player if several would do, so every landing gets a shore. Never what a gentle contest's player built. */
const quietBasin = (game: Game): number | undefined => {
  const drowns = (index: number): number => {
    const basin = game.basins[index];
    const next = (basin?.hexes ?? []).slice(basin?.filled ?? 0, (basin?.filled ?? 0) + RULES.hexesPerPour).map((hex) => game.hexes[hex]);
    if (game.kind.gentle && next.some((at) => at?.owner === 0 && at.piece)) return Infinity;
    return next.filter((at) => at?.piece && !at.walled).length;
  };
  const home = game.houses[0]?.afc ?? -1;
  const away = (index: number): number => home < 0 ? 0 : Math.min(...(game.basins[index]?.hexes ?? []).map((hex) => distance(game.grid, home, hex)));
  return game.basins.map((_, i) => i).filter((i) => basinRoom(game, i) > 0 && drowns(i) < Infinity).sort((a, b) => drowns(a) - drowns(b) || away(a) - away(b))[0];
};

/** The share of the warmth goal at which this ice becomes land. */
export const meltShare = (game: Game, hex: number): number => ((hex + yOf(game.grid, hex)) % 2 === 0 ? RULES.meltAt[0] : RULES.meltAt[1]);

const changePlanet = (game: Game, events: GameEvent[]): void => {
  const { warm, green, pours } = game.pending;
  for (const { house, basin } of pours) {
    if ((game.basins[basin]?.filled ?? 0) >= (game.basins[basin]?.hexes.length ?? 0)) continue;
    game.meters.oceans += 1;
    houseAt(game, house).rating += 1;
    events.push({ type: "poured", house, basin });
    flood(game, basin, house, events);
  }
  // Warmth past the goal keeps the air mild: it still scores, so spare heat is never dead weight.
  const wasThin = game.meters.oxygen < game.goals.oxygen;
  for (const house of warm) { houseAt(game, house).rating += 1; events.push({ type: "warmed", house }); }
  if (wasThin) for (const house of green) { houseAt(game, house).rating += 1; events.push({ type: "greened", house }); }
  // A living planet keeps going: where nobody ordered a step last night, it takes one of its own.
  const drifts = game.day >= RULES.driftFrom;
  const warmer = drifts && warm.length === 0 ? 1 : warm.length;
  if (drifts && pours.length === 0 && game.meters.oceans < game.goals.oceans) {
    const basin = quietBasin(game);
    if (basin !== undefined) { game.meters.oceans += 1; flood(game, basin, -1, events); }
  }
  const before = share(game, "temperature");
  game.meters.temperature = Math.min(game.goals.temperature, game.meters.temperature + Math.min(warmer, stepsPerNight(game).temperature));
  game.meters.oxygen = Math.min(game.goals.oxygen, game.meters.oxygen + Math.min(green.length, stepsPerNight(game).oxygen));
  const after = share(game, "temperature");
  RULES.meltAt.forEach((threshold) => {
    if (before >= threshold || after < threshold) return;
    const melted = game.hexes.map((_, i) => i).filter((i) => game.hexes[i]?.terrain === "ice" && meltShare(game, i) <= threshold);
    for (const i of melted) { const at = game.hexes[i]; if (at) at.terrain = "land"; }
    events.push({ type: "melted", hexes: melted });
  });
};

/** Coins a day from trade, the same for every House, growing as the planet comes alive. */
export const tradeOf = (game: Game): number => RULES.trade.from + Math.floor(((RULES.trade.most - RULES.trade.from) * (share(game, "temperature") + share(game, "oxygen") + share(game, "oceans"))) / 3);

export const incomeOf = (game: Game, house: House): Record<Resource, number> => {
  const mine = game.hexes.filter((hex) => hex.owner === house.id);
  const towns = mine.filter((hex) => hex.piece?.kind === "city");
  const seeders = mine.filter((hex) => hex.piece?.kind === "forest").length + game.hexes.filter((hex) => hex.reef === house.id).length;
  return {
    coins: house.rating + house.production.coins + tradeOf(game) + towns.length * RULES.cityPays + towns.filter((hex) => hex.piece?.grown).length * RULES.arcologyPays + Math.floor(mine.filter((hex) => !hex.piece).length / RULES.hexesPerRent),
    plants: house.production.plants + Math.floor(seeders / (RULES.seedersPerPlant + perk(house, "seeders"))),
    heat: house.production.heat
  };
};

const startDay = (game: Game): void => {
  game.day += 1;
  game.phase = "day";
  game.yesterday = game.dawn;
  game.dawn = game.houses.map((house) => scoreOf(game, house));
  hatchPlot(game);
  reachChanged(game);
  const lead = Math.max(...game.dawn.map((score) => score.total));
  for (const house of game.houses) {
    const pace = game.kind.gentle && house.id > 0 && lead === game.dawn[0]?.total ? RULES.gentleRelief : RULES.relief;
    // Relief keeps every contest open: the further behind a House is, the more it is sent.
    const behind = lead - (game.dawn[house.id] ?? scoreOf(game, house)).total;
    house.relief = game.day < RULES.relief.from || behind < RULES.relief.gap ? 0 : Math.min(pace.most, Math.floor(behind * pace.share));
    house.today = { forests: 0, claims: 0, cities: 0, steps: 0, projects: 0, grown: 0, redraws: 0, reefs: 0 };
    const charges = chargesFor(game, house, [...reachOf(game, house.id)].filter((hex) => game.hexes[hex]?.owner === -1 && game.hexes[hex]?.terrain === "land").length);
    // Never the same goal two days running, unless it is the only one that can be met.
    const fresh = charges.filter(({ id }) => id !== house.charge);
    const goals = fresh.length ? fresh : charges;
    house.charge = goals[Math.floor(random(game) * goals.length)]?.id ?? "projects";
    if (game.day > 1) { const income = incomeOf(game, house); for (const resource of RESOURCES) house.resources[resource] += income[resource]; }
    house.resources.coins = Math.max(0, house.resources.coins + house.relief - house.struck.coins);
    house.struck = { coins: 0 };
    dealOffer(game, house, RULES.offerSize + perk(house, "offer"));
  }
};

/** Ground nobody builds on goes back to everyone, so the planet never fills up with flags. */
const lapseClaims = (game: Game, events: GameEvent[]): void => {
  if (game.lastDay) return;
  game.hexes.forEach((at, hex) => {
    if (at.owner < 0 || nightsLeft(game, hex) !== 1) return;
    events.push({ type: "lapsed", house: at.owner, hex });
    Object.assign(at, { owner: -1, paid: 0, claimedOn: undefined });
  });
};

export const earliestEnd = (game: Game): number => RULES.earliestEnd[lengthOf(game)];

export const habitable = (game: Game): boolean => (["temperature", "oxygen", "oceans"] as const).every((meter) => game.meters[meter] >= game.goals[meter]);

/** Ends the day for everyone: sealed bids, then the planet, then milestones and the next morning. */
export const endDay = (game: Game): GameEvent[] => {
  const events: GameEvent[] = [];
  // Only unspent coins are cut to what can be kept: refunds come back whole.
  if (!game.lastDay) for (const house of game.houses) house.resources.coins = Math.min(RULES.carry, house.resources.coins);
  settleSealed(game, events);
  lapseClaims(game, events);
  game.metersBefore = { ...game.meters };
  changePlanet(game, events);
  awardMilestones(game, events);
  settleCharges(game, events);
  settleGreat(game, events);
  settleStand(game, events);
  settleFair(game, events);
  restWatches(game);
  game.pending = { warm: [], green: [], pours: [], sealed: [] };
  // The night the planet comes alive is followed by one last day, so nobody is caught out by the end.
  if (game.lastDay) {
    game.phase = "over";
    events.push({ type: "ended", reason: habitable(game) ? "habitable" : "time" });
  } else {
    game.lastDay = (habitable(game) && game.day + 1 >= earliestEnd(game)) || game.day + 1 >= RULES.lastDay[lengthOf(game)];
    startDay(game);
  }
  return events;
};

export const land = (game: Game, id: number, hex: number): void => {
  if (!canLand(game, hex)) throw new Error("The AFC can't land here");
  const at = game.hexes[hex];
  if (!at) return;
  houseAt(game, id).afc = hex;
  reachChanged(game);
  at.owner = id;
  at.piece = { kind: "afc" };
  at.bonus = undefined;
};

/** Lands every AI House, then opens day one. */
export const landRivals = (game: Game): void => {
  for (const house of shuffle(game, game.houses)) {
    if (house.afc >= 0) continue;
    const sites = game.hexes.map((_, i) => i).filter((i) => canLand(game, i));
    const best = sites.sort((a, b) => siteScore(game, b) - siteScore(game, a)).slice(0, 4);
    const site = best[Math.floor(random(game) * best.length)];
    if (site !== undefined) land(game, house.id, site);
  }
  startDay(game);
};
