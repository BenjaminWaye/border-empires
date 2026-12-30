// What a march costs beyond its commitment, for the Commit march sheet (first-15 r4, pt-predator: manpower fell
// by about 850 after a 438 commit). Two things draw more:
// - every unowned tile the march claims on its way costs that tile's claim price (distance from home) from the
//   manpower pool, and
// - the flag fills to its capacity (a step of the manpower cap, musterFlagCap), not just to the commitment;
//   what it holds above the commitment stays in the flag for the fights on the way.
// The tile count follows the land route the march takes (marchRoutePath), the straight line when there is none;
// fog counts as land to claim unless the season's seeded terrain says it is sea; known water and owned ground do not.
import { FRONTIER_ATTACK_MUSTER_COST, WORLD_HEIGHT, WORLD_WIDTH, isSeaTerrain, musterCapLevelToFit, musterFlagCap, terrainAt, worldSeedWasSet } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { marchRoutePath, type MarchRouteState } from "./client-march-route.js";

type Point = { x: number; y: number };

const wrap = (value: number, size: number): number => ((value % size) + size) % size;
/** The shorter way round a wrapping axis. */
const delta = (from: number, to: number, size: number): number => {
  const d = wrap(to - from, size);
  return d > size / 2 ? d - size : d;
};

/** The ruler-straight line, for a target no known land route reaches. */
const straightLine = (origin: Point, target: Point): Point[] => {
  const dx = delta(origin.x, target.x, WORLD_WIDTH);
  const dy = delta(origin.y, target.y, WORLD_HEIGHT);
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  return Array.from({ length: steps }, (_, i) => ({
    x: wrap(origin.x + Math.round((dx * (i + 1)) / steps), WORLD_WIDTH),
    y: wrap(origin.y + Math.round((dy * (i + 1)) / steps), WORLD_HEIGHT)
  }));
};

/**
 * Unowned land the march claims on its way, an unowned target included: one tile a step along its route,
 * round mountains and water, as the march claims it (planMarchRoute's path, muster-march-route-plan.ts).
 */
export const marchClaimTilesOnRoute = (state: Pick<ClientState, "tiles"> & Partial<MarchRouteState>, origin: Point, target: Point, keyFor: (x: number, y: number) => string): Point[] => {
  const claims: Point[] = [];
  const seeded = worldSeedWasSet();
  const route = marchRoutePath({ me: state.me ?? "", tiles: state.tiles, dockPairs: state.dockPairs ?? [], activeAetherBridges: state.activeAetherBridges ?? [] }, origin, target);
  for (const { x, y } of route ?? straightLine(origin, target)) {
    const tile = state.tiles.get(keyFor(x, y));
    if (tile && (tile.ownerId || tile.terrain !== "LAND")) continue;
    // Unscouted sea on the line is not a claim (the march walks round it): pricing it raised the pool need and
    // the Integrity estimate for a march with a route round a bay (review of #3361).
    if (!tile && seeded && isSeaTerrain(terrainAt(x, y))) continue;
    claims.push({ x, y });
  }
  return claims;
};

/** Your tiles a march wants beside an enemy town or building before it strikes (sim MARCH_SIEGE_ATTACK_VECTORS). */
const FOOTHOLD_TILES = 2;

/**
 * The route's claims, and the second tile a march takes beside an enemy town or building before it strikes. Left out,
 * a march on a town cost more than its sheet said (six-player playtest 2026-12-29, pt-predator).
 */
export const marchClaimTiles = (state: Pick<ClientState, "tiles"> & Partial<MarchRouteState>, origin: Point, target: Point, keyFor: (x: number, y: number) => string): Point[] => {
  const claims = marchClaimTilesOnRoute(state, origin, target, keyFor);
  const goal = state.tiles.get(keyFor(target.x, target.y));
  if (!goal?.ownerId || goal.ownerId === state.me) return claims;
  if (!(goal.town || goal.fort || goal.observatory || goal.siegeBattery || goal.afc || goal.economicStructure)) return claims;
  const claimed = new Set(claims.map(({ x, y }) => keyFor(x, y)));
  let footholds = 0;
  let open: Point | undefined;
  for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
    if (dx === 0 && dy === 0) continue;
    const point = { x: wrap(target.x + dx, WORLD_WIDTH), y: wrap(target.y + dy, WORLD_HEIGHT) };
    const key = keyFor(point.x, point.y);
    const tile = state.tiles.get(key);
    if (claimed.has(key) || (tile?.terrain === "LAND" && tile.ownerId !== undefined && tile.ownerId === state.me)) footholds += 1;
    else if (tile?.terrain === "LAND" && !tile.ownerId) open ??= point;
  }
  return footholds < FOOTHOLD_TILES && open ? [...claims, open] : claims;
};

/**
 * What a rival's open land on the way can wear off the regiments: a march fights one tile either side of its route too
 * (sim MARCH_PATH_BAND_RADIUS), and every such tile takes FRONTIER_ATTACK_MUSTER_COST. An upper bound: tiles beside
 * the route are skipped when the way ahead is clear. The sheet priced only unowned land, one tile wide, so a plan of
 * "110 MP" took the regiments from 400 to 220 and the pool refilled them (six-player playtest 2026-12-31, pt-warlord).
 */
export const marchRivalLandWear = (state: Pick<ClientState, "tiles"> & Partial<MarchRouteState & Pick<ClientState, "allies">>, origin: Point, target: Point, keyFor: (x: number, y: number) => string): number => {
  const route = marchRoutePath({ me: state.me ?? "", tiles: state.tiles, dockPairs: state.dockPairs ?? [], activeAetherBridges: state.activeAetherBridges ?? [] }, origin, target);
  const open = new Set<string>();
  for (const { x, y } of route ?? []) {
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
      const key = keyFor(wrap(x + dx, WORLD_WIDTH), wrap(y + dy, WORLD_HEIGHT));
      const tile = state.tiles.get(key);
      if (tile?.terrain === "LAND" && tile.ownershipState === "FRONTIER" && tile.ownerId && tile.ownerId !== state.me && !state.allies?.includes(tile.ownerId)) open.add(key);
    }
  }
  open.delete(keyFor(target.x, target.y));
  return open.size * FRONTIER_ATTACK_MUSTER_COST;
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
