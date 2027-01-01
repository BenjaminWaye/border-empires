import { wrappedChebyshevDistance } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef, TileMenuView } from "../client-types.js";
import type { WaypointPlan } from "../client-waypoint-planner/client-waypoint-planner.js";

const LONG_WAY = 2;
/**
 * " round mountains or sea" for a route at least twice the straight distance: a town 15 tiles away was quoted "77 expand"
 * with no reason, and white mountains look like snow (six-player playtest 2027-01-02, pt-explorer).
 */
const longWayNote = (plan: WaypointPlan): string => {
  const start = plan.steps[0]?.origin;
  if (!start || plan.steps.length < 6 || plan.steps.some((step) => step.viaDock)) return "";
  return plan.steps.length >= LONG_WAY * wrappedChebyshevDistance(start.x, start.y, plan.target.x, plan.target.y) ? " round mountains or sea" : "";
};

export const formatWaypointSummary = (plan: WaypointPlan): string => {
  const seconds = Math.max(1, Math.round(plan.totalDurationMs / 1000));
  const summaryParts: string[] = [];
  if (plan.expandCount > 0) summaryParts.push(`${plan.expandCount} expand`);
  if (plan.attackCount > 0) summaryParts.push(`${plan.attackCount} attack`);
  const costParts: string[] = [];
  if (plan.totalGold > 0) costParts.push(`${plan.totalGold} coin`);
  // Each claim is charged as it is sent, so the pool drops 10, then 20, … toward the total: say so, or "50 manpower"
  // read as a price that never matched the counter (first-15 playtest 2026-11-28).
  const each = plan.steps.length > 1 && new Set(plan.steps.map((step) => step.manpowerCost)).size === 1 ? plan.steps[0]?.manpowerCost : undefined;
  if (plan.totalManpower > 0) costParts.push(each ? `${plan.totalManpower} manpower (${each} per tile)` : `${plan.totalManpower} manpower`);
  costParts.push(`~${seconds}s`);
  // A route over unexplored ground assumes land there; the price moves when it turns out to be sea. Said up front: at
  // the end of the line it was cut off on a phone (fast playtest run 6, pt-explorer).
  const unexplored = plan.unexploredCount ? ` (${plan.unexploredCount} unexplored)` : "";
  return `${summaryParts.join(" + ")}${longWayNote(plan)}${unexplored} — ${unexplored ? "about " : ""}${costParts.join(", ")}`;
};

const prependWaypointAction = (view: TileMenuView, action: TileActionDef): void => {
  view.actions = [action, ...view.actions];
  view.tabs = ["actions", ...view.tabs.filter((tab) => tab !== "actions")];
};

// A waypoint's target tile can be off-screen or never explored (e.g. queued
// by a misclick just before signing in), leaving no way to select it and
// use "cancel_waypoint". Appending this on every tile's menu -- not just
// the waypoint's own target -- means any tile the player can currently
// select is enough to clear the whole queue. Skipped when already present:
// openSingleTileActionMenu injects into a view it then renders, which
// injects again.
const appendCancelAllWaypointsAction = (
  view: TileMenuView,
  state: Pick<ClientState, "waypoint">
): void => {
  if (state.waypoint.length === 0 || view.actions.some((action) => action.id === "cancel_all_waypoints")) return;
  view.actions.push({
    id: "cancel_all_waypoints",
    label: `Cancel All Waypoints (${state.waypoint.length})`,
    detail: "Clears your entire queued waypoint list, including any target you can't currently see."
  });
};

// Mutates view.actions/tabs to surface Cancel Waypoint when the tile is the
// a queued waypoint's target, and appends Cancel All Waypoints whenever the
// queue is non-empty. A distant enemy tile used to get an "Expand To &
// Attack" waypoint chain here too; that's now a march from a muster flag
// (March Attack rows, client-march-attack-actions.ts), and a neutral target
// gets "Expand To" (client-tile-action-neutral.ts).
export const injectWaypointActions = (view: TileMenuView, tile: Tile, state: Pick<ClientState, "waypoint">): void => {
  // Idempotent: renderTileActionMenu fires repeatedly for the same tile
  // (initial open + HUD re-render on every server tick), and March Attack
  // rows may since have been prepended above an injected Cancel Waypoint.
  const alreadyInjected = view.actions.some((action) => action.id === "cancel_waypoint" || action.id === "clear_waypoint_and_expand_here");
  // The head, or one waiting for an approval: it lets the others go first, and still has to offer the answer.
  const activeWaypoint = state.waypoint.find((entry, index) => (index === 0 || entry.pausedForAttack || entry.pausedForPrice) && entry.target.x === tile.x && entry.target.y === tile.y);
  if (!alreadyInjected && activeWaypoint) {
    prependWaypointAction(view, { id: "cancel_waypoint", label: "Cancel Waypoint", detail: formatWaypointSummary(activeWaypoint.plan) });
    // Parked on an attack nobody approved: the way to say yes sits above Cancel, or Cancel was the only answer offered.
    if (activeWaypoint.pausedForPrice) {
      prependWaypointAction(view, { id: "approve_waypoint_route", label: `Approve new route · ${activeWaypoint.plan.totalManpower.toLocaleString("en-US")} manpower`, detail: formatWaypointSummary(activeWaypoint.plan) });
    } else if (activeWaypoint.pausedForAttack) {
      prependWaypointAction(view, { id: "approve_waypoint_attack", label: "Approve attack", detail: formatWaypointSummary(activeWaypoint.plan) });
    }
  }
  appendCancelAllWaypointsAction(view, state);
};
