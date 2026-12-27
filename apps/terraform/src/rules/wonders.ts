import { WONDERS, isWonder, type Project } from "./content.js";
import { neighbours } from "./hex.js";
import { isLate } from "./reach.js";
import type { Game, Hex, House } from "./types.js";

/** What each wonder scores for what touches it. Its site is the whole decision, and what is built around it later still counts. */
const WORTH: Readonly<Record<string, (house: House, around: readonly Hex[]) => number>> = {
  "world-tree": (house, around) => 2 * around.filter(({ owner, piece }) => owner === house.id && piece?.kind === "forest").length,
  "meeting-arch": (_, around) => 3 * [around.some(({ piece }) => piece?.kind === "forest"), around.some(({ piece }) => piece?.kind === "city"), around.some(({ piece }) => piece?.kind === "building"), around.some(({ terrain }) => terrain === "ocean")].filter(Boolean).length,
  "sea-crown": (_, around) => 2 * around.filter(({ terrain }) => terrain === "ocean").length
};

export const wonderPoints = (game: Game, house: House): number => game.hexes.reduce((sum, at, hex) => {
  const id = at.owner === house.id ? at.piece?.project : undefined;
  return id && isWonder(id) ? sum + (WORTH[id]?.(house, neighbours(game.grid, hex).flatMap((n) => game.hexes[n] ?? [])) ?? 0) : sum;
}, 0);

/** The wonders a House may still choose from: any one of the three, once, in the later days. */
export const wondersFor = (game: Game, house: House): readonly string[] =>
  !isLate(game) || house.played.some(({ id }) => isWonder(id)) || game.pending.sealed.some((order) => order.house === house.id && order.project !== undefined && isWonder(order.project)) ? [] : WONDERS.map(({ id }: Project) => id);

/** Every project a House could play today. */
export const playable = (game: Game, house: House): readonly string[] => [...house.hand, ...house.offer, ...wondersFor(game, house)];
