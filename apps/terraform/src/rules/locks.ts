import { projectOf, type Project } from "./content.js";
import type { Game, House, Meter } from "./types.js";

export type Lock = { readonly meter: Meter; /** The share of the meter it opens at. */ readonly at: number; /** Steps still missing. */ readonly steps: number };

const missing = (game: Game, meter: Meter, at: number, now: number): number => Math.max(0, Math.ceil(at * game.goals[meter] - now - 1e-9));

/** What still keeps a project from being played: the meter that has furthest to go. */
export const lockOf = (game: Game, project: Project): Lock | undefined =>
  (Object.entries(project.needs ?? {}) as [Meter, number][]).map(([meter, at]) => ({ meter, at, steps: missing(game, meter, at, game.meters[meter]) })).filter(({ steps }) => steps > 0).sort((a, b) => b.steps - a.steps)[0];

/** Saved projects that last night's change to the planet has opened. */
export const justOpened = (game: Game, house: House): readonly { readonly project: Project; readonly meter: Meter; readonly at: number }[] => house.hand.flatMap((id) => {
  const project = projectOf(id);
  if (lockOf(game, project)) return [];
  const [was] = (Object.entries(project.needs ?? {}) as [Meter, number][]).filter(([meter, at]) => missing(game, meter, at, game.metersBefore[meter]) > 0);
  return was ? [{ project, meter: was[0], at: was[1] }] : [];
});
