import { EXPAND_MANPOWER_COST, WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";

// EXPAND costs the same everywhere, by hand or on a march (owner decision
// 2026-12-31: armies ran out of manpower on empty land before they met an
// enemy). From 2026-12-05 until then each tile beyond EXPAND_COST_FREE_DISTANCE
// from the player's nearest home anchor -- a SETTLED town, AFC or dock of
// their own -- added 5. EXPAND_COST_PER_TILE is that surcharge: 0 turns it
// off, and anything above brings it back on the server, the client and the AI.
// Distance is Chebyshev, wrapped like the world (same metric as reach).
export const EXPAND_COST_FREE_DISTANCE = 3;
export const EXPAND_COST_PER_TILE: number = 0;

export type ExpandPriceAnchor = { readonly x: number; readonly y: number };

const wrappedChebyshev = (ax: number, ay: number, bx: number, by: number): number => {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(Math.min(dx, WORLD_WIDTH - dx), Math.min(dy, WORLD_HEIGHT - dy));
};

/** Tiles from (x, y) to the nearest anchor; Infinity with no anchors. */
export const expandDistanceToNearestAnchor = (x: number, y: number, anchors: Iterable<ExpandPriceAnchor>): number => {
  let best = Number.POSITIVE_INFINITY;
  for (const anchor of anchors) {
    const distance = wrappedChebyshev(x, y, anchor.x, anchor.y);
    if (distance < best) best = distance;
    if (best === 0) break;
  }
  return best;
};

/** The price at `distance` tiles from home. `costMult` scales the whole price (Expansion Doctrine halves it), floored. */
export const expandManpowerCostForDistance = (distance: number, costMult = 1): number => {
  const surcharge = Number.isFinite(distance) ? Math.max(0, distance - EXPAND_COST_FREE_DISTANCE) * EXPAND_COST_PER_TILE : 0;
  return Math.floor((EXPAND_MANPOWER_COST + surcharge) * Math.min(1, Math.max(0, costMult)));
};

/**
 * EXPAND's price for claiming (x, y). With no anchors at all (a House that
 * holds no settled town, AFC or dock) the base price applies: there is no
 * home to measure from, and such a House is rebuilding, not sprawling.
 */
export const expandManpowerCostAt = (
  x: number,
  y: number,
  anchors: Iterable<ExpandPriceAnchor>,
  costMult = 1
): number => expandManpowerCostForDistance(EXPAND_COST_PER_TILE === 0 ? 0 : expandDistanceToNearestAnchor(x, y, anchors), costMult);

/**
 * EXPAND's price for one claim from `from` onto `to`. A claim whose origin is
 * not adjacent to its target is a dock or aether-bridge crossing, priced from
 * where it lands, so it costs the base price (the sim prices it with the
 * landing tile as its only anchor). Without an origin, `to` is priced by its
 * distance from home.
 */
export const expandManpowerCostForClaim = (
  to: { readonly x: number; readonly y: number },
  anchors: Iterable<ExpandPriceAnchor>,
  costMult = 1,
  from?: { readonly x: number; readonly y: number }
): number => {
  if (from && wrappedChebyshev(from.x, from.y, to.x, to.y) > 1) return expandManpowerCostForDistance(0, costMult);
  return expandManpowerCostAt(to.x, to.y, anchors, costMult);
};
