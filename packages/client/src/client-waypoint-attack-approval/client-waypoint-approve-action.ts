// "Approve attack" on a waypoint parked for an attack nobody approved (client-waypoint-manpower-pause.ts), and "Approve new
// route" on one parked for its price (client-waypoint-price-pause.ts). The feed
// told the player to approve, and the tile offered only Cancel (fix check 2026-12-24, pt-explorer).
import type { ClientState } from "../client-state/client-state.js";
import { authoritativeIsInReach } from "../client-reach-authoritative/client-reach-authoritative.js";
import { confirmWaypointAttacks } from "../client-waypoint-attack-confirm/client-waypoint-attack-confirm.js";
import { persistWaypointQueueForPlayer, waypointEnqueueFor } from "../client-waypoint-planner/client-waypoint-persistence.js";
import { planWaypoint } from "../client-waypoint-planner/client-waypoint-planner.js";
import { approvalForPlan, newPlanStamp } from "./client-waypoint-attack-approval.js";

/** Asks with the route as it stands now; a yes covers exactly the attacks shown, here and in the server's copy. */
export const approveWaypointAttack = (
  target: { x: number; y: number },
  deps: {
    state: ClientState;
    keyFor: (x: number, y: number) => string;
    pushFeed: (message: string, type?: string, severity?: string) => void;
    processActionQueue: () => boolean;
    renderHud: () => void;
    sendGameMessage?: (payload: unknown) => boolean;
  }
): void => {
  const { state, keyFor } = deps;
  const plan = planWaypoint(target, { state, keyFor, isInReach: authoritativeIsInReach(state, keyFor) });
  if (!plan.reachable) return deps.pushFeed(`No way to (${target.x}, ${target.y}) right now.`, "combat", "warn");
  // Read now, not on confirm: the yes covers the Houses the prompt names.
  const attackApproval = approvalForPlan(plan, state, keyFor);
  confirmWaypointAttacks(plan, state, keyFor, () => {
    // The march may have been cancelled or finished while the question was open.
    const waypoint = state.waypoint.find((entry) => entry.target.x === target.x && entry.target.y === target.y);
    if (!waypoint) return;
    if (attackApproval) waypoint.attackApproval = attackApproval;
    waypoint.pausedForAttack = false;
    waypoint.pausedForPrice = false;
    waypoint.quotedManpower = plan.totalManpower;
    waypoint.agreedSteps = plan.steps;
    waypoint.plan = plan;
    delete waypoint.sentAttackKey;
    delete waypoint.queuedAttackKey;
    delete waypoint.lastEnqueuedKey;
    waypoint.consecutiveRetries = 0;
    Object.assign(waypoint, newPlanStamp(state.me, waypoint.plannedAt));
    persistWaypointQueueForPlayer(state.me, state.waypoint);
    deps.sendGameMessage?.(waypointEnqueueFor(waypoint, state));
    deps.processActionQueue();
    deps.renderHud();
  }, undefined, deps.sendGameMessage);
};
