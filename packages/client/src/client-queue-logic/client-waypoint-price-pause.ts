// Expand To re-plans its route after every tile. When the drone showed that the way across was sea, a march approved at
// 890 manpower turned round and went the long way for 2,885, spending 375 on tiles the player never picked before it
// said a word (fast playtest run 2, 2026-12-28, pt-explorer). What is left may now cost no more than what was left of
// the approved price, give or take a small detour; anything dearer waits for a new yes.
import type { ClientWaypoint } from "../client-state/client-state.js";

/** A detour this much dearer than the price agreed goes ahead: a few tiles, or a quarter of a long march. */
export const WAYPOINT_PRICE_SLACK_MANPOWER = 100;
export const WAYPOINT_PRICE_SLACK_SHARE = 0.25;

type PricedWaypoint = Pick<ClientWaypoint, "target" | "plan" | "quotedManpower" | "pausedForPrice" | "trackBarbarian" | "agreedSteps">;
type PushFeed = (message: string, type?: "combat" | "mission" | "error" | "info" | "alliance" | "tech", severity?: "info" | "success" | "warn" | "error") => void;

export const waypointPriceJumped = (quoted: number, needed: number): boolean =>
  needed > quoted + Math.max(WAYPOINT_PRICE_SLACK_MANPOWER, quoted * WAYPOINT_PRICE_SLACK_SHARE);

/**
 * Parks the waypoint, telling the player once, while its fresh plan costs clearly more than agreed; it resumes when the
 * route is cheap again or the player approves. The agreed price falls as the route shortens, so small detours can't add up.
 * A chase follows its target and has no fixed price. `pricesKnown`: false until the first PLAYER_UPDATE after a load, when
 * every tile still looks base-priced; such a plan is no reason to lower what was agreed.
 */
export const pauseWaypointForHigherPrice = (waypoint: PricedWaypoint, pushFeed: PushFeed, pricesKnown = true, reasonFor?: (agreed: ClientWaypoint["agreedSteps"]) => string | undefined): boolean => {
  const needed = waypoint.plan.totalManpower;
  if (waypoint.trackBarbarian || !waypoint.plan.reachable) return false;
  const quoted = waypoint.quotedManpower;
  if (quoted !== undefined && waypointPriceJumped(quoted, needed)) {
    if (!waypoint.pausedForPrice) {
      const { x, y } = waypoint.target;
      const reason = reasonFor?.(waypoint.agreedSteps);
      pushFeed(`Expansion to (${x}, ${y}) is waiting${reason ? `: ${reason}` : ""}. The rest of the way is now ${waypoint.plan.steps.length} tiles and costs ${needed} manpower, not ${quoted}. Approve or cancel it on its tile.`, "info", "warn");
    }
    waypoint.pausedForPrice = true;
    return true;
  }
  waypoint.pausedForPrice = false;
  // The route the agreed price is for: a dearer one let through as a small detour is not it, or the reason would be lost.
  if (waypoint.agreedSteps === undefined || quoted === undefined || needed <= quoted) waypoint.agreedSteps = waypoint.plan.steps;
  if (pricesKnown) waypoint.quotedManpower = quoted === undefined ? needed : Math.min(quoted, needed);
  return false;
};
