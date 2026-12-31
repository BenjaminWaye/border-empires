import type { WaypointStep } from "@border-empires/shared";
import { attackedOwnerName, waypointStepApproved } from "../client-waypoint-attack-approval/client-waypoint-attack-approval.js";
import { pauseWaypointForHigherPrice } from "./client-waypoint-price-pause.js";
import { routeChangeReason } from "./client-waypoint-route-change.js";
import { MAX_CONSECUTIVE_WAYPOINT_RETRIES } from "./client-waypoint-halt.js";
import type { ClientState, ClientWaypoint } from "../client-state/client-state.js";

type PushFeed = (message: string, type?: "combat" | "mission" | "error" | "info" | "alliance" | "tech", severity?: "info" | "success" | "warn" | "error") => void;

/** The next leg's target as the player sees it, and whether this very leg was just sent (it may have won: the tile update can trail the result). */
export type WaypointStepTarget = { ownerId?: string | undefined; ownerName?: string; townName?: string | undefined; alreadySent?: boolean; pricesKnown?: boolean; routeChange?: (agreed: ClientWaypoint["agreedSteps"]) => string | undefined };

export const waypointStepTarget = (
  state: Pick<ClientState, "tiles" | "me" | "meName" | "playerNames" | "leaderboard" | "expandPriceAnchors">,
  waypoint: Pick<ClientWaypoint, "lastEnqueuedKey" | "consecutiveRetries">,
  stepKey: string
): WaypointStepTarget => {
  const ownerId = state.tiles.get(stepKey)?.ownerId;
  return { routeChange: (agreed) => routeChangeReason(state, agreed), pricesKnown: state.expandPriceAnchors.length > 0, ownerId, ownerName: attackedOwnerName(state, ownerId), townName: state.tiles.get(stepKey)?.town?.name, alreadySent: waypoint.lastEnqueuedKey === stepKey && (waypoint.consecutiveRetries ?? 0) < MAX_CONSECUTIVE_WAYPOINT_RETRIES };
};

/**
 * EXPAND steps are gated on the raw manpower pool (mirrors processActionQueue's
 * own check) — unlike ATTACK, which draws from a muster flag's banked total
 * and already has its own stall handling (pendingMusterAttacks /
 * dropStuckPendingMusterAttack in client-muster-attack-gate.ts). Without
 * this, an EXPAND leg that outruns manpower gets enqueued anyway, rejected
 * downstream by processActionQueue, and topUpFromWaypoint's "same step
 * re-emitted" guard treats that as a stuck path — halting the whole waypoint
 * after a few ticks with a misleading "halted"/impassable-sounding message,
 * instead of just waiting for manpower to regenerate.
 *
 * `expandManpowerCost` is the live price of this step's own tile
 * (expandManpowerCostForTarget, client-expand-price.ts): a step's
 * `manpowerMin` was fixed when the route was planned, and the price moves as
 * home anchors (settled towns, AFCs, docks) change, so the gate uses whichever
 * is higher (the same live price processActionQueue checks).
 *
 * Mutates `waypoint.pausedForManpower` and pushes a feed message only on the
 * transition into/out of the paused state (never every tick, so it can't
 * spam). Returns true when the waypoint should stay parked this tick (the
 * caller should enqueue nothing and return).
 */
export const pauseWaypointForManpowerIfNeeded = (
  waypoint: Pick<ClientWaypoint, "pausedForManpower" | "attackApproval" | "pausedForAttack" | "trackBarbarian" | "target" | "plan" | "quotedManpower" | "pausedForPrice" | "agreedSteps">,
  firstStep: Pick<WaypointStep, "action" | "manpowerMin" | "target">,
  manpower: number,
  pushFeed: PushFeed,
  expandManpowerCost = 0,
  target: WaypointStepTarget = {}
): boolean => {
  if (!target.alreadySent && pauseWaypointForHigherPrice(waypoint, pushFeed, target.pricesKnown, target.routeChange)) {
    waypoint.pausedForManpower = false; // a full pool would not move it: it waits for a yes
    return true;
  }
  if (pauseWaypointForUnapprovedAttack(waypoint, firstStep, pushFeed, target)) return true;
  const needed = Math.max(firstStep.manpowerMin, expandManpowerCost);
  const short = firstStep.action === "EXPAND" && manpower < needed;
  if (short) {
    if (!waypoint.pausedForManpower) {
      pushFeed(
        `Waypoint paused at (${firstStep.target.x}, ${firstStep.target.y}) — needs ${needed} manpower, have ${manpower}. Resumes automatically once manpower regenerates.`,
        "info",
        "info" // shown by the waypoint_manpower_paused persistent alert
      );
    }
    waypoint.pausedForManpower = true;
    return true;
  }
  if (waypoint.pausedForManpower) {
    waypoint.pausedForManpower = false;
    pushFeed("Waypoint resumed — manpower available.", "info", "success");
  }
  return false;
};

/**
 * Expand To asks before it attacks (client-waypoint-attack-confirm.ts), but the route is re-planned every step: a
 * barbarian or rival moving onto the path, or an attack beaten back, turns the next leg into an ATTACK the player
 * never agreed to. Park the waypoint instead, telling the player once; it resumes when the path is clear again or the
 * player approves (approve_waypoint_attack). An attack already sent keeps its approval while its flag fills.
 */
const pauseWaypointForUnapprovedAttack = (
  waypoint: Pick<ClientWaypoint, "attackApproval" | "pausedForAttack" | "trackBarbarian">,
  firstStep: Pick<WaypointStep, "action" | "target">,
  pushFeed: PushFeed,
  target: WaypointStepTarget
): boolean => {
  const blocked = !target.alreadySent && !waypointStepApproved(waypoint, firstStep, target.ownerId);
  if (blocked && !waypoint.pausedForAttack) {
    const whose = target.ownerName ? ` on ${target.ownerName}` : "";
    pushFeed(`Waypoint waiting at ${target.townName ? `${target.townName} ` : ""}(${firstStep.target.x}, ${firstStep.target.y}): it needs another attack${whose}. Approve or cancel it on its tile.`, "combat", "warn");
  }
  if (blocked) waypoint.pausedForAttack = true;
  else if (waypoint.pausedForAttack) waypoint.pausedForAttack = false;
  return blocked;
};
