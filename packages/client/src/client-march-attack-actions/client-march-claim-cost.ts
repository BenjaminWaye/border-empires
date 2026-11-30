// What a march costs beyond its commitment, for the Commit march sheet (first-15 r4, pt-predator: manpower fell
// by about 850 after a 438 commit). Two things draw more:
// - every unowned tile the march claims on its way costs the claim price from the manpower pool, and
// - the flag fills to its capacity (a step of the manpower cap, musterFlagCap), not just to the commitment;
//   what it holds above the commitment stays in the flag for the fights on the way.
// The tile count is an estimate along the straight line, as the march walks it (runtime-muster-march.ts);
// fog counts as land to claim, known water and owned ground do not.
import { WORLD_HEIGHT, WORLD_WIDTH, musterCapLevelToFit, musterFlagCap } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

type Point = { x: number; y: number };

const wrap = (value: number, size: number): number => ((value % size) + size) % size;
/** The shorter way round a wrapping axis. */
const delta = (from: number, to: number, size: number): number => {
  const d = wrap(to - from, size);
  return d > size / 2 ? d - size : d;
};

/** Unowned land tiles strictly between the flag and the target on the straight line. */
export const marchClaimTilesOnLine = (state: Pick<ClientState, "tiles">, origin: Point, target: Point, keyFor: (x: number, y: number) => string): number => {
  const dx = delta(origin.x, target.x, WORLD_WIDTH);
  const dy = delta(origin.y, target.y, WORLD_HEIGHT);
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  let count = 0;
  for (let i = 1; i < steps; i += 1) {
    const tile = state.tiles.get(keyFor(wrap(origin.x + Math.round((dx * i) / steps), WORLD_WIDTH), wrap(origin.y + Math.round((dy * i) / steps), WORLD_HEIGHT)));
    if (tile && (tile.ownerId || tile.terrain !== "LAND")) continue;
    count += 1;
  }
  return count;
};

/** " · about 9 tiles to claim on the way: ~99 more manpower", or the per-tile price when no tile is in the way. */
export const marchClaimCostNote = (expandManpowerCost: number | undefined, tilesOnWay: number): string => {
  if (!expandManpowerCost || expandManpowerCost <= 0) return "";
  const each = Math.ceil(expandManpowerCost);
  if (tilesOnWay <= 0) return ` · each tile claimed on the way costs ${each} more manpower`;
  return ` · about ${tilesOnWay} ${tilesOnWay === 1 ? "tile" : "tiles"} to claim on the way: ~${tilesOnWay * each} more manpower (${each} each)`;
};

/** How much the flag fills to for this commitment: its capacity, which can exceed the commitment. */
export const marchFlagFill = (manpowerCap: number, capLevel: number | undefined, commitManpower: number): number =>
  Math.floor(musterFlagCap(manpowerCap, musterCapLevelToFit(manpowerCap, capLevel, commitManpower)));

/** "The flag fills to 544 and keeps what the strike doesn't use for fights on the way", when it fills past the commitment. */
export const marchFlagFillNote = (manpowerCap: number, capLevel: number | undefined, commitManpower: number): string => {
  if (!(manpowerCap > 0)) return "";
  const fill = marchFlagFill(manpowerCap, capLevel, commitManpower);
  return fill > commitManpower ? `The flag fills to ${fill} and keeps what the strike doesn't use for fights on the way.` : "";
};
