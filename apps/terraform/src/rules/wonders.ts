import { RULES, WONDERS, isWonder, type Project } from "./content.js";
import { neighbours } from "./hex.js";
import { isLate } from "./reach.js";
import type { Game, Hex, House } from "./types.js";

/** What each wonder scores for what touches it. Its site is the whole decision, and what is built around it later still counts. */
const WORTH: Readonly<Record<string, (house: House, around: readonly Hex[]) => number>> = {
  "world-tree": (house, around) => 2 * around.filter(({ owner, piece }) => owner === house.id && piece?.kind === "forest").length,
  "meeting-arch": (_, around) => {
    const met = [around.some(({ piece }) => piece?.kind === "forest"), around.some(({ piece }) => piece?.kind === "city"), around.some(({ piece }) => piece?.kind === "building"), around.some(({ terrain }) => terrain === "ocean")].filter(Boolean).length;
    return 2 * met + (met === 4 ? 2 : 0);
  },
  "sea-crown": (_, around) => 2 * around.filter(({ terrain }) => terrain === "ocean").length
};

export const wonderPoints = (game: Game, house: House): number => game.hexes.reduce((sum, at, hex) => {
  const id = at.owner === house.id ? at.piece?.project : undefined;
  return id && isWonder(id) ? sum + (WORTH[id]?.(house, neighbours(game.grid, hex).flatMap((n) => game.hexes[n] ?? [])) ?? 0) : sum;
}, 0);

/** Only this many of each wonder fit on one planet, so the best ones are a race. */
export const wondersLeft = (game: Game, id: string): number => RULES.wondersEach - game.hexes.filter((at) => at.piece?.project === id).length;

/** The wonders a House may still choose from, once, in the later days. */
export const wondersFor = (game: Game, house: House): readonly string[] =>
  !isLate(game) || house.played.some(({ id }) => isWonder(id)) || game.pending.sealed.some((order) => order.house === house.id && order.project !== undefined && isWonder(order.project)) ? [] : WONDERS.map(({ id }: Project) => id).filter((id) => wondersLeft(game, id) > 0);

/** Every project a House could play today. */
export const playable = (game: Game, house: House): readonly string[] => [...house.hand, ...house.offer, ...wondersFor(game, house)];
