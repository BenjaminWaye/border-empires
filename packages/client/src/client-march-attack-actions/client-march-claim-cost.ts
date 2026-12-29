// What a march costs beyond its commitment, for the Commit march sheet (first-15 r4, pt-predator: manpower fell
// by about 850 after a 438 commit). Two things draw more:
// - every unowned tile the march claims on its way costs that tile's claim price (distance from home) from the
//   manpower pool, and
// - the flag fills to its capacity (a step of the manpower cap, musterFlagCap), not just to the commitment;
//   what it holds above the commitment stays in the flag for the fights on the way.
// The tile count is an estimate along the straight line, as the march walks it (runtime-muster-march.ts);
// fog counts as land to claim unless the season's seeded terrain says it is sea; known water and owned ground do not.
import { WORLD_HEIGHT, WORLD_WIDTH, isSeaTerrain, musterCapLevelToFit, musterFlagCap, terrainAt, worldSeedWasSet } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

type Point = { x: number; y: number };

const wrap = (value: number, size: number): number => ((value % size) + size) % size;
/** The shorter way round a wrapping axis. */
const delta = (from: number, to: number, size: number): number => {
  const d = wrap(to - from, size);
  return d > size / 2 ? d - size : d;
};

/**
 * Unowned land the march claims between the flag and the target: one tile a step along the straight line,
 * as the march claims it (planMarchRoute's path, muster-march-route-plan.ts).
 */
export const marchClaimTilesOnRoute = (state: Pick<ClientState, "tiles">, origin: Point, target: Point, keyFor: (x: number, y: number) => string): Point[] => {
  const dx = delta(origin.x, target.x, WORLD_WIDTH);
  const dy = delta(origin.y, target.y, WORLD_HEIGHT);
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  const claims: Point[] = [];
  const seeded = worldSeedWasSet();
  for (let i = 1; i < steps; i += 1) {
    const x = wrap(origin.x + Math.round((dx * i) / steps), WORLD_WIDTH);
    const y = wrap(origin.y + Math.round((dy * i) / steps), WORLD_HEIGHT);
    const tile = state.tiles.get(keyFor(x, y));
    if (tile && (tile.ownerId || tile.terrain !== "LAND")) continue;
    // Unscouted sea on the line is not a claim (the march walks round it): pricing it raised the pool need and
    // the Integrity estimate for a march with a route round a bay (review of #3361).
    if (!tile && seeded && isSeaTerrain(terrainAt(x, y))) continue;
    claims.push({ x, y });
  }
  return claims;
};

/**
 * " · about 9 tiles to claim on the way: ~140 more manpower (10–25 each)". `claimPrices` is each claim tile's own
 * price (distance from home, client-expand-price.ts); with no tile in the way, `noClaimPrice` (if any) is quoted
 * as the price of a claim the march still makes.
 */
export const marchClaimCostNote = (claimPrices: readonly number[], noClaimPrice?: number): string => {
  if (claimPrices.length === 0) {
    return noClaimPrice && noClaimPrice > 0 ? ` · each tile claimed on the way costs ${Math.ceil(noClaimPrice)} more manpower` : "";
  }
  const prices = claimPrices.map((price) => Math.ceil(price));
  const total = prices.reduce((sum, price) => sum + price, 0);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const each = low === high ? `${low} each` : `${low}–${high} each`;
  const count = prices.length;
  return ` · about ${count} ${count === 1 ? "tile" : "tiles"} to claim on the way: ~${total} more manpower (${each})`;
};

/** How much the flag fills to for this commitment: its capacity, which can exceed the commitment. */
export const marchFlagFill = (manpowerCap: number, capLevel: number | undefined, commitManpower: number): number =>
  Math.floor(musterFlagCap(manpowerCap, musterCapLevelToFit(manpowerCap, capLevel, commitManpower)));

/** "The flag fills to 544 and keeps what the strike doesn't use for fights on the way", when it fills past the commitment. */
export const marchFlagFillNote = (manpowerCap: number, capLevel: number | undefined, commitManpower: number): string => {
  if (!(manpowerCap > 0)) return "";
  const fill = marchFlagFill(manpowerCap, capLevel, commitManpower);
  return fill > commitManpower ? `The flag fills to ${fill} and keeps what the strike doesn't use for fights and claims on the way.` : "";
};
