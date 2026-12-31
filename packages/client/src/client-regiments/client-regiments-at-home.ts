// Where regiments wait, for the town plates: a trained regiment showed only inside its town's own menu, so players who
// raised one saw nothing of it on the map (six-player playtest 2026-12-31, pt-techtree and pt-explorer).
import { clientRegiments } from "./client-regiments-state.js";

/** Regiments standing in each home, by tile key; the ones training, marching or on a flag are not there. */
export const regimentsAtHomeByTile = (): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>();
  for (const regiment of clientRegiments()?.regiments ?? []) {
    if (regiment.status !== "STATIONED") continue;
    const key = `${regiment.homeX},${regiment.homeY}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
};
