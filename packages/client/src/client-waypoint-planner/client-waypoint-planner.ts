// Re-exports the portable A* waypoint planner from packages/shared (moved
// there so apps/simulation can run the exact same routing server-side for
// durable queue drain -- see packages/shared/src/waypoint-planner/waypoint-planner.ts
// for the algorithm). Only the ClientState-specific pieces stay here.
import { planWaypoint as planWaypointShared, type WaypointPlan, type WaypointPlannerDeps } from "@border-empires/shared";
import { rememberedTerrainAt, unexploredGroundBlocks, type RememberedTerrainState } from "../client-remembered-terrain/client-remembered-terrain.js";

export type { WaypointPlan, WaypointPlannerDeps };

/**
 * The shared planner, told what the player has already explored. After a reload state.tiles no longer holds
 * yesterday's sea and mountains, so routes ran straight across them at a price that jumped on the way (fast playtest
 * run 5, pt-explorer).
 */
export const planWaypoint = (
  target: { x: number; y: number },
  deps: WaypointPlannerDeps & { state: Partial<RememberedTerrainState> }
): WaypointPlan => {
  const planned = (seaOnly: boolean): WaypointPlan =>
    planWaypointShared(target, {
      rememberedTerrainAt: (x, y) => rememberedTerrainAt(deps.state, x, y),
      unexploredBlockedAt: (x, y) => unexploredGroundBlocks(x, y, seaOnly),
      ...deps
    });
  const plan = planned(false);
  // A mountain can have been cleared since the season began, so ground behind one still gets its route.
  return plan.blockReason === "NO_PATH" && !plan.searchCapped ? planned(true) : plan;
};

/** Rule reminder appended when the dead end is water. Worldgen links every island's docks into one network (server-worldgen-dock-links.ts), so this holds on every map; it never points at a dock. */
export const WATER_DEAD_END_DOCK_HINT = "Every island has a dock with a sea lane to another island.";

/** Feed text for a waypoint whose target turned out impassable. */
export const waypointBarrierNotice = (target: { x: number; y: number }, targetIsWater: boolean): string =>
  `Waypoint cancelled at (${target.x}, ${target.y}) — turned out to be impassable. Got as close as possible.${targetIsWater ? ` ${WATER_DEAD_END_DOCK_HINT}` : ""}`;
