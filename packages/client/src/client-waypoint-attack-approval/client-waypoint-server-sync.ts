// Keeps the server's copy of the queued waypoints within what the player approved. The server replays that copy while the
// player is away, so an attack fought on one side has to be gone from the other.
import type { ClientState, ClientWaypoint } from "../client-state/client-state.js";
import { persistWaypointQueueForPlayer, waypointEnqueueFor, type ServerWaypointQueueWireEntry } from "../client-waypoint-planner/client-waypoint-persistence.js";
import { approvalAfterServerReplay, newPlanStamp } from "./client-waypoint-attack-approval.js";

type SyncState = Pick<ClientState, "waypoint" | "tiles" | "me">;
type Send = ((payload: unknown) => boolean) | undefined;

/** An approved attack is over: save what is left of the approval, and replace the server's copy so it can't fight it again. */
export const syncSpentWaypointAttack = (state: SyncState, waypoint: ClientWaypoint, send: Send): void => {
  Object.assign(waypoint, newPlanStamp(state.me));
  persistWaypointQueueForPlayer(state.me, state.waypoint);
  send?.(waypointEnqueueFor(waypoint, state));
};

/**
 * Every INIT: takes off the attacks the server fought while we were gone, then re-sends any waypoint the server lacks or
 * holds an older plan for. WAYPOINT_ENQUEUE can silently fail before auth, and its callers don't retry.
 */
export const syncWaypointsOnInit = (state: SyncState, serverQueue: readonly ServerWaypointQueueWireEntry[] | undefined, send: Send): void => {
  const known = new Map((serverQueue ?? []).map((entry) => [`${entry.x},${entry.y}`, entry]));
  for (const waypoint of state.waypoint) {
    const entry = known.get(`${waypoint.target.x},${waypoint.target.y}`);
    if (entry && (waypoint.plannedAt ?? 0) <= (entry.plannedAt ?? 0)) {
      const attackApproval = approvalAfterServerReplay(waypoint.attackApproval, entry, state);
      if (attackApproval) waypoint.attackApproval = attackApproval;
      continue;
    }
    send?.(waypointEnqueueFor(waypoint, state));
  }
};
