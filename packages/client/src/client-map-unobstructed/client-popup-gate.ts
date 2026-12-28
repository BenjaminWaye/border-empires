import type { ClientState } from "../client-state/client-state.js";
import { isAfcModuleLandingPlaying } from "../client-afc-module-delivery/client-afc-module-delivery-detect.js";
import { isMapUnobstructed, type MapUnobstructedState } from "./client-map-unobstructed.js";

// Popups appended to <body> (waystation captured) share
// or exceed the Activity dashboard's z-index, so showing one while the
// dashboard is open -- or just before it opens, since the dashboard waits on
// the personal-activity response -- paints it on top of What's New. Each
// popup holds itself until nothing else is open or about to open. It also
// waits while the AFC drop animation or a module landing is playing, so a popup never paints over
// the landing. Not while the drop is merely "waiting": that phase can last
// minutes (AFC off-screen, AFC_JOIN_FALLBACK_REVEAL_MS) and fires for AFCs
// commissioned mid-game too, and a dialog that holds it is already covered by
// isMapUnobstructed.

export type PopupGateState = MapUnobstructedState & Pick<ClientState, "changelog" | "afcJoinDrop" | "afcModuleLandings"> & { activityDashboard: { open: boolean; chronicleOpen?: boolean; loading: boolean } };

/** Upper bound on waiting for the personal-activity response, so a dropped request can't suppress a popup forever. */
export const POPUP_PENDING_DASHBOARD_GRACE_MS = 10_000;

/**
 * Whether the return briefing (the Chronicle, opened by the answer to REQUEST_PERSONAL_ACTIVITY) is still on its way.
 * Each check keeps its own "pending since" clock, so independent popups don't share (and reset) each other's grace window.
 */
export const createBriefingPendingCheck = (): { isPending: (dashboard: { loading: boolean }, nowMs?: number) => boolean; reset: () => void } => {
  let pendingSince: number | null = null;
  return {
    isPending: (dashboard, nowMs = Date.now()) => {
      if (!dashboard.loading) {
        pendingSince = null;
        return false;
      }
      pendingSince ??= nowMs;
      return nowMs - pendingSince < POPUP_PENDING_DASHBOARD_GRACE_MS;
    },
    reset: () => {
      pendingSince = null;
    }
  };
};

/** Returns a blocked-check for one popup, with its own briefing clock. */
export const createPopupBlockedCheck = (): { isBlocked: (state: PopupGateState, nowMs?: number) => boolean; reset: () => void } => {
  const briefing = createBriefingPendingCheck();
  return {
    isBlocked: (state, nowMs = Date.now()) => !isMapUnobstructed(state) || state.afcJoinDrop.phase === "playing" || isAfcModuleLandingPlaying(state.afcModuleLandings) || briefing.isPending(state.activityDashboard, nowMs),
    reset: briefing.reset
  };
};
