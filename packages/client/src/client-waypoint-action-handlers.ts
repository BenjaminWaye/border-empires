import { announceQueuedBehindEarlierWaypoints } from "./client-adjacent-expand-claim/client-adjacent-expand-claim.js";
import { planWaypoint } from "./client-waypoint-planner/client-waypoint-planner.js";
import { authoritativeIsInReach } from "./client-reach-authoritative/client-reach-authoritative.js";
import { garrisonExemptionTile } from "@border-empires/shared";
import {
  persistWaypointQueueForPlayer,
  waypointCancelAllWirePayload,
  waypointCancelWirePayload,
  waypointEnqueueFor,
  WAYPOINT_QUEUE_CLIENT_CAP
} from "./client-waypoint-planner/client-waypoint-persistence.js";
import { showVisibleActionWarning } from "./client-visible-action-warning.js";
import { dispatchMarchAttackAction } from "./client-march-attack-actions/client-march-attack-actions.js";
import { dispatchExploreAction } from "./client-scout-drone/client-scout-drone-explore-action.js";
import { dispatchAfcScoutAction } from "./client-scout-drone/client-scout-drone-picking.js";
import { dispatchDockCrossAction } from "./client-dock-navigator/client-dock-navigator.js";
import type { ClientState } from "./client-state/client-state.js";
import type { Tile } from "./client-types.js";
import type { WaypointPlan } from "./client-waypoint-planner/client-waypoint-planner.js";
import { approvalCovers, approvalForPlan, newPlanStamp, type WaypointAttackApproval } from "./client-waypoint-attack-approval/client-waypoint-attack-approval.js";
import { approveWaypointAttack } from "./client-waypoint-attack-approval/client-waypoint-approve-action.js";
import { confirmWaypointAttacks } from "./client-waypoint-attack-confirm/client-waypoint-attack-confirm.js";
import { confirmWaypointReach, waypointEndsOutsideReach } from "./client-waypoint-reach-confirm/client-waypoint-reach-confirm.js";
import { rivalReachNamesForUnclaimedTile } from "./client-tile-menu-status/client-tile-menu-reach-owners.js";
import { playerDisplayNameForOwnerFromState } from "./client-owner-name/client-owner-name.js";

type WaypointHandlerDeps = {
  state: ClientState;
  selected: { x: number; y: number } | undefined;
  actionId: string;
  keyFor: (x: number, y: number) => string;
  pushFeed: (message: string, type?: string, severity?: string) => void;
  renderHud: () => void;
  hideTileActionMenu: () => void;
  showCaptureAlert: (title: string, detail: string, tone?: "error" | "success" | "warn", manpowerLoss?: number) => void;
  processActionQueue: () => boolean;
  sendGameMessage?: (payload: unknown) => boolean;
  /** The clicked button's data-origin-key (March Attack rows carry their origin flag/tile). */
  originKey?: string | undefined;
  /** Opens a tile's sheet (Cross the sea opens the far dock's). */
  openTileMenu?: (tile: Tile) => void;
};

const setWaypointForSelected = (
  params: {
    state: ClientState;
    selected: { x: number; y: number };
    keyFor: (x: number, y: number) => string;
    pushFeed: (message: string, type?: string, severity?: string) => void;
    hideTileActionMenu: () => void;
    showCaptureAlert: (title: string, detail: string, tone?: "error" | "success" | "warn") => void;
    processActionQueue: () => boolean;
    renderHud: () => void;
    sendGameMessage?: (payload: unknown) => boolean;
    /** What the player approved on this route (confirmWaypointAttacks); more attacks or another House on a re-plan asks again. */
    approved?: WaypointAttackApproval;
    /** The player confirmed ending outside reach (confirmWaypointReach); a re-plan on confirm does not ask again. */
    reachConfirmed?: boolean;
    /** Clear every queued waypoint first, but only once the route is approved: a cancelled prompt keeps the queue. */
    clearQueueFirst?: boolean;
  },
  feedPrefix?: string
): boolean => {
  const { state, selected, keyFor, pushFeed, hideTileActionMenu, showCaptureAlert, processActionQueue, renderHud, sendGameMessage } = params;
  if (!params.clearQueueFirst && state.waypoint.length >= WAYPOINT_QUEUE_CLIENT_CAP) {
    showVisibleActionWarning(
      { pushFeed, showCaptureAlert },
      "Action blocked",
      `Waypoint queue is full (${WAYPOINT_QUEUE_CLIENT_CAP}/${WAYPOINT_QUEUE_CLIENT_CAP}). Cancel something before queuing more.`
    );
    hideTileActionMenu();
    renderHud();
    return true;
  }
  const isInReach = authoritativeIsInReach(state, keyFor);
  const plan: WaypointPlan = planWaypoint({ x: selected.x, y: selected.y }, { state, keyFor, isInReach });
  if (!plan.reachable) {
    showVisibleActionWarning({ pushFeed, showCaptureAlert }, "Action blocked", "No expansion path to that tile.");
    hideTileActionMenu();
    renderHud();
    return true;
  }
  // Asks again when the route now needs more than was approved (it is re-planned on confirm).
  const attackApproval = approvalForPlan(plan, state, keyFor);
  if (attackApproval && !approvalCovers(params.approved, attackApproval)) {
    hideTileActionMenu();
    confirmWaypointAttacks(plan, state, keyFor, () => {
      setWaypointForSelected({ ...params, approved: attackApproval }, feedPrefix);
    }, undefined, sendGameMessage);
    renderHud();
    return true;
  }
  const selectedTile = state.tiles.get(keyFor(selected.x, selected.y));
  // Anchors and captured structures can be garrisoned without existing reach.
  // An AFC/relic footprint tile takes its centre's exemption, as the sim garrisons the site from there.
  const outsideReach = waypointEndsOutsideReach(selected, selectedTile && garrisonExemptionTile(state.tiles, selectedTile), isInReach);
  // Asks before the order is sent when it ends on land that can't be garrisoned; cancel sends nothing. This
  // replaces the "Beyond Your Reach" tip that used to fire here after sending (the player has just read the warning).
  if (outsideReach && !params.reachConfirmed) {
    hideTileActionMenu();
    const rivalNames = selectedTile ? rivalReachNamesForUnclaimedTile(selectedTile, state.me, (ownerId) => playerDisplayNameForOwnerFromState(state, ownerId)) : [];
    confirmWaypointReach(true, () => {
      setWaypointForSelected({ ...params, reachConfirmed: true }, feedPrefix);
    }, rivalNames);
    renderHud();
    return true;
  }
  if (params.clearQueueFirst) feedPrefix = clearAllWaypoints({ state, ...(sendGameMessage ? { sendGameMessage } : {}) });
  const trackBarbarian = selectedTile?.ownerId === "barbarian-1";
  const waypoint = {
    target: { x: selected.x, y: selected.y },
    plan,
    trackBarbarian,
    quotedManpower: plan.totalManpower,
    agreedSteps: plan.steps,
    ...newPlanStamp(state.me),
    ...(attackApproval ? { attackApproval } : {})
  };
  state.waypoint.push(waypoint);
  persistWaypointQueueForPlayer(state.me, state.waypoint);
  sendGameMessage?.(waypointEnqueueFor(waypoint, state));
  const summary = plan.attackCount > 0
    ? `${plan.expandCount} expand + ${plan.attackCount} attack`
    : `${plan.expandCount} expand`;
  const queueLabel = state.waypoint.length > 1 ? ` (${state.waypoint.length} waypoints queued)` : "";
  pushFeed(`${feedPrefix ?? ""}Waypoint set at (${selected.x}, ${selected.y}) — ${summary}.${queueLabel}`, "info", "info");
  hideTileActionMenu();
  processActionQueue();
  // The feed line above is admin-only; behind earlier expansions the tile also gets a "Queued #N" map marker.
  announceQueuedBehindEarlierWaypoints(state, selected.x, selected.y);
  renderHud();
  return true;
};

/** Expand To may take an adjacent tile at once only inside reach: beyond it, setWaypointForSelected asks first. */
export const canClaimWithoutAsking = (state: ClientState, target: { x: number; y: number }, keyFor: (x: number, y: number) => string): boolean =>
  authoritativeIsInReach(state, keyFor)(target.x, target.y);

// Clears the whole waypoint queue and returns a feed-message prefix
// describing what was cleared (empty string if the queue was already
// empty). Does not push its own feed line -- callers either fold the
// prefix into a following message (clear_waypoint_and_expand_here) or
// push it standalone (cancel_all_waypoints).
export const clearAllWaypoints = (params: {
  state: ClientState;
  sendGameMessage?: (payload: unknown) => boolean;
}): string => {
  const { state, sendGameMessage } = params;
  const oldCount = state.waypoint.length;
  const oldTargets = state.waypoint.map((w) => `(${w.target.x}, ${w.target.y})`).join(", ");
  state.waypoint = [];
  persistWaypointQueueForPlayer(state.me, state.waypoint);
  sendGameMessage?.(waypointCancelAllWirePayload());
  return oldCount > 0 ? `(cleared ${oldCount} waypoint${oldCount > 1 ? "s" : ""}: ${oldTargets}) ` : "";
};

export const handleWaypointAction = (deps: WaypointHandlerDeps): boolean => {
  const { state, selected, actionId, keyFor, pushFeed, renderHud, hideTileActionMenu, showCaptureAlert, processActionQueue, sendGameMessage } = deps;

  // March Attack rows replaced Expand To & Attack on a deep hostile tile
  // (injectMarchAttackActions), so they dispatch from here too.
  if (selected && sendGameMessage && dispatchMarchAttackAction(actionId, selected, deps.originKey, state, { pushFeed, sendGameMessage, renderHud, keyFor })) {
    hideTileActionMenu();
    renderHud();
    return true;
  }

  // An unexplored tile's Explore: launch the scout drone toward it (client-scout-drone/).
  // An AFC's Send scout drone opens a flight plan (client-scout-drone-picking.ts) instead.
  if (
    dispatchExploreAction(actionId, selected, { sendGameMessage, pushFeed }) ||
    dispatchAfcScoutAction(actionId, state)
  ) {
    hideTileActionMenu();
    renderHud();
    return true;
  }
  // Your dock's Cross the sea: open the far dock's sheet (client-dock-navigator.ts).
  if (dispatchDockCrossAction(actionId, selected, state, (tile) => deps.openTileMenu?.(tile))) {
    renderHud();
    return true;
  }

  if ((actionId === "approve_waypoint_attack" || actionId === "approve_waypoint_route") && selected) {
    hideTileActionMenu();
    approveWaypointAttack(selected, { state, keyFor, pushFeed, processActionQueue, renderHud, ...(sendGameMessage ? { sendGameMessage } : {}) });
    renderHud();
    return true;
  }

  if (actionId === "cancel_waypoint") {
    const index = selected ? state.waypoint.findIndex((w) => w.target.x === selected.x && w.target.y === selected.y) : -1;
    if (index >= 0 && selected) {
      state.waypoint.splice(index, 1);
      persistWaypointQueueForPlayer(state.me, state.waypoint);
      sendGameMessage?.(waypointCancelWirePayload(selected));
      pushFeed(`Waypoint at (${selected.x}, ${selected.y}) cancelled.`, "info", "info");
    }
    hideTileActionMenu();
    renderHud();
    return true;
  }

  if (actionId === "clear_waypoint_and_expand_here" && selected) {
    return setWaypointForSelected({
      state, selected, keyFor, pushFeed, hideTileActionMenu, showCaptureAlert, processActionQueue, renderHud, clearQueueFirst: true,
      ...(sendGameMessage ? { sendGameMessage } : {})
    });
  }

  // Reachable from any tile's menu (see appendCancelAllWaypointsAction in
  // client-tile-action-logic.ts) rather than only the specific tile a
  // waypoint targets -- a waypoint can target a tile the player can no
  // longer see (off-screen or never explored, e.g. queued by a misclick
  // just before signing in), which made it otherwise uncancellable.
  if (actionId === "cancel_all_waypoints") {
    const feedPrefix = clearAllWaypoints({ state, ...(sendGameMessage ? { sendGameMessage } : {}) });
    pushFeed(feedPrefix ? `${feedPrefix}All waypoints cancelled.` : "No waypoints to cancel.", "info", "info");
    hideTileActionMenu();
    renderHud();
    return true;
  }

  if (actionId === "expand_here" && selected) {
    // Only "Expand To" on a neutral target sends this now; an enemy target
    // is marched on from a muster flag instead (March Attack rows).
    return setWaypointForSelected({ state, selected, keyFor, pushFeed, hideTileActionMenu, showCaptureAlert, processActionQueue, renderHud, ...(sendGameMessage ? { sendGameMessage } : {}) });
  }

  return false;
};
