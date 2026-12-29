import type { WaypointAttackApproval } from "../client-waypoint-attack-approval/client-waypoint-attack-approval.js";
import type { WaypointPlan } from "../client-waypoint-planner/client-waypoint-planner.js";
import type { WaypointBlockReason } from "@border-empires/shared";

/**
 * One entry in the client's waypoint queue, plus the anti-thrash bookkeeping
 * `topUpFromWaypoint` (client-queue-logic.ts) keeps against it.
 *
 * Extracted from client-state.ts so the fields and the reasoning behind them
 * live together — several of them exist only to stop a specific stuck-queue
 * failure mode and are meaningless without that context.
 */
export type ClientWaypoint = {
  target: { x: number; y: number };
  plan: WaypointPlan;
  // Last tile-key the waypoint asked the action queue to claim. The next
  // top-up compares the planner's new first step against it: a match means
  // ownership has not advanced (either a stale-snapshot race or a real
  // reject), so we wait a few ticks before halting.
  lastEnqueuedKey?: string;
  // Consecutive top-ups where the planner re-emitted the same step we just
  // enqueued. Resets to 0 the moment the plan advances.
  consecutiveRetries?: number;
  // When true, the waypoint dynamically retargets if the barbarian moves off
  // the original coordinate. Set when the destination tile is owned by
  // barbarian-1.
  trackBarbarian?: boolean;
  // Paused on an unaffordable EXPAND leg — see client-waypoint-manpower-pause.ts.
  pausedForManpower?: boolean;
  // The attacks the player approved on this route (Expand To's "Attack on the way?", client-waypoint-attack-approval.ts).
  // A re-plan that needs any other ATTACK next parks the waypoint instead of attacking.
  attackApproval?: WaypointAttackApproval;
  // Tile of the attack ordered for this route and not yet accepted by the server (client-waypoint-server-sync.ts).
  queuedAttackKey?: string;
  // Tile of the last one it accepted.
  sentAttackKey?: string;
  // Ticks its attack has been filling a flag, marching or fighting (client-waypoint-halt.ts).
  underWayTicks?: number;
  // Ticks an ordered attack has been missing without the server accepting it.
  lostOrderTicks?: number;
  // When it was parked at the head of the queue (client-waypoint-halt.ts).
  parkedAt?: number;
  // Parked because the next leg is an unapproved ATTACK; resumes when the route is clear again or the player approves.
  pausedForAttack?: boolean;
  // Manpower the player agreed to for what is left of the route (client-waypoint-price-pause.ts).
  quotedManpower?: number;
  // The route that price was for: what changed on it is the reason given when the price jumps (client-waypoint-route-change.ts).
  // This visit only; after a reload the price is asked without a reason.
  agreedSteps?: WaypointPlan["steps"];
  // Parked because the route now costs clearly more than that; resumes when it is cheap again or the player approves.
  pausedForPrice?: boolean;
  // The planner found no way there this turn (e.g. NO_PATH: beyond your reach). Only the head waypoint runs, so
  // a blocked head used to hold every expansion behind it, silently (first-15 playtest round 2); it now moves to
  // the back and the tracker says why. Cleared once a plan reaches the target again.
  blockedReason?: WaypointBlockReason;
  // The step that kept failing when this waypoint halted (client-waypoint-halt.ts); cleared once a different step is
  // enqueued, i.e. the route made progress. The tracker shows it as stuck instead of "spends manpower per tile".
  stalledKey?: string;
  // Identity of the client-side plan that produced `plan.steps` -- sent to
  // the server alongside the wire projection of those steps (see
  // client-waypoint-persistence.ts's waypointEnqueueWirePayload and
  // docs/waypoint-client-planning-plan.md §1). A fresh planWaypoint() run
  // gets a fresh planId; the server replaces its stored entry in place
  // whenever a newer plannedAt arrives for the same target instead of
  // rejecting the enqueue as a duplicate.
  planId?: string;
  plannedAt?: number;
  // Effort level (commitManpower) chosen in the former Expand To & Attack dialog
  // for the final ATTACK on `target` -- see client-attack-commit.ts. Also
  // mirrored to the server so its offline drain fires that leg with it.
  commitManpower?: number;
};
