import { lockOf } from "./locks.js";
import { projectOf, RULES, type Project, lengthOf } from "./content.js";
import { placeGain } from "./places.js";
import { act, basinRoom, check, coastBonus, oceansBeside, poursUntilFlood, reachOf, roomAt, share, stepsPerNight, strikeTarget } from "./engine.js";
import { breakthroughGain, chooseBreakthrough, chooseLegacy, legacyPull } from "./aiVisions.js";
import { threatOf } from "./threat.js";
import { neighbours, within } from "./hex.js";
import { random, shuffle } from "./rng.js";
import { plotAction } from "./plots.js";
import { playable } from "./wonders.js";
import { promised } from "./intents.js";
import { greatTonight, hasBounty, onWatch, runawayHouse } from "./rivalry.js";
import { CHARGES, milestonesOf, scoreOf, pointsIf, pointsNow } from "./score.js";
import type { Action, Game, GameEvent, Hex, House, Meter, Resource } from "./types.js";

// The AI plays through the same `check` and `act` as a player, with no bonuses. It values every
// legal order in coins, takes the best one, and repeats until nothing is worth doing.

type Taste = { readonly green: number; readonly water: number; readonly heat: number; readonly city: number; readonly projects: number; readonly spite: number };
const PLAIN: Taste = { green: 1, water: 1, heat: 1, city: 1, projects: 1, spite: 0.6 };
const TASTES: Readonly<Record<string, Partial<Taste>>> = {
  verdant: { green: 1.3 },
  tidal: { water: 1.3, spite: 1 },
  forge: { heat: 1.3 },
  builders: { city: 1.12 },
  engineers: { projects: 1.25 },
  drovers: { spite: 1.2 },
  coastal: { water: 1.15, city: 1.1 },
  rangers: { city: 1.1, green: 1.1 }
};

type Mind = { readonly game: Game; readonly house: House; readonly taste: Taste; readonly daysLeft: number; readonly point: number; readonly leader: number; /** How hard this House goes after whoever leads. */ readonly grudge: number; readonly coin: number };

/** Even a meter that has stalled gets going again; no contest crawls slower than this for long. */
const PACE_DAYS = 5;
/** Days until the planet is finished, judged from the pace so far. */
export const daysLeft = (game: Game): number => {
  if (game.lastDay) return 1;
  const slowest = Math.max(...(["temperature", "oxygen", "oceans"] as const).map((meter) => {
    // Half the average so far, half last night's: over 40 simulated contests this misses by 0.6 days on average from 5 days out.
    const average = game.meters[meter] / Math.max(1, game.day - 1);
    const pace = Math.min(stepsPerNight(game)[meter], Math.max(game.goals[meter] / PACE_DAYS, (average + game.meters[meter] - game.metersBefore[meter]) / 2));
    return (game.goals[meter] - game.meters[meter]) / pace;
  }));
  return Math.max(1, Math.min(RULES.lastDay[lengthOf(game)] - game.day + 1, slowest));
};

/** Coins are only worth what they can still buy: a full treasury near the end is worth little. */
const coinWorth = (house: House, left: number): number => Math.max(0.25, Math.min(1, (left * 26) / (house.resources.coins + 60)));

/** The day the contest will probably end, counting everyone's last day. */
export const likelyEnd = (game: Game): number => (game.lastDay ? game.day : Math.min(RULES.lastDay[lengthOf(game)], Math.max(RULES.earliestEnd[lengthOf(game)], game.day + Math.ceil(daysLeft(game)))));

/** Everyone turns on a runaway leader; ruthless rivals are never far from it. Gentle ones leave the player be. */
const grudgeOf = (game: Game, house: House): number => {
  const first = runawayHouse(game);
  if (first === house || (game.kind.gentle && first?.id === 0)) return 1;
  return first ? 2.2 : game.kind.ruthless ? 1.5 : 1;
};

/** Whom a rival strikes at. Everyone turns on a runaway; on the last day, and always when ruthless, on whoever is likeliest to win. What they do to the player is plotted in the open instead (see plots.ts). */
const markOf = (game: Game, house: House): House | undefined => {
  const first = runawayHouse(game);
  const open = (other: House | undefined): House | undefined => (other && other.id > 0 && other.id !== house.id && other.alertUntil <= game.day ? other : undefined);
  if (game.kind.gentle) return first?.id === 0 ? undefined : open(first);
  if (first) return open(first);
  if (!game.kind.ruthless && !game.lastDay) return undefined;
  // Early on they build instead of brawling, and later only strikes at a House that could still win are worth the coins.
  if (game.day < RULES.brawlsFrom) return undefined;
  const [top] = game.houses.filter((other) => other !== house).sort((a, b) => threatOf(game, b) - threatOf(game, a));
  return open(top);
};

const mindOf = (game: Game, house: House): Mind => {
  const left = Math.min(10, daysLeft(game));
  const totals = game.houses.map((other) => scoreOf(game, other).total);
  return { game, house, taste: { ...PLAIN, ...TASTES[house.traitId] }, daysLeft: left, point: 4 + 6 / left, leader: totals.indexOf(Math.max(...totals)), grudge: grudgeOf(game, house), coin: coinWorth(house, left) };
};

const RESOURCE_VALUE: Record<Resource, number> = { coins: 1, plants: 1.9, heat: 1.4 };
const ratingValue = (mind: Mind): number => mind.point + mind.daysLeft * 0.75;

/** Expected return of owning this hex: income, its bonus, and what the site could become. */
const groundValue = (mind: Mind, hex: number): number => {
  const { game, house } = mind;
  const at = game.hexes[hex];
  if (!at || at.owner === house.id) return 0;
  const bonus = !at.bonus ? 0 : at.bonus.kind === "project" ? 4 : at.bonus.amount * RESOURCE_VALUE[at.bonus.kind];
  return bonus - (at.basin >= 0 ? 1.5 : 0);
};

const forestValue = (mind: Mind, hex: number): number => {
  const { game, house, point } = mind;
  const at = game.hexes[hex];
  let cities = 0;
  for (const n of neighbours(game.grid, hex)) {
    const piece = game.hexes[n]?.piece;
    if (piece?.kind === "city") cities += game.hexes[n]?.owner === house.id ? 1 : -0.35;
  }
  const lasts = at && at.basin >= 0 ? 0.35 : 1;
  const oxygen = share(game, "oxygen") < 1 ? ratingValue(mind) + unlockPull(mind, "oxygen") : 0;
  return mind.taste.green * (point * (1 + cities) * lasts + oxygen) + groundValue(mind, hex) + coastBonus(game, house, hex);
};

const cityValue = (mind: Mind, hex: number, reach: ReadonlySet<number>): number => {
  const { game, house, point } = mind;
  let green = 0;
  for (const n of neighbours(game.grid, hex)) {
    const at = game.hexes[n];
    if (at?.piece?.kind === "forest") green += 1;
    else if (at?.terrain === "land" && !at.piece && at.basin < 0) green += at.owner === house.id ? 0.55 : at.owner < 0 ? 0.4 : 0.1;
  }
  const opened = within(game.grid, hex, RULES.reach).filter((n) => !reach.has(n) && game.hexes[n]?.terrain === "land" && (game.hexes[n]?.owner ?? 0) < 0).length;
  return mind.taste.city * (point * RULES.cityPoints + point * green * Math.min(1, 0.4 + mind.daysLeft / 8) + (mind.daysLeft - 1) * RULES.cityPays * 0.8 * mind.coin + opened * Math.min(1.4, mind.daysLeft * 0.25)) + groundValue(mind, hex) + coastBonus(game, house, hex);
};

/** Gentle rivals never pour where it would drown something the player holds. */
const SPARED = -1000;
const pourValue = (mind: Mind, basinIndex: number, pours = 1): number => {
  const { game, house } = mind;
  const basin = game.basins[basinIndex];
  if (!basin) return 0;
  const queued = game.pending.pours.filter((pour) => pour.basin === basinIndex).length * RULES.hexesPerPour;
  if (game.kind.gentle && basin.hexes.slice(basin.filled + queued, basin.filled + queued + RULES.hexesPerPour * pours).some((hex) => game.hexes[hex]?.owner === 0)) return SPARED;
  let value = ratingValue(mind);
  for (const hex of basin.hexes.slice(basin.filled + queued, basin.filled + queued + RULES.hexesPerPour)) {
    const at = game.hexes[hex];
    if (!at) continue;
    const worth = at.piece ? mind.point + 4 : 2;
    if (at.owner === house.id) value -= worth * 1.4;
    else if (at.owner >= 0) value += worth * mind.taste.spite * (at.owner === mind.leader ? 1.3 * mind.grudge : 0.4);
    value += neighbours(game.grid, hex).filter((n) => game.hexes[n]?.owner === house.id && !game.hexes[n]?.piece).length * 0.8;
  }
  return value * mind.taste.water;
};

const projectValue = (mind: Mind, project: Project): number => {
  const { daysLeft: left, point } = mind;
  let value = pointsNow(mind.game, mind.house, project) * point;
  if (project.per && value < project.per.most * point * 0.5 && left > 2) return 0;
  for (const resource of ["coins", "plants", "heat"] as const) value += ((project.gain?.[resource] ?? 0) + (project.production?.[resource] ?? 0) * Math.max(0, left - 1)) * RESOURCE_VALUE[resource];
  value += ((project.warm ?? 0) * mind.taste.heat + (project.green ?? 0) * mind.taste.green + (project.pours ?? 0) * mind.taste.water) * ratingValue(mind);
  const target = project.strike ? strikeTarget(mind.game, mind.house.id) : undefined;
  if (project.strike && target) value += project.strike.coins * 0.45 * mind.taste.spite * (target.id === mind.leader ? 1.4 * mind.grudge : 0.8);
  if (project.guard) value += mind.leader === mind.house.id ? 9 : 2;
  const perks = project.perks;
  if (perks) value += left * (-(perks.forestPlants ?? 0) * 0.9 - (perks.pourCoins ?? 0) * 0.45 - (perks.warmHeat ?? 0) * 0.8 - (perks.cityCoins ?? 0) * 0.35 - (perks.projectCoins ?? 0) * 0.9 + -(perks.buildCoins ?? 0) * 0.8 + (perks.coastCoins ?? 0) * 0.9 + (perks.reach ?? 0) * 1.6 + (perks.forestPays ?? 0) * 0.9 + (perks.lifePays ?? 0) * 0.3 + (perks.pourPlants ?? 0) * 0.8 + (perks.cityPlants ?? 0) * 0.45);
  return value * mind.taste.projects;
};

/** How much a step on this meter is worth for the saved projects it brings closer. */
const unlockPull = (mind: Mind, meter: Meter): number => mind.house.hand.reduce((sum, id) => {
  const project = projectOf(id);
  const lock = lockOf(mind.game, project);
  return lock?.meter === meter && lock.steps <= mind.daysLeft * 2 ? sum + Math.max(0, projectValue(mind, project) - project.coins) / (lock.steps + 1) / 2 : sum;
}, 0);

const milestonePull = (mind: Mind, id: string): number => {
  const milestone = milestonesOf(mind.game).find((entry) => entry.id === id);
  if (!milestone || mind.game.milestones[id]?.includes(mind.house.id)) return 0;
  const missing = milestone.target - milestone.progress(mind.game, mind.house);
  return missing <= 0 ? 0 : ((mind.game.milestones[id] ? RULES.followerPoints : RULES.milestonePoints) * mind.point) / (missing * missing * 2);
};

const POINT_FOR_CHARGE = 1;
/** How much closer an order brings today's small goal. */
const chargePull = (mind: Mind, action: Action): number => {
  const { house, point } = mind;
  const charge = CHARGES.find((entry) => entry.id === house.charge);
  if (!charge || house.today[charge.id] >= charge.target) return 0;
  const counts = { claim: "claims", forest: "forests", city: "cities", warm: "steps", pour: "steps", play: "projects", grow: "grown", keep: "", wall: "", buyout: "", shift: "", fair: "", sabotage: "", clear: "", raid: "", guard: "", truce: "", redraw: "", reef: "", adopt: "", legacy: "", stand: "", send: "" }[action.type];
  return counts === charge.id ? (POINT_FOR_CHARGE * point + RULES.chargeCoins * 0.7) / charge.target : 0;
};

const priceOf = (mind: Mind, action: Action): number => {
  const verdict = check(mind.game, mind.house.id, action);
  if (!verdict.ok) return Infinity;
  const { cost } = verdict;
  return (cost.coins ?? 0) * mind.coin + (cost.plants ?? 0) * 0.9 + (cost.heat ?? 0) * 0.8;
};

type Option = { readonly action: Action; readonly value: number };

/** From this many days out, building towards a legacy counts for something. */
const LEGACY_DAYS = 4;
export const optionsFor = (game: Game, house: House): Option[] => {
  const mind = mindOf(game, house);
  const seen = new Map<string, number>();
  const legacy = (deed: Parameters<typeof legacyPull>[2]): number => {
    if (mind.daysLeft > LEGACY_DAYS) return 0;
    const known = seen.get(deed) ?? legacyPull(game, house, deed) * mind.point * 0.7;
    seen.set(deed, known);
    return known;
  };
  const gain = (hex: number, change: Partial<Hex>): number => (breakthroughGain(game, house, hex, change) + placeGain(game, house, hex, change)) * mind.point;
  const options: Option[] = [];
  const offer = (action: Action, worth: number): void => { const price = priceOf(mind, action); if (price < Infinity) options.push({ action, value: worth + chargePull(mind, action) - price }); };
  const reach = reachOf(game, house.id);
  const ground = game.hexes.map((_, i) => i).filter((i) => { const at = game.hexes[i]; return at?.terrain === "land" && !at.piece && (at.owner === house.id || (at.owner < 0 && reach.has(i))); });
  const shorePull = (hex: number): number => (game.hexes[hex]?.owner !== house.id && oceansBeside(game, hex) > 0 ? milestonePull(mind, "harbourmaster") : 0) + (game.hexes[hex]?.owner !== house.id ? milestonePull(mind, "pathfinder") : 0);
  for (const hex of ground) {
    const forest = forestValue(mind, hex) + milestonePull(mind, "forester") + shorePull(hex) + gain(hex, { owner: house.id, piece: { kind: "forest" } }) + (game.hexes[hex]?.owner === house.id ? 0 : legacy("claim"));
    offer({ type: "forest", hex, pay: "plants" }, forest);
    offer({ type: "forest", hex, pay: "coins" }, forest);
    offer({ type: "city", hex }, cityValue(mind, hex, reach) + milestonePull(mind, "founder") + shorePull(hex) + gain(hex, { owner: house.id, piece: { kind: "city" } }) + legacy("city"));
    if (game.hexes[hex]?.owner !== house.id) offer({ type: "claim", hex }, groundValue(mind, hex) + Math.min(mind.daysLeft, RULES.claimNights) / RULES.hexesPerRent + 2.5 + shorePull(hex) + legacy("claim"));
  }
  // Walled in, a House sends a colony to the best free ground left anywhere.
  if (game.day >= RULES.colony.from && mind.daysLeft > 1 && house.resources.coins >= RULES.cityCoins + RULES.colony.coins - 6 && !ground.some((hex) => roomAt(game, house.id, hex, "city"))) game.hexes.forEach((at, hex) => { if (at.terrain === "land" && at.owner < 0 && !reach.has(hex) && roomAt(game, house.id, hex, "city")) offer({ type: "city", hex }, cityValue(mind, hex, reach) + milestonePull(mind, "founder") + gain(hex, { owner: house.id, piece: { kind: "city" } }) + legacy("city")); });
  game.hexes.forEach((at, hex) => {
    if (at.owner === house.id && at.piece && !at.piece.grown && (at.piece.kind === "forest" || at.piece.kind === "city")) offer({ type: "grow", hex }, mind.point * (at.piece.kind === "forest" ? RULES.growForest.points : RULES.growCity.points) * (poursUntilFlood(game, hex) > 0 ? 0.3 : 1) + (at.piece.kind === "forest" ? milestonePull(mind, "warden") + legacy("wild") + gain(hex, { piece: { ...at.piece, grown: true } }) : 0));
    if (at.owner === house.id && at.piece?.kind === "building" && !at.piece.grown) offer({ type: "grow", hex }, projectValue(mind, { id: "storey", name: "", kind: "building", coins: 0, text: "", points: RULES.growBuilding.points, production: projectOf(at.piece.project ?? "").production ?? {} }));
    const pours = at.owner === house.id && at.piece ? poursUntilFlood(game, hex) : 0;
    if (pours > 0 && pours <= 2) offer({ type: "wall", hex }, forestValue(mind, hex) * 0.55);
    if (at.owner >= 0 && at.owner !== house.id && !at.piece && reach.has(hex) && !(game.kind.gentle && at.owner === 0)) offer({ type: "buyout", hex }, (forestValue(mind, hex) - mind.point) * 0.6 + mind.taste.spite * (at.owner === mind.leader ? 5 * mind.grudge : 2));
  });
  // What a rival has built against this House's land can be taken over: it gains what the rival loses.
  for (const hex of reach) {
    const at = game.hexes[hex];
    if (at?.piece && at.owner !== house.id && check(game, house.id, { type: "buyout", hex }).ok) offer({ type: "buyout", hex }, (at.piece.kind === "forest" ? mind.point * pointsIf(game, house.id, hex, "forest") : groundValue(mind, hex)) + gain(hex, { owner: house.id }) + (at.owner === mind.leader ? mind.point * mind.grudge : 0));
  }
  for (const hex of reach) if (game.hexes[hex]?.terrain === "ocean" && game.hexes[hex]?.reef === undefined) for (const pay of ["plants", "coins"] as const) offer({ type: "reef", hex, pay }, mind.point * mind.taste.green * pointsIf(game, house.id, hex, "reef") + milestonePull(mind, "reefkeeper") + legacy("reef"));
  const warm = mind.taste.heat * ratingValue(mind) + milestonePull(mind, "shaper") + (share(game, "temperature") < 1 ? unlockPull(mind, "temperature") : 0);
  offer({ type: "warm", pay: "heat" }, warm);
  offer({ type: "warm", pay: "coins" }, warm);
  game.basins.forEach((_, basin) => { if (basinRoom(game, basin) > 0) offer({ type: "pour", basin }, pourValue(mind, basin) + unlockPull(mind, "oceans")); });
  for (const id of playable(game, house)) {
    const project = projectOf(id);
    if (project.strike && game.kind.gentle) continue;
    const worth = projectValue(mind, project) + (project.kind === "module" ? milestonePull(mind, "machinist") : project.kind === "building" ? milestonePull(mind, "works") : 0) + milestonePull(mind, "patron") + legacy(project.kind === "building" ? "building" : "play");
    if (project.kind === "building") {
      const built = (hex: number): number => gain(hex, { owner: house.id, piece: { kind: "building", project: id } });
      const suits = (hex: number): number => groundValue(mind, hex) + coastBonus(game, house, hex) - forestValue(mind, hex) * 0.2 + built(hex);
      const site = ground.filter((hex) => (game.hexes[hex]?.basin ?? 0) < 0).sort((a, b) => suits(b) - suits(a))[0];
      if (site !== undefined) offer({ type: "play", project: id, hex: site }, worth + groundValue(mind, site) + coastBonus(game, house, site) + built(site));
    } else if (project.pours) {
      const basin = game.basins.map((_, i) => i).filter((i) => basinRoom(game, i) >= Math.min(project.pours ?? 1, 2)).sort((a, b) => pourValue(mind, b, project.pours) - pourValue(mind, a, project.pours))[0];
      if (basin !== undefined && pourValue(mind, basin, project.pours) > SPARED) offer({ type: "play", project: id, basin }, worth);
    } else offer({ type: "play", project: id }, worth);
  }
  const mark = markOf(game, house);
  const spite = Math.max(mind.taste.spite, game.kind.ruthless ? 1.1 : 0);
  const prize = mark && !onWatch(game, mark) && hasBounty(game, house, mark.id) ? RULES.bounty * mind.point : 0;
  if (mark) game.hexes.forEach((at, hex) => { if (at.owner === mark.id && at.piece?.grown && at.piece.kind !== "building") offer({ type: "raid", hex }, mind.point * (at.piece.kind === "city" ? RULES.growCity.points : RULES.growForest.points) * spite * mind.grudge + prize); });
  if (mark && house.resources.coins > (game.kind.ruthless ? 30 : 60)) offer({ type: "sabotage", target: mark.id }, (game.lastDay ? RULES.sabotage.points * mind.point : 20) * spite * mind.grudge + prize);
  // Whoever leads with something worth striking may pay for a quiet night.
  if (mind.leader === house.id && random(game) < 0.35) offer({ type: "guard", what: random(game) < 0.6 ? "land" : "lander" }, 3 * mind.point * Math.min(1, game.hexes.filter((at) => at.owner === house.id && at.piece?.grown).length));
  return options.sort((a, b) => b.value - a.value);
};

const keepProjects = (game: Game, house: House): void => {
  const mind = mindOf(game, house);
  if (mind.daysLeft < 2 || game.lastDay) return;
  const worth = (id: string): number => {
    const project = projectOf(id);
    const waits = (["temperature", "oxygen", "oceans"] as const).reduce((sum, meter) => sum + Math.max(0, (project.needs?.[meter] ?? 0) - share(game, meter)), 0);
    return projectValue(mind, project) * (1 - Math.min(0.8, waits * 1.3)) - project.coins;
  };
  for (const id of [...house.offer].sort((a, b) => worth(b) - worth(a)).slice(0, 2)) {
    if (house.hand.length < RULES.freeHand && worth(id) > 2) act(game, house.id, { type: "keep", project: id });
  }
};

const standsToLose = (game: Game, house: House): boolean => (game.dawn[house.id]?.total ?? 0) === Math.max(...game.dawn.map(({ total }) => total));

/** Plays one AI House's whole day. */
export const playDay = (game: Game, id: number): GameEvent[] => {
  const house = game.houses[id];
  if (!house) return [];
  const events: GameEvent[] = [];
  chooseBreakthrough(game, house);
  // What it plotted this morning comes before anything else it might spend on.
  const plot = plotAction(game, house);
  const struckMe = plot?.type === "raid" && game.hexes[plot.hex]?.owner === 0;
  if (plot && check(game, id, plot).ok) events.push(...act(game, id, plot).map((event) => ((plot.type === "sabotage" ? plot.target === 0 : struckMe) || (event.type !== "struck" && event.type !== "raided") ? event : { ...event, hired: true })));
  const first = promised(game, house);
  if (first && check(game, id, first).ok) events.push(...act(game, id, first));
  // On the last day a leader with something to lose often posts a watch, and only ruthless rivals make a last stand against the player.
  if (game.lastDay) {
    if (standsToLose(game, house) && random(game) < RULES.lastWatch && check(game, id, { type: "guard" }).ok) act(game, id, { type: "guard", what: random(game) < 0.6 ? "land" : "lander" });
    if (game.kind.ruthless && random(game) < 0.4 && check(game, id, { type: "stand" }).ok) act(game, id, { type: "stand" });
  }
  // A great work is worth outbidding the others for, if the coins can be spared. The rest of the day is planned with what is left.
  const great = greatTonight(game);
  if (great && random(game) < 0.75) {
    const bid = Math.floor(Math.min(house.resources.coins * 0.7, projectValue(mindOf(game, house), projectOf(great)) * (0.25 + random(game) * 0.3)));
    if (bid > 0) act(game, id, { type: "fair", bid });
  }
  // On the last day some coins are held back for the World fair, and whatever is left over joins them.
  if (game.lastDay) { const bid = Math.floor(house.resources.coins * (0.1 + random(game) * 0.3)); if (bid > 0) act(game, id, { type: "fair", bid }); }
  const dawn = game.dawn[id]?.total ?? 0;
  for (let turn = 0; turn < 30; turn += 1) {
    // A gentle rival never leaps ahead in one night: what it can't use today waits for tomorrow.
    if (game.kind.gentle && house.id > 0 && !game.lastDay && scoreOf(game, house).total - dawn >= RULES.gentleLeap) break;
    const best = optionsFor(game, house).slice(0, 3).filter((option) => option.value > 0);
    const pick = best[game.kind.ruthless || random(game) < 0.93 ? 0 : Math.floor(random(game) * best.length)];
    if (!pick) {
      if (check(game, id, { type: "send" }).ok) { act(game, id, { type: "send" }); continue; }
      // Heat the planet no longer needs, and plants with nowhere to go, are turned into coins, then the House looks again.
      const spare = (["heat", "plants"] as const).find((pay) => (pay === "plants" || share(game, "temperature") >= 1) && check(game, id, { type: "shift", pay }).ok);
      if (spare) { act(game, id, { type: "shift", pay: spare }); continue; }
      break;
    }
    let action = pick.action;
    if ("hex" in action && action.hex !== undefined) {
      const verdict = check(game, id, action);
      const spare = house.resources.coins - (verdict.ok ? verdict.cost.coins ?? 0 : 0);
      if (verdict.ok && verdict.sealed && spare > 0) action = { ...action, bid: Math.min(spare, 1 + Math.floor(pick.value * (0.2 + random(game) * 0.45) + spare * 0.08)) } as Action;
    }
    events.push(...act(game, id, action));
  }
  if (game.lastDay && house.resources.coins > 0) act(game, id, { type: "fair", bid: house.resources.coins + (game.fair.bids[id] ?? 0) });
  events.push(...chooseLegacy(game, house));
  keepProjects(game, house);
  return events;
};

/** Every AI House takes its day, in a random order. */
export const playRivals = (game: Game): GameEvent[] => shuffle(game, game.houses.filter((house) => house.ai)).flatMap((house) => playDay(game, house.id));
