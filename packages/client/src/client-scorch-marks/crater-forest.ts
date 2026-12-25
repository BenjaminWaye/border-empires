import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { ScorchMarkState } from "./client-scorch-marks.js";

// A Worldbreaker crater swallows the trees on the 3x3 it blasted. Both map
// renderers ask here before drawing a forest tile; drawing only, the tile is
// still forest to the rules.

/** The burns, and the tiles this player knows of (a crater is only drawn once its own tile is known). */
export type CraterForestState = ScorchMarkState & { readonly tiles: { has(key: string): boolean } };

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

/** True when (x, y) lies in the 3x3 of a Worldbreaker crater this player can see drawn, so no trees stand on it. */
export const craterClearsForestAt = (state: CraterForestState, x: number, y: number): boolean => {
  if (state.scorchMarks.size === 0) return false;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const key = `${wrap(x + dx, WORLD_WIDTH)},${wrap(y + dy, WORLD_HEIGHT)}`;
      if (state.scorchMarks.get(key)?.source === "crater" && state.tiles.has(key)) return true;
    }
  }
  return false;
};

/**
 * The 2D map's tree filter for one tile: none inside a crater, else whatever
 * `standing` leaves. The crater is only looked up when a tree asks, so tiles
 * without forest cost nothing.
 */
export const treesOutsideCrater = (
  state: CraterForestState,
  x: number,
  y: number,
  standing: ((slot: number) => boolean) | undefined
): ((slot: number) => boolean) | undefined => {
  if (state.scorchMarks.size === 0) return standing;
  let cleared: boolean | undefined;
  return (slot) => !(cleared ??= craterClearsForestAt(state, x, y)) && (standing?.(slot) ?? true);
};

/** Changes when a crater comes into view or is cleared: the 3D map builds its trees in the terrain rebuild, so it must rebuild then. */
export const craterForestKey = (state: CraterForestState): string => {
  const craters: string[] = [];
  for (const [key, mark] of state.scorchMarks) if (mark.source === "crater" && state.tiles.has(key)) craters.push(key);
  return craters.sort().join(";");
};
