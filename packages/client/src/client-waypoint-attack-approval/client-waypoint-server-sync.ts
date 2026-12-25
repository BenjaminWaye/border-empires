// Keeps the server's copy of the queued waypoints within what the player approved. The server replays that copy while the
// player is away, so an attack fought on one side has to be gone from the other.
import type { ClientState } from "../client-state/client-state.js";
import { persistWaypointQueueForPlayer, waypointEnqueueFor, type ServerWaypointQueueWireEntry } from "../client-waypoint-planner/client-waypoint-persistence.js";
import { approvalAfterServerReplay, newPlanStamp, spendWaypointAttack } from "./client-waypoint-attack-approval.js";

type SyncState = Pick<ClientState, "waypoint" | "tiles" | "me">;
type Send = ((payload: unknown) => boolean) | undefined;

/**
 * An attack on (x, y) goes out. When a waypoint asked for it, that uses up one approval, and the server's copy loses the
 * attack in the same moment: closing the tab mid-fight must not let the server fight it again.
 */
export const noteWaypointAttackSent = (state: SyncState, x: number, y: number, send: Send): void => {
  const key = `${x},${y}`;
  const waypoint = state.waypoint.find((entry) => entry.lastEnqueuedKey === key);
  if (!waypoint || !spendWaypointAttack(waypoint, state.tiles.get(key)?.ownerId)) return;
  waypoint.sentAttackKey = key;
  Object.assign(waypoint, newPlanStamp(state.me, waypoint.plannedAt));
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
