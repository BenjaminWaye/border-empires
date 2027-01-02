// Neutral-tile ("!tile.ownerId") action list, extracted verbatim out of
// menuActionsForSingleTile (client-tile-action-logic.ts) purely to keep that
// file's line count from growing past the repo's 500-line new-growth cap
// (AGENTS.md) -- no logic changes here, just a code move.
import { callDownAfcActionForTile } from "../client-afc-call-down/client-afc-call-down.js";
import {
  FRONTIER_CLAIM_COST,
  RELAY_BEACON_VISION_BONUS,
  SETTLE_COST
} from "@border-empires/shared";
import { canAffordCost, frontierClaimCostLabelForTile } from "../client-constants.js";
import { settleDurationMsForState } from "../client-queue-logic/client-queue-logic.js";
import { hasFreeResourceSlotsForRelayBeacon, missingRelayBeaconSlotReason } from "../client-relay-beacon-food-slot/client-relay-beacon-food-slot.js";
import { buildTimeLabel, relayBeaconBuildDurationMsForState, relayBeaconManpowerCostForState } from "../client-relay-beacon-build-time/client-relay-beacon-build-time.js";
import { expandManpowerCostForTarget } from "../client-expand-price/client-expand-price.js";
import { authoritativeIsInReach } from "../client-reach-authoritative/client-reach-authoritative.js";
import { relayBeaconTowardAction } from "../client-relay-beacon-toward/client-relay-beacon-toward.js";
import { townGarrisonFood } from "../client-town-food-demand/client-town-garrison-food.js";
import { planWaypoint } from "../client-waypoint-planner/client-waypoint-planner.js";
import { formatWaypointSummary } from "../client-waypoint-menu-actions/client-waypoint-menu-actions.js";
import type { WaypointPlan } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import {
  tileActionAvailability,
  type TileActionLogicDeps
} from "./client-tile-action-logic.js";

// "Expand To" claims any tile in the world -- if it's already adjacent
// that's a direct EXPAND; otherwise it walks there first via the exact
// same multi-step waypoint chain Add Waypoint used to offer as a SEPARATE
// button for this case (client-action-flow.ts dispatches "settle_land" on
// a non-adjacent target straight into handleWaypointAction). One button
// that does the right thing regardless of distance, instead of two
// buttons the player has to separately notice for near vs. far reach
// ground. EXPAND is no longer reach-gated server-side, so this now always
// shows -- an out-of-reach target still shows, using the same
// waypoint-plan path as an in-reach one, and stays disabled only for the
// usual cost/affordability reasons.
// Labeled "Expand To" rather than "Settle Land" -- this claims neutral
// ground (an EXPAND, possibly via a waypoint chain), it doesn't settle
// it; "Settle Land" is reserved for the real settle action on a tile
// already owned as FRONTIER (further below), which is a genuinely
// different action (pays SETTLE_COST, converts FRONTIER -> SETTLED).
//
// Shared by neutralTileActions (a live, fully-known neutral tile) and
// foggedTileActions (a fogged/unexplored tile, only remembered or guessed
// terrain) -- both offer the identical claim action on whatever LAND
// target the player can currently click.
// Narrowed to just the two fields this actually uses (rather than the full
// ~30-field TileActionLogicDeps) so callers with a much smaller deps object
// -- e.g. openUnexploredTileActionMenu's UnexploredTileMenuDeps -- can call
// this directly without fabricating the rest of that interface.
export const NO_WAY_BY_LAND = "No way there by land";
/** The route search gave up before it reached the tile (far off, or walled in): no row at all left the player guessing (fast playtest run 12, pt-warlord). */
export const NO_WAY_FOUND = "No way found from your land";

/**
 * Why a route can't be paid. One that costs more than the pool can ever hold says how long the way is: a town just
 * across a channel read "Need 10000 manpower", with nothing about the walk around it (fast playtest run 11, pt-explorer).
 */
export const routeManpowerReason = (plan: Pick<WaypointPlan, "steps" | "totalManpower">, manpowerCap: number): string => {
  if (manpowerCap <= 0 || plan.totalManpower <= manpowerCap) return `Need ${plan.totalManpower} manpower`;
  const way = plan.steps.some((step) => step.viaDock) ? "" : " by land";
  return `${plan.steps.length} tiles${way} · needs ${plan.totalManpower.toLocaleString("en-US")} manpower`;
};

/**
 * "2 food short · " before the price of an unclaimed town: garrisoned automatically a minute after it was claimed, it
 * went hungry with no manpower left to feed it, and its card had said "80 manpower" (six-player playtest 2027-01-02,
 * pt-grandparent). First in the line: its end is cut off on a phone.
 */
const townFoodNote = (state: ClientState, tile: Tile): string => {
  const food = tile.town ? townGarrisonFood(state, tile.town.populationTier) : undefined;
  return food && food.short > 0 ? `${food.short} food short · ` : "";
};

export const expandToAction = (
  state: ClientState,
  tile: Tile,
  deps: Pick<TileActionLogicDeps, "pickOriginForTarget" | "keyFor">
): TileActionDef | undefined => {
  // A tile already targeted by a queued (or active) waypoint gets that
  // waypoint's own "Cancel Waypoint" control instead (injectWaypointActions,
  // client-waypoint-menu-actions.ts) -- offering this action alongside it
  // would let a second click stack a duplicate waypoint toward the same
  // target, since setWaypointForSelected has no de-dup check of its own.
  if (state.waypoint.some((entry) => entry.target.x === tile.x && entry.target.y === tile.y)) return undefined;
  // The "settle_land" handler (client-action-flow.ts) reads its target via
  // state.tiles.get(selectedKey) -- for a placeholder tile (fogged with no
  // locally-cached data, or unexplored) that lookup comes back undefined,
  // so "settle_land" would silently no-op instead of queuing anything.
  // "expand_here" instead dispatches through handleWaypointAction, which
  // works purely off coordinates (setWaypointForSelected calls planWaypoint
  // directly, no Tile object required) -- correct for both the 1-step-
  // adjacent and multi-hop-chain cases alike, just via a different id.
  const hasLocalData = state.tiles.has(deps.keyFor(tile.x, tile.y));
  const id = hasLocalData ? "settle_land" : "expand_here";
  const origin = deps.pickOriginForTarget(tile.x, tile.y, false);
  const isInReach = authoritativeIsInReach(state, deps.keyFor);
  const targetInReach = isInReach(tile.x, tile.y);
  if (origin && targetInReach) {
    const expandCost = expandManpowerCostForTarget(state, tile, origin);
    return {
      id,
      label: "Expand To",
      ...tileActionAvailability(
        state.gold >= FRONTIER_CLAIM_COST && state.manpower >= expandCost,
        state.manpower < expandCost ? `Need ${expandCost} manpower` : `Need ${FRONTIER_CLAIM_COST} coin`,
        `${townFoodNote(state, tile)}${frontierClaimCostLabelForTile(tile.x, tile.y, expandCost)}`
      )
    };
  }
  const plan = planWaypoint({ x: tile.x, y: tile.y }, { state, keyFor: deps.keyFor, isInReach });
  // Nothing leads there: say so, instead of a price for a road over water that isn't there (fast playtest run 6, pt-explorer).
  if (plan.blockReason === "NO_PATH" && !plan.searchCapped) return { id, label: "Expand To", disabled: true, disabledReason: NO_WAY_BY_LAND };
  if (plan.searchCapped) return { id, label: "Expand To", disabled: true, disabledReason: NO_WAY_FOUND };
  if (!plan.reachable) return undefined;
  return {
    id,
    label: "Expand To",
    ...tileActionAvailability(
      canAffordCost(state.gold, plan.totalGold) && state.manpower >= plan.totalManpower,
      state.manpower < plan.totalManpower ? routeManpowerReason(plan, state.manpowerCap) : `Need ${plan.totalGold} coin`,
      `${townFoodNote(state, tile)}${formatWaypointSummary(plan)}`
    )
  };
};

// A fogged or unexplored LAND tile only ever gets the one action safe to
// offer without live server data: claiming it. Building, attacking, and
// settling all need accurate current tile.resource/tile.town/tile.ownerId
// etc, which a fogged/unexplored tile doesn't reliably have -- see the
// fog-of-war design note on shouldSendTileDetailRequest
// (client-action-flow.ts): a live REQUEST_TILE_DETAIL is never sent for one
// of these tiles by design, so this menu has to work from terrain alone.
// A known owner (fogged, last-witnessed as someone else's) also returns no
// actions here -- that's an attack target, offered separately as March Attack
// rows (injectMarchAttackActions, client-march-attack-actions.ts), not this
// claim action.
export const foggedTileActions = (state: ClientState, tile: Tile, deps: TileActionLogicDeps): TileActionDef[] => {
  if (tile.terrain !== "LAND" || tile.ownerId) return [];
  const action = expandToAction(state, tile, deps);
  // Only beside Expand To: a fogged tile with no path from your land offers nothing.
  const toward = action && action.disabledReason !== NO_WAY_BY_LAND ? relayBeaconTowardAction(state, tile) : undefined;
  const callDown = callDownAfcActionForTile(state, tile);
  return [...(action ? [action] : []), ...(toward ? [toward] : []), ...(callDown ? [callDown] : [])];
};

export const neutralTileActions = (
  state: ClientState,
  tile: Tile,
  deps: TileActionLogicDeps,
  helpers: {
    retortRecastActions: () => TileActionDef[];
    crystalCoreActions: () => TileActionDef[];
    createMountainAction: () => TileActionDef;
  }
): TileActionDef[] => {
  const targetInReach = authoritativeIsInReach(state, deps.keyFor)(tile.x, tile.y);

  const out: TileActionDef[] = [];
  const expand = expandToAction(state, tile, deps);
  if (expand) out.push(expand);
  // Build Relay Beacon does NOT require adjacency: its handler
  // (client-action-flow.ts, actionId === "build_relay_beacon_frontier")
  // already drives a non-adjacent target over via the same waypoint
  // mechanism "Expand Here" uses, then auto-settles and auto-builds once
  // ownership lands (state.autoSettleTargets/autoBuildTargets) -- that's
  // pre-existing, unrelated to reach, and was never broken. The only real
  // gate here is reach itself (an EXPAND landing outside it is rejected
  // server-side regardless of path); "just don't show it" outside reach,
  // same policy as everything below.
  if (targetInReach) {
    const totalExploreGold = FRONTIER_CLAIM_COST + SETTLE_COST; // build cost is 0
    // The beacon's EXPAND is priced at this tile, like any other claim.
    const expandCost = expandManpowerCostForTarget(state, tile);
    const totalExploreManpower = expandCost + state.settleManpowerCost + relayBeaconManpowerCostForState(state);
    const totalExploreMs = settleDurationMsForState(state, tile) + relayBeaconBuildDurationMsForState(state);
    const exploreEnabled =
      canAffordCost(state.gold, totalExploreGold) &&
      state.manpower >= totalExploreManpower &&
      hasFreeResourceSlotsForRelayBeacon(state);
    out.push({
      id: "build_relay_beacon_frontier" as TileActionDef["id"],
      label: "Build Relay Beacon",
      detail: `Expand your borders • +${RELAY_BEACON_VISION_BONUS} vision`,
      ...tileActionAvailability(
        exploreEnabled,
        state.manpower < totalExploreManpower
          ? `Need ${totalExploreManpower} manpower (${expandCost} expand + ${state.settleManpowerCost} garrison + ${relayBeaconManpowerCostForState(state)} build)`
          : !canAffordCost(state.gold, totalExploreGold)
            ? `Need ${totalExploreGold} coin`
            : (missingRelayBeaconSlotReason(state) ?? "Unavailable"),
        `${totalExploreGold > 0 ? `${totalExploreGold} coin, ` : ""}${totalExploreManpower} m.p. (${expandCost} expand + ${state.settleManpowerCost} garrison + ${relayBeaconManpowerCostForState(state)} build) • ${buildTimeLabel(totalExploreMs)} total`
      )
    });
  } else {
    const toward = relayBeaconTowardAction(state, tile);
    if (toward) out.push(toward);
  }
  const callDown = callDownAfcActionForTile(state, tile);
  if (callDown) out.push(callDown);
  out.push(...helpers.retortRecastActions());
  out.push(...helpers.crystalCoreActions());
  out.push(helpers.createMountainAction());
  return out;
};
