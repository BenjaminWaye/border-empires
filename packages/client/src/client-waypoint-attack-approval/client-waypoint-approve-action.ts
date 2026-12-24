// "Approve attack" on a waypoint parked for an attack nobody approved (client-waypoint-manpower-pause.ts). The feed
// told the player to approve, and the tile offered only Cancel (fix check 2026-12-24, pt-explorer).
import { wireStepsForPlan } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { authoritativeIsInReach } from "../client-reach-authoritative/client-reach-authoritative.js";
import { confirmWaypointAttacks } from "../client-waypoint-attack-confirm/client-waypoint-attack-confirm.js";
import { persistWaypointQueueForPlayer, waypointEnqueueWirePayload } from "../client-waypoint-planner/client-waypoint-persistence.js";
import { planWaypoint } from "../client-waypoint-planner/client-waypoint-planner.js";
import { approvalForPlan } from "./client-waypoint-attack-approval.js";

export const newPlanStamp = (playerId: string): { planId: string; plannedAt: number } => {
  const plannedAt = Date.now();
  return { planId: `plan-${playerId}-${plannedAt}-${Math.random().toString(36).slice(2, 8)}`, plannedAt };
};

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
  confirmWaypointAttacks(plan, state, keyFor, () => {
    // The march may have been cancelled or finished while the question was open.
    const waypoint = state.waypoint.find((entry) => entry.target.x === target.x && entry.target.y === target.y);
    if (!waypoint) return;
    const attackApproval = approvalForPlan(plan, state, keyFor);
    if (attackApproval) waypoint.attackApproval = attackApproval;
    waypoint.pausedForAttack = false;
    waypoint.plan = plan;
    delete waypoint.attackUnsettled;
    delete waypoint.lastEnqueuedKey;
    Object.assign(waypoint, newPlanStamp(state.me));
    persistWaypointQueueForPlayer(state.me, state.waypoint);
    deps.sendGameMessage?.(waypointEnqueueWirePayload(target, waypoint.trackBarbarian, {
      ...(waypoint.planId ? { planId: waypoint.planId } : {}),
      ...(waypoint.plannedAt !== undefined ? { plannedAt: waypoint.plannedAt } : {}),
      steps: wireStepsForPlan(plan.steps),
      ...(waypoint.commitManpower != null ? { commitManpower: waypoint.commitManpower } : {})
    }));
    deps.processActionQueue();
    deps.renderHud();
  });
};
