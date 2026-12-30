// What manpower can still buy beyond a town's own plots: a Relay Beacon, open land in reach, and held deposits and
// docks without a garrison. The orb's button knew only town plots, so it lit up gold "I'm done" over a full pool
// (owner, 2026-12-29).
import { RELAY_BEACON_FREE_FOOD_SLOT_COUNT, landmarkConstructionBlocker } from "@border-empires/shared";
import { expandManpowerCostForTarget } from "../client-expand-price/client-expand-price.js";
import { resolveMyReachCached } from "../client-reach-authoritative/client-reach-authoritative.js";
import { hasFreeResourceSlotsForRelayBeacon } from "../client-relay-beacon-food-slot/client-relay-beacon-food-slot.js";
import { isRelayBeaconPlacementTarget, relayBeaconPlacementCost } from "../client-relay-beacon-placement/client-relay-beacon-placement.js";
import { bestRelayBeaconSites } from "../client-relay-beacon-site/client-relay-beacon-site.js";
import type { ClientState } from "../client-state/client-state.js";
import { garrisonPlannedTileKeys } from "../client-town-growth/client-town-growth.js";
import type { Tile } from "../client-types.js";

export type OpenLand = {
  /** Unclaimed tiles in reach the pool can claim and garrison. */
  expand: number;
  /** A deposit or dock already held, in reach, that a garrison would start producing. */
  site?: { x: number; y: number; name: string } | undefined;
};

type OpenLandState = Parameters<typeof resolveMyReachCached>[0] & Parameters<typeof garrisonPlannedTileKeys>[0] &
  Pick<ClientState, "me" | "tiles" | "manpower" | "settleManpowerCost" | "expandPriceAnchors" | "expandDistanceCostMult" | "actionQueue">;

const siteName = (tile: Tile): string | undefined =>
  tile.dockId ? "dock" : tile.resource === "FARM" ? "grain" : tile.resource === "GEMS" ? "crystal" : tile.resource?.toLowerCase().replace(/_/g, " ");

/** Walks the reach set, not every known tile. */
export const openLandForState = (state: OpenLandState): OpenLand => {
  if (state.manpower < state.settleManpowerCost) return { expand: 0 };
  const planned = garrisonPlannedTileKeys(state);
  const claiming = new Set(state.actionQueue.map((entry) => `${entry.x},${entry.y}`));
  let expand = 0;
  let site: OpenLand["site"];
  for (const key of resolveMyReachCached(state)) {
    const tile = state.tiles.get(key);
    if (!tile || tile.fogged || tile.terrain !== "LAND" || tile.optimisticPending || claiming.has(key)) continue;
    if (!tile.ownerId) {
      if (tile.reachOwnerId && tile.reachOwnerId !== state.me) continue;
      if (state.manpower >= expandManpowerCostForTarget(state, tile) + state.settleManpowerCost) expand += 1;
    } else if (!site && tile.ownerId === state.me && tile.ownershipState === "FRONTIER" && !tile.town && !planned.has(key)) {
      const name = siteName(tile);
      if (name) site = { x: tile.x, y: tile.y, name };
    }
  }
  return { expand, site };
};

/**
 * The manpower a Relay Beacon that adds reach would take now, or undefined when none can be built. The first
 * RELAY_BEACON_FREE_FOOD_SLOT_COUNT need no FOOD slot. Scores up to 400 sites: ask for it seldom.
 */
export const beaconManpowerForState = (state: ClientState): number | undefined => {
  if (!hasFreeResourceSlotsForRelayBeacon(state)) return undefined;
  const costs = bestRelayBeaconSites(state.tiles, state.me, { reach: resolveMyReachCached(state), limit: RELAY_BEACON_FREE_FOOD_SLOT_COUNT }).flatMap((site) => {
    const tile = state.tiles.get(`${site.x},${site.y}`);
    if (!tile || !isRelayBeaconPlacementTarget(state, tile) || landmarkConstructionBlocker(state.tiles, tile.x, tile.y)) return [];
    const { manpower, gold } = relayBeaconPlacementCost(state, tile);
    return gold <= state.gold ? [manpower] : [];
  });
  // Placement opens on the best site, so that one's price is the one to be able to pay.
  const cost = costs[0];
  return cost !== undefined && cost <= state.manpower ? cost : undefined;
};
