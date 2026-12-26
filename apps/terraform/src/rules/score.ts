import { RULES } from "./content.js";
import { neighbours } from "./hex.js";
import type { Game, House, Score, Today } from "./types.js";

const owned = (game: Game, house: House): number[] => game.hexes.map((_, i) => i).filter((i) => game.hexes[i]?.owner === house.id);
const pieces = (game: Game, house: House, kind: string): number[] => owned(game, house).filter((i) => game.hexes[i]?.piece?.kind === kind);
const coast = (game: Game, house: House): number => owned(game, house).filter((i) => neighbours(game.grid, i).some((n) => game.hexes[n]?.terrain === "ocean")).length;

export type Goal = { readonly id: string; readonly name: string; readonly text: string; readonly target: number; readonly progress: (game: Game, house: House) => number };

/** Five points for the first House to get there. On the same day, the furthest past the target wins, then the lower rating. */
export const MILESTONES: readonly Goal[] = [
  { id: "founder", name: "Founder", text: "Own 3 cities", target: 3, progress: (game, house) => pieces(game, house, "city").length },
  { id: "forester", name: "Forester", text: "Own 6 forests", target: 6, progress: (game, house) => pieces(game, house, "forest").length },
  { id: "shaper", name: "World shaper", text: "Reach Terraform Rating 30", target: 30, progress: (_, house) => house.rating },
  { id: "machinist", name: "Machinist", text: "Dock 3 AFC modules", target: 3, progress: (_, house) => house.modules.length }
];

/** Counted once, when the contest ends: five points for the most, two for second. */
export const AWARDS: readonly Omit<Goal, "target">[] = [
  { id: "landlord", name: "Landlord", text: "Most hexes owned", progress: (game, house) => owned(game, house).length },
  { id: "shoreline", name: "Shoreline", text: "Most hexes beside the ocean", progress: coast },
  { id: "industrialist", name: "Industrialist", text: "Most buildings", progress: (game, house) => pieces(game, house, "building").length }
];

export const awardPoints = (game: Game, house: House, award: Omit<Goal, "target">): number => {
  const mine = award.progress(game, house);
  if (mine === 0) return 0;
  const ahead = game.houses.filter((other) => award.progress(game, other) > mine).length;
  return RULES.awardPoints[ahead] ?? 0;
};

/** One small goal a day for every House. */
export const CHARGES: readonly { readonly id: keyof Today; readonly text: string; readonly target: number; readonly from: number }[] = [
  { id: "claims", text: "Claim 2 hexes", target: 2, from: 1 },
  { id: "forests", text: "Plant 2 forests", target: 2, from: 2 },
  { id: "steps", text: "Order 2 steps of heat or water", target: 2, from: 2 },
  { id: "projects", text: "Play 2 projects", target: 2, from: 1 },
  { id: "cities", text: "Found a city", target: 1, from: 2 },
  { id: "grown", text: "Upgrade a forest or city", target: 1, from: 6 }
];

export const scoreOf = (game: Game, house: House): Score => {
  const rating = house.rating;
  const grown = (kind: string): number => pieces(game, house, kind).filter((i) => game.hexes[i]?.piece?.grown).length;
  const forests = pieces(game, house, "forest").length + grown("forest") * RULES.growForest.points;
  const towns = pieces(game, house, "city");
  const cities = towns.length * RULES.cityPoints + towns.reduce((sum, city) => sum + neighbours(game.grid, city).filter((n) => game.hexes[n]?.piece?.kind === "forest").length, 0) + grown("city") * RULES.growCity.points;
  const milestones = Object.values(game.milestones).filter((houses) => houses.includes(house.id)).length * RULES.milestonePoints;
  const awards = AWARDS.reduce((sum, award) => sum + awardPoints(game, house, award), 0);
  return { rating, forests, cities, projects: house.projectPoints, milestones, awards, total: rating + forests + cities + house.projectPoints + milestones + awards };
};

/** Houses level on points share a place. */
export const placeOf = (scores: readonly Score[], id: number): number => 1 + scores.filter((score) => score.total > (scores[id]?.total ?? 0)).length;

export const standings = (game: Game): { house: House; score: Score }[] =>
  game.houses.map((house) => ({ house, score: scoreOf(game, house) })).sort((a, b) => b.score.total - a.score.total || b.house.resources.coins - a.house.resources.coins);
