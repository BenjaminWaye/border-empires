import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { ScorchMarkState } from "./client-scorch-marks.js";

// A Worldbreaker crater swallows the trees on the 3x3 it blasted. Both map
// renderers ask here before drawing a forest tile; drawing only, the tile is
// still forest to the rules.

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

/** True when (x, y) lies in the 3x3 of a Worldbreaker crater, so no trees stand on it. */
export const craterClearsForestAt = (state: ScorchMarkState, x: number, y: number): boolean => {
  if (state.scorchMarks.size === 0) return false;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (state.scorchMarks.get(`${wrap(x + dx, WORLD_WIDTH)},${wrap(y + dy, WORLD_HEIGHT)}`)?.source === "crater") return true;
    }
  }
  return false;
};

/** Changes when a crater appears or is cleared: the 3D map builds its trees in the terrain rebuild, so it must rebuild then. */
export const craterForestKey = (state: ScorchMarkState): string => {
  const craters: string[] = [];
  for (const [key, mark] of state.scorchMarks) if (mark.source === "crater") craters.push(key);
  return craters.sort().join(";");
};
