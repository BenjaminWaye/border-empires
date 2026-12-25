import type { ClientState, ClientWaypoint } from "../client-state/client-state.js";
import type { WaypointPlan, WaypointStep } from "@border-empires/shared";
import { hasOwnAttackEnRoute } from "../client-attack-en-route-gate/client-attack-en-route-gate.js";

/**
 * What happens when a waypoint's next step stops making progress.
 *
 * `topUpFromWaypoint` tolerates a few ticks of the planner re-emitting the
 * same step (a FRONTIER_RESULT can land before the TILE_DELTA that flips
 * ownership), then halts. Two bugs used to live in that halt:
 *
 *  - The counter was not written back on the halting tick, so it stuck at the
 *    threshold and every later tick recomputed threshold+1 and re-pushed the
 *    "Waypoint halted" message to the feed — forever.
 *  - A halted waypoint kept the head of the queue, so every waypoint behind it
 *    was blocked with no way to make progress.
 */
export const MAX_CONSECUTIVE_WAYPOINT_RETRIES = 4;

export type WaypointHaltDeps = {
  persistWaypointQueue: (playerId: string, queue: readonly ClientWaypoint[]) => void;
};

/**
 * True while the waypoint's own previously-enqueued step (`stepKey`) is
 * still sitting in `actionQueue` or actively dispatching -- i.e. it simply
 * hasn't resolved yet, not that the server rejected it. Lets
 * `topUpFromWaypoint` be called on every idle tick (instead of only once
 * `actionQueue` is fully empty, which starves the waypoint behind a large
 * manually-queued frontier batch) without miscounting "still waiting" as a
 * no-progress retry.
 */
export const isWaypointStepStillPending = (
  state: Pick<ClientState, "actionQueue" | "actionInFlight" | "actionTargetKey">,
  stepKey: string
): boolean => {
  if (state.actionInFlight && state.actionTargetKey === stepKey) return true;
  return state.actionQueue.some((entry) => `${entry.x},${entry.y}` === stepKey);
};

/** Moves the head waypoint to the back, so the ones behind it get a turn. */
const rotateHead = (state: ClientState, waypoint: ClientWaypoint, deps: WaypointHaltDeps): void => {
  waypoint.consecutiveRetries = 0;
  state.waypoint.push(state.waypoint.shift()!);
  deps.persistWaypointQueue(state.me, state.waypoint);
};

/** Whether a waypoint behind this one has a leg it could send now. */
const othersCanGo = (state: ClientState, waypoint: ClientWaypoint): boolean =>
  state.waypoint.some((other) => other !== waypoint && !other.pausedForAttack && !other.blockedReason && !other.attackUnsettled);

/**
 * True while the head waypoint's own approved attack is still under way: filling its flag, marching or fighting. Flags
 * take minutes, so after a few ticks the waypoints behind it go first; it keeps its key, and so never sends twice.
 */
export const waypointAttackUnderWay = (state: ClientState, waypoint: ClientWaypoint, deps: WaypointHaltDeps): boolean => {
  const key = waypoint.attackUnsettled ? waypoint.lastEnqueuedKey : undefined;
  if (!key) return false;
  const [x, y] = key.split(",").map(Number);
  if (!hasOwnAttackEnRoute(state, x!, y!)) return false;
  waypoint.consecutiveRetries = (waypoint.consecutiveRetries ?? 0) + 1;
  if (waypoint.consecutiveRetries > MAX_CONSECUTIVE_WAYPOINT_RETRIES) {
    waypoint.consecutiveRetries = 0;
    if (othersCanGo(state, waypoint)) rotateHead(state, waypoint, deps);
  }
  return true;
};

/** Parked for an approval: only the head runs, so anything behind it that could go goes first. */
export const letOthersPassParkedWaypoint = (state: ClientState, waypoint: ClientWaypoint, deps: WaypointHaltDeps): void => {
  if (!waypoint.pausedForAttack || !state.waypoint.some((other) => !other.pausedForAttack && !other.blockedReason)) return;
  delete waypoint.lastEnqueuedKey;
  rotateHead(state, waypoint, deps);
};

/** A beaten-back attack goes again while the approval still covers one. A chase halts instead: its attacks aren't counted. */
export const mayRepeatApprovedAttack = (waypoint: ClientWaypoint, step: Pick<WaypointStep, "action">): boolean =>
  step.action === "ATTACK" && !waypoint.trackBarbarian && (waypoint.attackApproval?.remaining ?? 0) > 0 &&
  (waypoint.consecutiveRetries ?? 0) >= MAX_CONSECUTIVE_WAYPOINT_RETRIES;

/**
 * Records one no-progress tick for the active waypoint: bumps the retry
 * counter and, once it crosses the threshold, halts the waypoint and rotates
 * it off the head of the queue.
 */
export const registerWaypointNoProgressTick = (
  state: ClientState,
  waypoint: ClientWaypoint,
  plan: WaypointPlan,
  deps: WaypointHaltDeps
): void => {
  const retries = (waypoint.consecutiveRetries ?? 0) + 1;
  // Always write the counter back, including on the halting tick.
  waypoint.consecutiveRetries = retries;
  if (retries <= MAX_CONSECUTIVE_WAYPOINT_RETRIES) return;
  waypoint.plan = { ...plan, reachable: false, blockReason: "NO_PATH" };
  if (waypoint.lastEnqueuedKey) waypoint.stalledKey = waypoint.lastEnqueuedKey;
  // Rotate a halted waypoint to the back and clear its retry bookkeeping, so
  // the waypoints behind it get a turn and this one re-plans cleanly when it
  // next reaches the head. With only one waypoint there is nothing to rotate
  // to: it stays halted and quiet, still cancellable from its flag, and never
  // re-sends (lastEnqueuedKey still matches its step).
  if (state.waypoint.length > 1) {
    delete waypoint.lastEnqueuedKey;
    rotateHead(state, waypoint, deps);
  }
};
