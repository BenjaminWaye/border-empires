import { RULES } from "./content.js";
import { neighbours } from "./hex.js";
import type { Game, House } from "./types.js";

const owned = (game: Game, house: House): number[] => game.hexes.map((_, i) => i).filter((i) => game.hexes[i]?.owner === house.id);
const pieces = (game: Game, house: House, kind: string): number[] => owned(game, house).filter((i) => game.hexes[i]?.piece?.kind === kind);
const coast = (game: Game, house: House): number => owned(game, house).filter((i) => neighbours(game.grid, i).some((n) => game.hexes[n]?.terrain === "ocean")).length;

export type Goal = { readonly id: string; readonly name: string; readonly text: string; readonly target: number; readonly progress: (game: Game, house: House) => number };

/** Five points for the first House to get there, or for each House that does so on the same day. */
export const MILESTONES: readonly Goal[] = [
  { id: "founder", name: "Founder", text: "Own 3 cities", target: 3, progress: (game, house) => pieces(game, house, "city").length },
  { id: "forester", name: "Forester", text: "Own 5 forests", target: 5, progress: (game, house) => pieces(game, house, "forest").length },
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

export type Score = { readonly rating: number; readonly forests: number; readonly cities: number; readonly projects: number; readonly milestones: number; readonly awards: number; readonly total: number };

export const scoreOf = (game: Game, house: House): Score => {
  const rating = house.rating;
  const forests = pieces(game, house, "forest").length;
  const cities = pieces(game, house, "city").reduce((sum, city) => sum + neighbours(game.grid, city).filter((n) => game.hexes[n]?.piece?.kind === "forest").length, 0);
  const milestones = Object.values(game.milestones).filter((houses) => houses.includes(house.id)).length * RULES.milestonePoints;
  const awards = AWARDS.reduce((sum, award) => sum + awardPoints(game, house, award), 0);
  return { rating, forests, cities, projects: house.projectPoints, milestones, awards, total: rating + forests + cities + house.projectPoints + milestones + awards };
};

export const standings = (game: Game): { house: House; score: Score }[] =>
  game.houses.map((house) => ({ house, score: scoreOf(game, house) })).sort((a, b) => b.score.total - a.score.total || b.house.resources.coins - a.house.resources.coins);
