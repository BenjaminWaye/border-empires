import type { Kind } from "./records.js";

/** What a contest is worth to a player's standing across contests, best place first. Finishing always earns something. */
const BY_PLACE = [100, 75, 60, 50, 40, 30, 25, 20];
const TITLES: readonly (readonly [number, string])[] = [[0, "Settler"], [60, "Surveyor"], [150, "Pioneer"], [300, "Planet engineer"], [520, "Warden"], [800, "Architect of seas"], [1200, "World-maker"], [1800, "Legend of eight worlds"]];

export const renownFor = (place: number, kind: Kind): number => Math.round((BY_PLACE[place - 1] ?? 20) * (kind.ruthless ? 1.5 : kind.gentle ? 0.75 : 1) * (kind.quick ? 0.7 : kind.short ? 1 : 1.25));

export type Standing = { readonly title: string; readonly next?: { readonly title: string; readonly left: number }; /** How far between this title and the next, 0 to 1. */ readonly part: number };
export const titleFor = (renown: number): Standing => {
  const at = TITLES.reduce((found, [from], i) => (renown >= from ? i : found), 0);
  const [from, title] = TITLES[at] ?? [0, "Settler"];
  const next = TITLES[at + 1];
  return next ? { title, next: { title: next[1], left: next[0] - renown }, part: (renown - from) / (next[0] - from) } : { title, part: 1 };
};
