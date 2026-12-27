// What a House has on the map, counted. Scores, awards, breakthroughs and legacies all count the same way.
import { neighbours } from "./hex.js";
import type { Game, House } from "./types.js";

export const owned = (game: Game, house: House): number[] => game.hexes.map((_, i) => i).filter((i) => game.hexes[i]?.owner === house.id);
export const pieces = (game: Game, house: House, kind: string): number[] => owned(game, house).filter((i) => game.hexes[i]?.piece?.kind === kind);
export const byTheSea = (game: Game, hex: number): boolean => neighbours(game.grid, hex).some((n) => game.hexes[n]?.terrain === "ocean");
export const coast = (game: Game, house: House): number => owned(game, house).filter((i) => byTheSea(game, i)).length;
export const reefsOf = (game: Game, house: House): number => game.hexes.filter((hex) => hex.reef === house.id).length;
export const wildWoods = (game: Game, house: House): number => pieces(game, house, "forest").filter((i) => game.hexes[i]?.piece?.grown).length;
/** How many of a House's own pieces of one kind touch this hex. */
export const ownBeside = (game: Game, house: House, hex: number, kind: string): number => neighbours(game.grid, hex).filter((n) => game.hexes[n]?.owner === house.id && game.hexes[n]?.piece?.kind === kind).length;

/** The biggest group of one House's forests that touch each other. */
export const largestWood = (game: Game, house: House): number => {
  const left = new Set(pieces(game, house, "forest"));
  let best = 0;
  for (const first of left) {
    const wood = [first];
    left.delete(first);
    for (const hex of wood) for (const n of neighbours(game.grid, hex)) if (left.delete(n)) wood.push(n);
    best = Math.max(best, wood.length);
  }
  return best;
};
