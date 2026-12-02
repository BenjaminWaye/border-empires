import { AUTH_BUSY_DIAGNOSTICS_THRESHOLD_MS, RECONNECT_OVERLAY_GRACE_MS } from "../client-constants.js";
import type { ClientState } from "../client-state/client-state.js";
import { deployCountdownLabel } from "../client-deploy-countdown/client-deploy-countdown.js";

export type MapLoadingView = {
  title: string;
  meta: string;
  showRetry: boolean;
  showReload: boolean;
  showReportBug: boolean;
  tone: "normal" | "warn";
};

// Whether the full-screen map-loading overlay should be shown at all. Kept
// separate from buildMapLoadingView (which only decides what it says once
// shown) so the RECONNECT_OVERLAY_GRACE_MS debounce is unit-testable on its
// own: a backgrounded tab's socket reconnecting in place usually resolves in
// well under a second, and covering the whole game with this overlay for
// every one of those blips is worse than the disconnect itself. Skips the
// grace entirely on the very first boot (hasEverInitialized === false),
// since there's nothing on screen yet to protect.
//
// A player who hasn't joined the season yet has no tiles by design, so
// firstChunkAt legitimately stays 0 the whole time the join-season overlay
// is up -- both branches of it: the SEASON_PENDING countdown/lobby
// (state.seasonPending) AND the plain "Join Season X?" prompt shown once
// the season is already active but the player just hasn't clicked join yet
// (state.needsSeasonJoin && state.joinSeasonOverlayOpen, see
// client-join-season-overlay.ts's `visible` check -- seasonPending is a
// stricter subset of this, not a separate condition). Without this check
// both cases read as a stalled map sync and fire the "Map sync stalled"
// warning, which is a false alarm, not a real sync failure -- the
// join-season overlay is already covering the screen with its own explicit
// state at that point, so this overlay has nothing useful to add.
export const isMapLoadingOverlayActive = (
  state: Pick<
    ClientState,
    "connection" | "firstChunkAt" | "hasEverInitialized" | "disconnectedSince" | "seasonPending" | "needsSeasonJoin" | "joinSeasonOverlayOpen"
  > & { houseLandless?: boolean | undefined },
  now: number = Date.now()
): boolean => {
  if (state.seasonPending || (state.needsSeasonJoin && state.joinSeasonOverlayOpen)) return false;
  // The same holds once the player closes the join card ("Wait for the next
  // contest", or the close button): they still have no land by choice, and
  // the reopen button is their way back. Only an initialized session counts,
  // so a real disconnect still shows its overlay.
  if (state.needsSeasonJoin && state.connection === "initialized") return false;
  // A House with no land has no nearby land to load: chunks stay at 0, and the overlay timed out to "Map sync
  // stalled" on top of the "Your empire fell" + Redeploy card, so a knock-out read as a sync bug (playtest run 6,
  // pt-optimiser). The server's live landless flag decides; that card is the screen's state.
  if (state.houseLandless === true && state.connection === "initialized") return false;
  const rawActive = state.connection !== "initialized" || state.firstChunkAt === 0;
  if (!rawActive) return false;
  if (!state.hasEverInitialized) return true;
  if (state.disconnectedSince <= 0) return true;
  return now - state.disconnectedSince >= RECONNECT_OVERLAY_GRACE_MS;
};

// Elapsed-time thresholds for escalating the connecting/securing-session
// overlay. With suspend off on staging+prod, a warm login completes in <5s,
// so >8s is already abnormal — show a soft hint but keep the tone normal so
// we don't terrify users on a flaky-network blip. After 25s with no auth
// progress, expose explicit recovery actions (retry, reload, diagnostics).
// Decoupled from the server-side watchdog (which fires at 30s) on purpose:
// these are pure UX timings that don't require the server to be dead.
// SOFT_HINT_THRESHOLD_MS is shared with the earlier client-auth-ui.ts busy
// modal (see AUTH_BUSY_DIAGNOSTICS_THRESHOLD_MS in client-constants.ts) so
// the "past 8s is abnormal" judgment call lives in exactly one place.
const SOFT_HINT_THRESHOLD_MS = AUTH_BUSY_DIAGNOSTICS_THRESHOLD_MS;
const ACTION_AFFORDANCE_THRESHOLD_MS = 25_000;

const buildBaseMapLoadingView = (
  state: Pick<
    ClientState,
    | "connection"
    | "firstChunkAt"
    | "mapLoadStartedAt"
    | "chunkFullCount"
    | "authSessionReady"
    | "authRetrying"
    | "authRetryAttempt"
    | "authRetryNextAt"
    | "authBusyTitle"
    | "authBusyDetail"
    | "serverDeploying"
  > &
    Partial<Pick<ClientState, "deployStatus">>,
  wsUrl: string,
  now: number = Date.now()
): MapLoadingView => {
  const startAt = state.mapLoadStartedAt || now;
  const elapsedMs = Math.max(0, now - startAt);
  const elapsedSeconds = (elapsedMs / 1000).toFixed(1);
  const retryInSeconds = state.authRetryNextAt > now ? Math.ceil((state.authRetryNextAt - now) / 1000) : 0;
  const baseRetryMeta = state.authBusyDetail || "Waiting for the realtime server to become available.";
  const retryMeta =
    state.authRetrying && state.authRetryAttempt > 0 && !/\bAttempt \d+/.test(baseRetryMeta)
      ? `${baseRetryMeta}${
          retryInSeconds > 0 ? ` Attempt ${state.authRetryAttempt} starts in ${retryInSeconds}s.` : ` Attempt ${state.authRetryAttempt} is starting now.`
        }`
      : baseRetryMeta;
  if (state.connection === "disconnected") {
    if (state.serverDeploying) {
      return {
        title: "Server update in progress",
        meta: "Reconnecting automatically — updates usually complete in 1–2 minutes.",
        showRetry: false,
        showReload: false,
        showReportBug: false,
        tone: "normal"
      };
    }
    if (state.authRetrying) {
      return {
        title: state.authBusyTitle || "Realtime simulation unavailable",
        meta: retryMeta,
        showRetry: true,
        showReload: true,
        showReportBug: true,
        tone: "warn"
      };
    }
    return {
      title: "Disconnected from server",
      meta: "Retrying connection...",
      showRetry: false,
      showReload: false,
      showReportBug: false,
      tone: "normal"
    };
  }
  if (state.connection === "connecting") {
    if (state.serverDeploying) {
      return {
        title: "Reconnecting after update...",
        meta: "Waiting for the updated server to come back online.",
        showRetry: false,
        showReload: false,
        showReportBug: false,
        tone: "normal"
      };
    }
    return {
      title: "Connecting to server...",
      meta: "Retrying connection...",
      showRetry: false,
      showReload: false,
      showReportBug: false,
      tone: "normal"
    };
  }
  if (state.connection === "connected" || (state.connection === "initialized" && state.firstChunkAt === 0)) {
    if (!state.authSessionReady && state.authRetrying) {
      return {
        title: state.authBusyTitle || "Securing session",
        meta: retryMeta,
        showRetry: true,
        showReload: true,
        showReportBug: true,
        tone: "warn"
      };
    }
    if (state.connection === "initialized" && state.authSessionReady && state.firstChunkAt === 0 && elapsedMs >= SOFT_HINT_THRESHOLD_MS) {
      return {
        title: "Map sync stalled",
        meta: "Your session initialized, but nearby land has not arrived from the server. Retry now or reload the client.",
        showRetry: true,
        showReload: true,
        showReportBug: true,
        tone: "warn"
      };
    }
    // Connected but still waiting on auth/sync. With no explicit error we'd
    // normally show the friendly "Syncing empire..." copy forever; the staging
    // event-loop stalls fall into exactly this gap (no error fires, the auth
    // ACK is just delayed). Escalate after SOFT/ACTION thresholds so the user
    // knows they're not crazy and can recover without waiting 80s+.
    const stuckOnAuth = !state.authSessionReady;
    if (stuckOnAuth && elapsedMs >= ACTION_AFFORDANCE_THRESHOLD_MS) {
      return {
        title: state.authBusyTitle || "Securing session",
        meta: `The server hasn't acknowledged sign-in in ${elapsedSeconds}s. It may be restarting (~90s) — try again or report a bug.`,
        showRetry: true,
        showReload: true,
        showReportBug: true,
        tone: "warn"
      };
    }
    if (stuckOnAuth && elapsedMs >= SOFT_HINT_THRESHOLD_MS) {
      return {
        title: state.authBusyTitle || "Securing session",
        meta: `Login is taking longer than usual (${elapsedSeconds}s). Hang on…`,
        showRetry: false,
        showReload: false,
        // Diagnostics only (no retry/reload yet) — a slow-but-not-yet-dead
        // auth wait is exactly the window we most want a bundle from: past
        // SOFT_HINT (8s, abnormal for a warm login) but before
        // ACTION_AFFORDANCE (25s, where retry/reload appear). Waiting until
        // 25s to offer diagnostics meant anything in the 8-25s band (a very
        // common slow-login shape) had no way to grab logs.
        showReportBug: true,
        tone: "normal"
      };
    }
    return {
      title: state.authSessionReady ? "Loading nearby land..." : "Syncing empire...",
      meta: state.authSessionReady
        ? `Elapsed ${elapsedSeconds}s · chunks ${state.chunkFullCount}`
        : (state.authBusyDetail || `Connected to ${wsUrl}`),
      showRetry: false,
      showReload: false,
      showReportBug: false,
      tone: "normal"
    };
  }
  return {
    title: "Loading world...",
    meta: "Finalizing map render...",
    showRetry: false,
    showReload: false,
    showReportBug: false,
    tone: "normal"
  };
};

type MapLoadingViewState = Parameters<typeof buildBaseMapLoadingView>[0];

export const buildMapLoadingView = (state: MapLoadingViewState, wsUrl: string, now: number = Date.now()): MapLoadingView => {
  const view = buildBaseMapLoadingView(state, wsUrl, now);
  // A running deploy (from /__deploy_status.json) replaces the offline copy
  // with a countdown; any Retry/Reload the outage already offers stays.
  const countdown = deployCountdownLabel(state, now);
  return countdown ? { ...view, title: countdown, meta: "Reconnecting automatically…", tone: "normal" } : view;
};
