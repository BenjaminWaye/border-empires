import type { ClientState, ClientWaypoint } from "../client-state/client-state.js";
import type { WaypointPlan, WaypointStep } from "@border-empires/shared";
import { withdrawWaypointApproval } from "../client-waypoint-attack-approval/client-waypoint-server-sync.js";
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
  sendGameMessage?: ((payload: unknown) => boolean) | undefined;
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

const attackEnRoute = (state: ClientState, waypoint: ClientWaypoint): boolean => {
  const key = waypoint.queuedAttackKey ?? waypoint.sentAttackKey;
  if (!key) return false;
  const [x, y] = key.split(",").map(Number);
  return isWaypointStepStillPending(state, key) || hasOwnAttackEnRoute(state, x!, y!);
};

/** Parked until the player says yes to an attack or a dearer route. */
const needsApproval = (waypoint: ClientWaypoint): boolean => waypoint.pausedForAttack === true || waypoint.pausedForPrice === true;

const waiting = (waypoint: ClientWaypoint): boolean => needsApproval(waypoint) || waypoint.blockedReason !== undefined;

/**
 * True while the head waypoint's own attack is still under way: filling its flag, marching or fighting. Flags take
 * minutes, so after a few ticks the waypoints behind it go first; it keeps its key, and so never sends twice.
 */
export const waypointAttackUnderWay = (state: ClientState, waypoint: ClientWaypoint, deps: WaypointHaltDeps): boolean => {
  if (!attackEnRoute(state, waypoint)) {
    delete waypoint.underWayTicks;
    if (!waypoint.queuedAttackKey) return false;
    // Gone without the server ever accepting it. A few ticks' patience: orders change hands between the queues.
    waypoint.lostOrderTicks = (waypoint.lostOrderTicks ?? 0) + 1;
    if (waypoint.lostOrderTicks <= MAX_CONSECUTIVE_WAYPOINT_RETRIES) return true;
    delete waypoint.lostOrderTicks;
    const ownerId = state.tiles.get(waypoint.queuedAttackKey)?.ownerId;
    if (ownerId && ownerId !== state.me && !(waypoint.trackBarbarian && ownerId.startsWith("barbarian-"))) withdrawWaypointApproval(state, waypoint, deps.sendGameMessage);
    else delete waypoint.queuedAttackKey;
    return false;
  }
  delete waypoint.lostOrderTicks;
  waypoint.underWayTicks = (waypoint.underWayTicks ?? 0) + 1;
  const othersCanGo = state.waypoint.some((other) => other !== waypoint && !waiting(other) && !attackEnRoute(state, other));
  if (waypoint.underWayTicks > MAX_CONSECUTIVE_WAYPOINT_RETRIES && othersCanGo) {
    delete waypoint.underWayTicks;
    rotateHead(state, waypoint, deps);
  }
  return true;
};

/** How long a parked head waits when every other waypoint waits too: only the head re-checks its route. */
const PARKED_TURN_MS = 10_000;

/** Parked for an approval: only the head runs, so the ones behind it go first. */
export const letOthersPassParkedWaypoint = (state: ClientState, waypoint: ClientWaypoint, deps: WaypointHaltDeps, now = Date.now()): void => {
  if (!needsApproval(waypoint) || state.waypoint.length < 2) return;
  waypoint.parkedAt ??= now;
  if (now - waypoint.parkedAt < PARKED_TURN_MS && !state.waypoint.some((other) => !waiting(other))) return;
  delete waypoint.parkedAt;
  delete waypoint.lastEnqueuedKey;
  rotateHead(state, waypoint, deps);
};

/**
 * A beaten-back attack goes again while the approval still covers one. A chase halts instead: its attacks aren't counted.
 */
export const mayRepeatApprovedAttack = (waypoint: ClientWaypoint, step: Pick<WaypointStep, "action">): boolean =>
  step.action === "ATTACK" && !waypoint.trackBarbarian && waypoint.sentAttackKey !== undefined && waypoint.sentAttackKey === waypoint.lastEnqueuedKey &&
  (waypoint.attackApproval?.remaining ?? 0) > 0 && (waypoint.consecutiveRetries ?? 0) >= MAX_CONSECUTIVE_WAYPOINT_RETRIES;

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
