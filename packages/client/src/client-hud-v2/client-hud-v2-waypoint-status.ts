// What each queued Expand To row in the tracker says about itself. Only the head of the queue claims
// (topUpFromWaypoint reads state.waypoint[0]), so a row that is not moving always says why: first-15 playtest
// round 2 found three queued expansions still for six minutes with nothing on screen but "Spends manpower per tile".
import type { WaypointBlockReason } from "@border-empires/shared";
import type { ClientWaypoint } from "../client-state/client-state.js";

export type TrackerWaypoint = { x: number; y: number; status: string; waiting: boolean };

const BLOCKED: Partial<Record<WaypointBlockReason, string>> = {
  NO_PATH: "No way there yet · the others go first",
  TARGET_ALLIED: "Waiting · that land is bound to you by fealty",
  TARGET_TRUCED: "Waiting · truce with its owner",
  NO_OWNED_TERRITORY: "Waiting · no land to claim from"
};

/** The row's sub line, and whether the row is held up rather than claiming. */
export const waypointQueueStatus = (
  waypoint: Pick<ClientWaypoint, "pausedForManpower" | "pausedForAttack" | "pausedForPrice" | "blockedReason" | "stalledKey">,
  index: number
): { status: string; waiting: boolean } => {
  if (waypoint.pausedForManpower) return { status: "Paused · needs manpower", waiting: true };
  if (waypoint.pausedForPrice) return { status: "Waiting · approve the new route", waiting: true };
  if (waypoint.pausedForAttack) return { status: "Waiting · approve the next attack", waiting: true };
  if (waypoint.blockedReason) return { status: BLOCKED[waypoint.blockedReason] ?? "No way there yet", waiting: true };
  if (waypoint.stalledKey) return { status: "Stuck · the next claim keeps failing", waiting: true };
  if (index > 0) return { status: "Next in line · one claims at a time", waiting: false };
  return { status: "Claiming · spends manpower per tile", waiting: false };
};

export const trackerWaypoints = (queue: readonly ClientWaypoint[]): TrackerWaypoint[] =>
  queue.map((waypoint, index) => ({ x: waypoint.target.x, y: waypoint.target.y, ...waypointQueueStatus(waypoint, index) }));
