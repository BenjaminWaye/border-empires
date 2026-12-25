// Keeps the server's copy of the queued waypoints within what the player approved. The server replays that copy while the
// player is away, so an attack fought on one side has to be gone from the other.
import type { ClientState, ClientWaypoint } from "../client-state/client-state.js";
import { persistWaypointQueueForPlayer, waypointEnqueueFor, type ServerWaypointQueueWireEntry } from "../client-waypoint-planner/client-waypoint-persistence.js";
import { approvalAfterServerReplay, newPlanStamp, spendWaypointAttack, waypointStepApproved } from "./client-waypoint-attack-approval.js";

type SyncState = Pick<ClientState, "waypoint" | "tiles" | "me">;
type OrderState = SyncState & Pick<ClientState, "actionInFlight" | "actionTargetKey" | "actionQueue" | "queuedTargetKeys" | "pendingMusterAttacks" | "deferredAttackByCommand" | "musterTransitByCommand" | "capture">;
type Send = ((payload: unknown) => boolean) | undefined;

const resend = (state: SyncState, waypoint: ClientWaypoint, send: Send): void => {
  Object.assign(waypoint, newPlanStamp(state.me, waypoint.plannedAt));
  persistWaypointQueueForPlayer(state.me, state.waypoint);
  send?.(waypointEnqueueFor(waypoint, state));
};

/**
 * The server accepted an attack on (x, y). When a waypoint ordered it, that uses up one approval, and the server's copy
 * loses the attack in the same moment: closing the tab mid-fight must not let the server fight it again.
 */
export const noteWaypointAttackAccepted = (state: SyncState, x: number, y: number, send: Send): void => {
  const key = `${x},${y}`;
  const waypoint = state.waypoint.find((entry) => entry.queuedAttackKey === key);
  if (!waypoint) return;
  delete waypoint.queuedAttackKey;
  waypoint.sentAttackKey = key;
  if (spendWaypointAttack(waypoint, state.tiles.get(key)?.ownerId)) resend(state, waypoint, send);
};

/** An ordered attack that never went (cancelled, refused, no flag free): the way there needs a new yes, not another try. */
export const withdrawWaypointApproval = (state: SyncState, waypoint: ClientWaypoint, send: Send): void => {
  delete waypoint.queuedAttackKey;
  if (!waypoint.attackApproval) return;
  delete waypoint.lastEnqueuedKey;
  waypoint.attackApproval = { ...waypoint.attackApproval, remaining: 0 };
  resend(state, waypoint, send);
};

/** Drops the orders still waiting for a flag or on the march whose approval is gone: fought by the server meanwhile, or the land changed hands. */
export const dropUncoveredAttackOrders = (state: OrderState): void => {
  for (const waypoint of state.waypoint) {
    const key = waypoint.queuedAttackKey;
    const ownerId = key ? state.tiles.get(key)?.ownerId : undefined;
    if (!key || !ownerId || ownerId === state.me || waypointStepApproved(waypoint, { action: "ATTACK" }, ownerId)) continue;
    // Already sent: the server's answer settles it.
    if (state.actionInFlight && state.actionTargetKey === key) continue;
    delete waypoint.queuedAttackKey;
    delete waypoint.lastEnqueuedKey;
    state.pendingMusterAttacks = state.pendingMusterAttacks.filter((order) => `${order.targetX},${order.targetY}` !== key);
    state.actionQueue = state.actionQueue.filter((order) => `${order.x},${order.y}` !== key);
    state.queuedTargetKeys.delete(key);
    for (const [commandId, order] of state.deferredAttackByCommand) {
      if (`${order.toX},${order.toY}` !== key) continue;
      state.deferredAttackByCommand.delete(commandId);
      state.musterTransitByCommand.delete(commandId);
      if (state.capture && `${state.capture.target.x},${state.capture.target.y}` === key) state.capture = undefined;
    }
  }
};

/**
 * Every INIT: takes off the attacks the server fought while we were gone, then re-sends any waypoint the server lacks or
 * holds an older plan for. One it lacks may be one it finished, or another device cancelled: its attacks need a new yes.
 * WAYPOINT_ENQUEUE can silently fail before auth, and its callers don't retry.
 */
export const syncWaypointsOnInit = (state: OrderState, serverQueue: readonly ServerWaypointQueueWireEntry[] | undefined, send: Send): void => {
  const known = new Map((serverQueue ?? []).map((entry) => [`${entry.x},${entry.y}`, entry]));
  for (const waypoint of state.waypoint) {
    const entry = known.get(`${waypoint.target.x},${waypoint.target.y}`);
    if (entry && (waypoint.plannedAt ?? 0) <= (entry.plannedAt ?? 0)) {
      const attackApproval = approvalAfterServerReplay(waypoint.attackApproval, entry, state);
      if (attackApproval) waypoint.attackApproval = attackApproval;
      continue;
    }
    // The server leaves the queue out when it is empty, so no queue means no entry.
    if (!entry && waypoint.attackApproval) waypoint.attackApproval = { ...waypoint.attackApproval, remaining: 0 };
    send?.(waypointEnqueueFor(waypoint, state));
  }
  // Or a reload would bring the old count back.
  if (state.waypoint.length > 0) persistWaypointQueueForPlayer(state.me, state.waypoint);
  dropUncoveredAttackOrders(state);
};
