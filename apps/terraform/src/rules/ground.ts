// What may stand on a hex: ground, sea, growth and levees.
import { projectOf, RULES } from "./content.js";
import { distance, neighbours } from "./hex.js";
import { inGreatPlace } from "./places.js";
import { encloserOf, houseAt, onRivalHome, perk, reachOf, share } from "./reach.js";
import type { Cost, Game, House, Piece, Placement } from "./types.js";

export const oceansBeside = (game: Game, hex: number): number => neighbours(game.grid, hex).filter((n) => game.hexes[n]?.terrain === "ocean").length;
export const coastBonus = (game: Game, house: House, hex: number): number => oceansBeside(game, hex) * (RULES.coastCoins + perk(house, "coastCoins"));

export const percent = (value: number): string => `${Math.round(value * 100)}%`;
const outOfReach = (game: Game, house: House, hex: number): string => (onRivalHome(game, house.id, hex) ? "Too close to a rival's city or lander" : "Out of reach: found a city closer");
/** A city on free ground beyond the House's reach. It must still keep clear of every rival's city and lander. */
const isFar = (game: Game, house: House, hex: number): boolean => game.hexes[hex]?.owner !== house.id && !reachOf(game, house.id).has(hex);
export const colonyCost = (game: Game, house: House, hex: number): number => (isFar(game, house, hex) ? RULES.colony.coins : 0);
const colonyProblem = (game: Game, hex: number): string | undefined => {
  if (game.day < RULES.colony.from) return `Out of reach. From day ${RULES.colony.from} your lander can send a colony here`;
  return neighbours(game.grid, hex).some((n) => { const kind = game.hexes[n]?.piece?.kind; return kind === "city" || kind === "afc"; }) ? "Too close to a rival's city or lander" : undefined;
};

/** Reefs grow on open sea in reach, one to a hex. */
export const reefProblem = (game: Game, house: House, hex: number): string | undefined => {
  const at = game.hexes[hex];
  if (at?.terrain !== "ocean") return "Reefs only grow in the sea";
  if (at.reef !== undefined) return "A reef already grows here";
  return reachOf(game, house.id).has(hex) ? undefined : outOfReach(game, house, hex);
};

/** What a House has built beside this hex, its lander not counted. */
const builtBeside = (game: Game, house: House, hex: number): number => neighbours(game.grid, hex).filter((n) => { const at = game.hexes[n]; return at?.owner === house.id && at.piece && at.piece.kind !== "afc"; }).length;
/** Land with something on it changes hands only where the buyer has it half surrounded. Cities, and forests grown wild, stay. */
const takeoverProblem = (game: Game, house: House, hex: number): string | undefined => {
  const at = game.hexes[hex];
  if (!at?.piece) return undefined;
  if (at.piece.kind === "city" || at.piece.kind === "afc") return "Cities and landers can't be taken over";
  if (at.piece.grown) return "What has been upgraded can't be taken over";
  if (game.kind.gentle && at.owner === 0) return "Gentle rivals leave this alone";
  if (game.day < RULES.takeover.from) return `Nothing can be taken over before day ${RULES.takeover.from}`;
  if (builtBeside(game, house, hex) < RULES.takeover.beside) return `To take this over you need ${RULES.takeover.beside} of your own forests, cities or buildings touching it. You have ${builtBeside(game, house, hex)}`;
  return inGreatPlace(game, hex) ? "This is part of a great place, so it can't be taken over" : undefined;
};
/** An empty claim is cheap. One with something on it costs more, and half of that goes to the House that loses it. */
export const buyoutCost = (game: Game, hex: number): { readonly coins: number } => ({ coins: game.hexes[hex]?.piece ? RULES.takeover.coins : RULES.buyout.coins });
export const buyoutPays = (game: Game, hex: number): number => (game.hexes[hex]?.piece ? Math.floor(RULES.takeover.coins / 2) : RULES.buyout.coins);
/** Adds or takes away what a building pays its House each day. A second storey doubles it. */
export const shiftIncome = (piece: Piece | undefined, house: House, times: number): void => {
  const pays = piece?.project ? projectOf(piece.project).production : undefined;
  for (const resource of ["coins", "plants", "heat"] as const) house.production[resource] += (pays?.[resource] ?? 0) * times * (piece?.grown ? 2 : 1);
};

/** A building changes hands with everything it brings: its daily pay, and the points its card scored. */
export const handOver = (piece: Piece | undefined, from: House, to: House): void => {
  shiftIncome(piece, from, -1);
  shiftIncome(piece, to, 1);
  const at = piece?.project ? from.played.findIndex(({ id }) => id === piece.project) : -1;
  const card = from.played[at];
  if (!card) return;
  // It was still played, so it goes on counting as a project for whoever played it.
  from.played[at] = { ...card, points: 0 };
  const had = to.played.findIndex(({ id }) => id === card.id);
  if (had < 0) to.played.push(card); else to.played[had] = card;
  from.projectPoints -= card.points;
  to.projectPoints += card.points;
};

export const groundProblem = (game: Game, house: House, hex: number, placement: Placement): string | undefined => {
  const at = game.hexes[hex];
  if (!at) return "Pick a hex";
  if (at.terrain === "ocean") return "This hex is under water";
  if (at.terrain === "ice") return "Frozen until the planet warms";
  if (placement === "buyout") {
    if (at.owner < 0 || at.owner === house.id) return "No rival owns this hex";
    const held = takeoverProblem(game, house, hex);
    if (held) return held;
    // What a House has half surrounded is always close enough to take over.
    if (!at.piece && !reachOf(game, house.id).has(hex)) return outOfReach(game, house, hex);
    return game.pending.sealed.some((order) => order.house === house.id && order.hex === hex) ? "You already have an order here" : undefined;
  }
  if (at.owner >= 0 && at.owner !== house.id) return "Another House owns this hex";
  const encloser = encloserOf(game, hex);
  if (encloser !== undefined && encloser !== house.id) return `${houseAt(game, encloser).name} has built all around this`;
  const first = game.houses[0]?.afc ?? -1;
  if (game.kind.gentle && house.id > 0 && first >= 0 && game.day < RULES.elbowRoom.until && distance(game.grid, first, hex) <= RULES.elbowRoom.hexes) return "Too close to a new settlement";
  if (at.piece) return "Something already stands here";
  if (placement === "claim" && at.owner === house.id && (nightsLeft(game, hex) === 0 || nightsLeft(game, hex) === RULES.claimNights)) return "You already hold this hex";
  const far = !isFar(game, house, hex) ? undefined : placement === "city" ? colonyProblem(game, hex) : outOfReach(game, house, hex);
  if (far) return far;
  if (game.pending.sealed.some((order) => order.house === house.id && order.hex === hex)) return "You already have an order here";
  if (placement === "city") {
    if (at.basin >= 0) return "Cities can't stand in a basin";
    if (neighbours(game.grid, hex).some((n) => game.hexes[n]?.piece?.kind === "city")) return "Too close to another city";
  }
  return undefined;
};

/** Nights until an empty claim is open ground again, counting tonight; 0 for ground that is built on or unowned. */
export const nightsLeft = (game: Game, hex: number): number => {
  const at = game.hexes[hex];
  return !at || at.owner < 0 || at.piece || perk(houseAt(game, at.owner), "lasting") ? 0 : Math.max(1, (at.claimedOn ?? game.day) + RULES.claimNights - game.day);
};

/** Whether this House could put a building here, cost aside. */
export const roomAt = (game: Game, id: number, hex: number, placement: Placement | "reef" = "building"): boolean => (placement === "reef" ? reefProblem(game, houseAt(game, id), hex) : groundProblem(game, houseAt(game, id), hex, placement)) === undefined;

export const growProblem = (game: Game, house: House, hex: number): string | undefined => {
  const at = game.hexes[hex];
  if (at?.owner !== house.id || !at.piece || at.piece.kind === "afc") return "Only what you have built can be upgraded";
  if (at.piece.grown) return "Already upgraded";
  if (at.piece.kind === "forest" && at.claimedOn === game.day) return "Planted today. Give it a night to take root";
  if (at.piece.kind === "building") return at.claimedOn === game.day ? "Built today. Give it a night" : undefined;
  if (at.piece.kind === "forest") return share(game, "oxygen") < RULES.growForest.oxygen ? `Needs oxygen at ${percent(RULES.growForest.oxygen)}` : undefined;
  if (share(game, "temperature") < RULES.growCity.temperature) return `Needs warmth at ${percent(RULES.growCity.temperature)}`;
  return neighbours(game.grid, hex).filter((n) => game.hexes[n]?.piece?.kind === "forest").length < RULES.growCity.forests + perk(house, "arcologyForests") ? `Needs ${RULES.growCity.forests} forests beside it` : undefined;
};

/** The hexes the next pour into a basin would put under water, after the pours already ordered. */
export const nextFlood = (game: Game, index: number): readonly number[] => {
  const basin = game.basins[index];
  if (!basin) return [];
  const start = basin.filled + game.pending.pours.filter((pour) => pour.basin === index).length * RULES.hexesPerPour;
  return basin.hexes.slice(start, start + RULES.hexesPerPour);
};

/** The most of a chosen bid a House can put up once the order itself is paid for. */
export const bidAfter = (house: House, cost: Cost, bid: number): number => Math.max(0, Math.min(bid, house.resources.coins - (cost.coins ?? 0)));

/** Pours until this hex is under water, or 0 if it can't flood. */
export const poursUntilFlood = (game: Game, hex: number): number => {
  const at = game.hexes[hex];
  const basin = game.basins[at?.basin ?? -1];
  if (!basin || at?.terrain !== "land" || at.walled) return 0;
  const pours = Math.floor((basin.hexes.indexOf(hex) - basin.filled) / RULES.hexesPerPour) + 1;
  // Once the oceans are full no more water falls, so the hex stays dry for good.
  return pours > game.goals.oceans - game.meters.oceans ? 0 : pours;
};
export const wallProblem = (game: Game, house: House, hex: number): string | undefined => {
  const at = game.hexes[hex];
  if (at?.owner !== house.id) return "You don't own this hex";
  return at.walled ? "A levee already stands here" : poursUntilFlood(game, hex) === 0 ? "This hex can't flood" : undefined;
};

/** A bid that would have won most recent auctions, for a player who asks for advice and would rather not lose. */
export const strongBid = (game: Game): number => {
  const seen = [...game.wonBids].sort((a, b) => a - b);
  return seen.length ? Math.min(18, (seen[Math.floor(seen.length * 0.8)] ?? 0) + 2) : RULES.firstBid + 3;
};

/** A bid that would have won the last few auctions more often than not. */
export const fairBid = (game: Game): number => {
  const seen = [...game.wonBids].sort((a, b) => a - b);
  return seen.length ? Math.min(12, (seen[Math.floor(seen.length / 2)] ?? 0) + 1) : RULES.firstBid;
};

/** The low hexes that the water ordered so far will cover tonight. */
export const wetTonight = (game: Game): readonly number[] =>
  game.basins.flatMap((basin, index) => basin.hexes.slice(basin.filled, basin.filled + game.pending.pours.filter((pour) => pour.basin === index).length * RULES.hexesPerPour)).filter((hex) => !game.hexes[hex]?.walled);
