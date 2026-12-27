import { RULES, type Project, isWonder } from "./content.js";
import { wonderPoints } from "./wonders.js";
import { roomAt } from "./ground.js";
import { neighbours } from "./hex.js";
import { placePoints } from "./places.js";
import { reachOf } from "./reach.js";
import { coast, largestWood, owned, pieces, reefsOf, wildWoods } from "./tally.js";
import type { Game, House, Score, Today } from "./types.js";
import { breakthroughPoints, legacyPoints } from "./visions.js";

export type Goal = { readonly id: string; readonly name: string; readonly text: string; readonly target: number; readonly progress: (game: Game, house: House) => number };

/** Five points for the first House to get there. On the same day, the furthest past the target wins, then the lower rating. */
export const MILESTONES: readonly Goal[] = [
  { id: "founder", name: "Founder", text: "Own 3 cities", target: 3, progress: (game, house) => pieces(game, house, "city").length },
  { id: "forester", name: "Forester", text: "Own 6 forests", target: 6, progress: (game, house) => pieces(game, house, "forest").length },
  { id: "shaper", name: "World shaper", text: "Order 10 planet steps", target: 10, progress: (_, house) => house.rating - RULES.startRating },
  { id: "machinist", name: "Machinist", text: "Fit 3 lander upgrades", target: 3, progress: (_, house) => house.modules.length },
  { id: "harbourmaster", name: "Harbourmaster", text: "Own 4 hexes beside the ocean", target: 4, progress: coast },
  { id: "patron", name: "Patron", text: "Play 8 projects", target: 8, progress: (_, house) => house.played.length },
  { id: "warden", name: "Warden", text: "Let 2 forests grow wild", target: 2, progress: wildWoods },
  { id: "works", name: "Works", text: "Own 4 buildings, not counting cities", target: 4, progress: (game, house) => pieces(game, house, "building").length },
  { id: "reefkeeper", name: "Reefkeeper", text: "Grow 3 reefs", target: 3, progress: reefsOf },
  { id: "pathfinder", name: "Pathfinder", text: "Own 14 hexes", target: 14, progress: (game, house) => owned(game, house).length }
];
/** Being first alone pays in full; Houses that arrive on the same night each take a smaller share. */
export const firstPrize = (houses: readonly number[]): number => (houses.length > 1 ? RULES.milestoneTie : RULES.milestonePoints);
export const milestonesOf = (game: Game): readonly Goal[] => MILESTONES.filter(({ id }) => game.prizes.includes(id));

const TALLIES: Record<NonNullable<Project["per"]>["count"], (game: Game, house: House) => number> = {
  coast,
  cities: (game, house) => pieces(game, house, "city").length,
  buildings: (game, house) => pieces(game, house, "building").length,
  wood: largestWood,
  wild: wildWoods,
  claims: (game, house) => owned(game, house).filter((i) => !game.hexes[i]?.piece).length
};

/** What a project would score for this House if it were played now. */
export const pointsNow = (game: Game, house: House, { points = 0, per }: Project): number =>
  points + (per ? Math.min(per.most, Math.floor(TALLIES[per.count](game, house) / per.every) * per.each) : 0);

/** One small goal a day for every House. */
export const CHARGES: readonly { readonly id: keyof Today; readonly text: string; readonly target: number; readonly from: number }[] = [
  { id: "claims", text: "Take 2 new hexes", target: 2, from: 1 },
  { id: "forests", text: "Plant 2 forests", target: 2, from: 2 },
  { id: "steps", text: "Order 2 steps of heat or water", target: 2, from: 2 },
  { id: "projects", text: "Play 2 projects", target: 2, from: 1 },
  { id: "cities", text: "Found a city", target: 1, from: 2 },
  { id: "reefs", text: "Grow a reef", target: 1, from: 3 },
  { id: "grown", text: "Upgrade a forest, city or building", target: 1, from: 6 }
];

/** The goals a House could meet today, given how much free land it can still reach. */
export const chargesFor = (game: Game, house: House, freeLand: number): typeof CHARGES => CHARGES.filter((charge) => {
  if (game.day < charge.from) return false;
  if (charge.id === "steps") return !game.lastDay && (game.meters.temperature < game.goals.temperature || game.goals.oceans - game.meters.oceans >= charge.target);
  if (charge.id === "claims") return freeLand >= 5 && !game.lastDay;
  if (charge.id === "forests") return freeLand + TALLIES.claims(game, house) >= charge.target + 1;
  const ground = [...reachOf(game, house.id), ...game.hexes.keys()];
  if (charge.id === "cities") return new Set(ground.filter((hex) => roomAt(game, house.id, hex, "city"))).size >= 2;
  if (charge.id === "reefs") return ground.some((hex) => roomAt(game, house.id, hex, "reef"));
  if (charge.id === "grown") return pieces(game, house, "forest").some((hex) => !game.hexes[hex]?.piece?.grown);
  return true;
});

/** A reef scores 1, 1 more beside one of its House's cities and 1 more beside another of its reefs. */
export const reefPoints = (game: Game, id: number, hex: number): number => {
  const beside = neighbours(game.grid, hex).map((n) => game.hexes[n]);
  return 1 + (beside.some((at) => at?.owner === id && at.piece?.kind === "city") ? 1 : 0) + (beside.some((at) => at?.reef === id) ? 1 : 0);
};

export const scoreOf = (game: Game, house: House): Score => {
  const rating = house.rating;
  const grown = (kind: string): number => pieces(game, house, kind).filter((i) => game.hexes[i]?.piece?.grown).length;
  const reefs = game.hexes.reduce((sum, hex, i) => sum + (hex.reef === house.id ? reefPoints(game, house.id, i) : 0), 0);
  const forests = pieces(game, house, "forest").length + reefs + grown("forest") * RULES.growForest.points;
  const towns = pieces(game, house, "city");
  const cities = towns.length * RULES.cityPoints + towns.reduce((sum, city) => sum + neighbours(game.grid, city).filter((n) => game.hexes[n]?.piece?.kind === "forest").length, 0) + grown("city") * RULES.growCity.points;
  const milestones = Object.values(game.milestones).filter((houses) => houses.includes(house.id)).reduce((sum, houses) => sum + firstPrize(houses), 0) + Object.values(game.followers).filter((houses) => houses.includes(house.id)).length * RULES.followerPoints;
  const breakthroughs = breakthroughPoints(game, house);
  const projects = house.projectPoints + pieces(game, house, "building").filter((i) => game.hexes[i]?.piece?.grown && !isWonder(game.hexes[i]?.piece?.project ?? "")).length * RULES.growBuilding.points;
  const places = placePoints(game, house) + wonderPoints(game, house);
  // Legacies are sealed until the contest is over.
  const legacy = game.phase === "over" ? legacyPoints(game, house) : 0;
  return { rating, forests, cities, projects, milestones, breakthroughs, places, legacy, total: rating + forests + cities + projects + milestones + breakthroughs + places + legacy };
};

/** Houses level on points are parted by who holds more land; only Houses level on both share a place. */
export const placeIn = (game: Game, id: number): number => {
  const tables = game.houses.map((house) => ({ total: scoreOf(game, house).total, land: landOf(game, house.id) }));
  const mine = tables[id];
  return mine ? 1 + tables.filter(({ total, land }) => total > mine.total || (total === mine.total && land > mine.land)).length : 1;
};
export const landOf = (game: Game, id: number): number => game.hexes.filter((hex) => hex.owner === id).length;

/** Houses level on points share a place. */
export const placeOf = (scores: readonly Score[], id: number): number => 1 + scores.filter((score) => score.total > (scores[id]?.total ?? 0)).length;

/** Where a House stood this morning, by the points on show. */
export const dawnPlace = (game: Game, id: number, scores: readonly Score[] = game.dawn): number => 1 + scores.filter((score) => score.total > (scores[id] ? scores[id].total : 0)).length;

/** Best first. Houses level on points share the place; the player is listed first among them. */
export const standings = (game: Game): { house: House; score: Score }[] =>
  game.houses.map((house) => ({ house, score: scoreOf(game, house) })).sort((a, b) => b.score.total - a.score.total || (game.phase === "over" ? landOf(game, b.house.id) - landOf(game, a.house.id) : 0) || Number(b.house.id === 0) - Number(a.house.id === 0) || b.house.resources.coins - a.house.resources.coins);

/** What a House's score would rise by at once if it built this here: the piece, its neighbours. */
export const pointsIf = (game: Game, id: number, hex: number, kind: "forest" | "city" | "reef"): number => gainIf(game, id, hex, kind).total;

/** What letting a forest or city grow would add, breakthroughs and all. */
export const growthPoints = (game: Game, hex: number): number => {
  const at = game.hexes[hex];
  const house = game.houses[at?.owner ?? -1];
  if (!at?.piece || !house) return 0;
  const [before, piece] = [scoreOf(game, house).total, at.piece];
  at.piece = { ...piece, grown: true };
  const gain = scoreOf(game, house).total - before;
  at.piece = piece;
  return gain;
};

/** The same, with the part that comes from breakthroughs set apart. */
export const gainIf = (game: Game, id: number, hex: number, kind: "forest" | "city" | "reef"): { readonly total: number; readonly breakthroughs: number } => {
  const [at, house] = [game.hexes[hex], game.houses[id]];
  if (!at || !house) return { total: 0, breakthroughs: 0 };
  const was = { owner: at.owner, piece: at.piece, reef: at.reef };
  const before = scoreOf(game, house);
  Object.assign(at, kind === "reef" ? { reef: id } : { owner: id, piece: { kind } });
  const after = scoreOf(game, house);
  Object.assign(at, was);
  return { total: after.total - before.total, breakthroughs: after.breakthroughs - before.breakthroughs };
};
