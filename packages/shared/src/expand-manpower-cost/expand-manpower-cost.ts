import { EXPAND_MANPOWER_COST, WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";

// EXPAND's manpower price grows with how far the claimed tile lies from the
// player's nearest home anchor -- a SETTLED town, AFC or dock of their own
// (Relay Beacons do not count; owner decision 2026-12-05). Up to
// EXPAND_COST_FREE_DISTANCE tiles out (a town's reach radius) a claim costs
// the base price; each tile further adds EXPAND_COST_PER_TILE, so reaching
// far from home is what gets expensive, not the size of the empire.
// Distance is Chebyshev, wrapped like the world (same metric as reach).
export const EXPAND_COST_FREE_DISTANCE = 3;
export const EXPAND_COST_PER_TILE = 5;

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

/**
 * The price at `distance` tiles from home. `perTileMult` scales only the
 * distance surcharge (Expansion Doctrine halves it), floored.
 */
export const expandManpowerCostForDistance = (distance: number, perTileMult = 1): number => {
  if (!Number.isFinite(distance) || distance <= EXPAND_COST_FREE_DISTANCE) return EXPAND_MANPOWER_COST;
  const mult = Math.min(1, Math.max(0, perTileMult));
  return EXPAND_MANPOWER_COST + Math.floor((distance - EXPAND_COST_FREE_DISTANCE) * EXPAND_COST_PER_TILE * mult);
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
  perTileMult = 1
): number => {
  const distance = expandDistanceToNearestAnchor(x, y, anchors);
  return Number.isFinite(distance) ? expandManpowerCostForDistance(distance, perTileMult) : EXPAND_MANPOWER_COST;
};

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
  perTileMult = 1,
  from?: { readonly x: number; readonly y: number }
): number => {
  if (from && wrappedChebyshev(from.x, from.y, to.x, to.y) > 1) return EXPAND_MANPOWER_COST;
  return expandManpowerCostAt(to.x, to.y, anchors, perTileMult);
};
