import type { DomainTileState } from "@border-empires/game-domain";
import { findAlliedMusterGroundPath, isAlliedMusterGroundPathIntact, type MusterGroundLookup } from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";

/**
 * Simulation-side view of the shared muster-ground rule
 * (packages/shared/src/muster-allied-ground): a flag may stand on the
 * player's own land, or on an ally's land connected through allied land and
 * the player's own to one of the player's settled tiles or frontier docks.
 */
export const simulationMusterGroundLookup = (
  tiles: ReadonlyMap<string, DomainTileState>,
  actor: { id: string; allies: ReadonlySet<string> }
): MusterGroundLookup => ({
  playerId: actor.id,
  allies: actor.allies,
  landOwnerAt: (x, y) => {
    const tile = tiles.get(simulationTileKey(x, y));
    if (!tile || tile.terrain !== "LAND") return null;
    return tile.ownerId;
  },
  // Only the player's supply terminals anchor the flag (isSupplyTerminal in
  // encirclement.ts): their frontier may itself be supplied by this flag.
  isAnchorAt: (x, y) => {
    const tile = tiles.get(simulationTileKey(x, y));
    return tile?.ownershipState === "SETTLED" || (tile?.ownershipState === "FRONTIER" && Boolean(tile.dockId));
  }
});

/**
 * Witness routes from allied-ground flags back to their owner's land, per
 * tile map (so a test's or a rebuilt world's tiles never share one). The
 * muster tick re-checks every allied-ground flag each second while its owner
 * watches it; a full walk can cover MUSTER_ALLIED_GROUND_MAX_TILES tiles, so
 * a route that still holds is re-validated in O(route length) instead. A
 * route only ever proves connection, so a stale entry costs a fresh walk,
 * never a wrong answer. Keyed by flag owner and tile, one entry per allied-
 * ground flag; capped below in case flags churn faster than they are re-checked.
 */
const witnessRoutesByTiles = new WeakMap<ReadonlyMap<string, DomainTileState>, Map<string, number[]>>();
export const MUSTER_GROUND_WITNESS_CACHE_MAX = 4_096;

const witnessRoutesFor = (tiles: ReadonlyMap<string, DomainTileState>): Map<string, number[]> => {
  let routes = witnessRoutesByTiles.get(tiles);
  if (!routes) {
    routes = new Map();
    witnessRoutesByTiles.set(tiles, routes);
  }
  return routes;
};

/** Entries in the witness-route cache for `tiles` (a gauge for tests and diagnostics). */
export const musterGroundWitnessCacheSize = (tiles: ReadonlyMap<string, DomainTileState>): number =>
  witnessRoutesByTiles.get(tiles)?.size ?? 0;

/** True when `actor` may raise or keep a muster flag on `tile`. */
export const isSimulationMusterGround = (
  tiles: ReadonlyMap<string, DomainTileState>,
  actor: { id: string; allies: ReadonlySet<string> },
  tile: DomainTileState
): boolean => {
  if (tile.terrain !== "LAND" || !tile.ownerId) return false;
  if (tile.ownerId === actor.id) return true;
  const lookup = simulationMusterGroundLookup(tiles, actor);
  const routes = witnessRoutesFor(tiles);
  const cacheKey = `${actor.id}|${simulationTileKey(tile.x, tile.y)}`;
  const cached = routes.get(cacheKey);
  if (cached && isAlliedMusterGroundPathIntact(cached, lookup)) return true;
  const route = findAlliedMusterGroundPath(tile.x, tile.y, lookup);
  if (!route) {
    routes.delete(cacheKey);
    return false;
  }
  if (!cached && routes.size >= MUSTER_GROUND_WITNESS_CACHE_MAX) {
    console.warn(JSON.stringify({ event: "muster_ground_witness_cache_reset", size: routes.size }));
    routes.clear();
  }
  routes.set(cacheKey, route);
  return true;
};
