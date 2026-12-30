import { applyWelcomeBackMessage, resetWelcomeBack } from "../client-welcome-back/client-welcome-back.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerHintStateSender } from "../client-discovery-tips/client-hint-server-sync.js";
import { latestClientChangelogTimestamp } from "../client-changelog/client-changelog.js";
import { CLIENT_CHANGELOG_AUTO_OPENED_KEY } from "../client-changelog/client-changelog-auto-open.js";

// In-memory localStorage stand-in: these tests run in node, where the real one is absent.
const storedValues = new Map<string, string>();
vi.mock("../client-state/client-storage.js", () => ({
  storageGet: (key: string) => storedValues.get(key) ?? null,
  storageSet: (key: string, value: string) => void storedValues.set(key, value),
  storageRemove: (key: string) => void storedValues.delete(key)
}));
import {
  ACTIVITY_LOAD_FAILED_MESSAGE,
  ACTIVITY_REQUEST_TIMEOUT_MS,
  WORLD_PULSE_LOAD_FAILED_MESSAGE,
  acknowledgeActivitySeen,
  applyActivitySeenAcknowledgedMessage,
  applyPersonalActivityTimelineMessage,
  handleActivityDashboardMessage,
  releaseActivityRequestsOnDisconnect,
  requestPersonalActivity,
  requestWorldPulse
} from "./client-activity-dashboard-network.js";

// Server-bound hint-state writes (SET_HINT_STATE) the handler reports.
const sentHintPatches: unknown[] = [];
beforeEach(() => {
  storedValues.clear();
  sentHintPatches.length = 0;
  registerHintStateSender((patch) => sentHintPatches.push(patch));
});
afterEach(() => registerHintStateSender(() => undefined));

const makeState = () => ({
  activityDashboard: {
    open: false,
    chronicleOpen: false,
    loading: false,
    timeline: undefined as any,
    error: undefined as string | undefined,
    activeView: "YOURS" as const,
    worldPulse: undefined,
    worldPulseLoading: false,
    worldPulseError: undefined as string | undefined,
    updatesAutoOpenedThisSession: false,
    quietedSeasonId: "season-1", // every test but the first-login ones models a later login in season-1
    acknowledgedFor: 0,
    autoOpenedThisSession: false,
    scrollTopByView: {},
    updatesBaselineSeenAt: undefined as number | undefined
  },
  activitySeen: { lastActivitySeenAt: 0, lastActivitySeenSeasonId: "" },
  changelog: { open: false, seenAt: Date.now(), scrollTop: 0 },
  authSessionReady: true,
  profileSetupRequired: false,
  bridgeDebugSeasonId: "season-1",
  authEmail: "a@example.com",
  me: ""
});

const timelineWith = (overrides: Partial<Record<string, unknown>> = {}) => ({
  playerId: "p1",
  from: 0,
  to: 1_000,
  summary: { tilesClaimed: 0, tilesLost: 0, waystationsActivated: 0, townsCaptured: 0, townsLost: 0, buildingsCompleted: 0 },
  goldPlundered: 0,
  goldRaidedFromYou: 0,
  manpowerSpentAttacking: 0,
  cards: [],
  truncated: false,
  ...overrides
});

describe("requestPersonalActivity", () => {
  it("sends REQUEST_PERSONAL_ACTIVITY and sets loading", () => {
    const state = makeState();
    const sendGameMessage = vi.fn(() => true);
    requestPersonalActivity(state, { sendGameMessage, renderHud: vi.fn() });
    expect(state.activityDashboard.loading).toBe(true);
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "REQUEST_PERSONAL_ACTIVITY" }, expect.any(String));
  });

  it("does not send a second request while one is already in flight", () => {
    const state = makeState();
    state.activityDashboard.loading = true;
    const sendGameMessage = vi.fn(() => true);
    requestPersonalActivity(state, { sendGameMessage, renderHud: vi.fn() });
    expect(sendGameMessage).not.toHaveBeenCalled();
  });
});

// Regression: Chronicle "Yours" stuck on "Loading…" for the rest of the session
// once one REQUEST_PERSONAL_ACTIVITY went unanswered -- the in-flight guard was
// only ever cleared by a response, so every later open returned early.
describe("a Chronicle request that is never answered", () => {
  afterEach(() => vi.useRealTimers());

  it("does not stay loading when the request could not be sent, and the next open asks again", () => {
    const state = makeState();
    const sendGameMessage = vi.fn(() => false);
    requestPersonalActivity(state, { sendGameMessage, renderHud: vi.fn() });
    expect(state.activityDashboard.loading).toBe(false);
    expect(state.activityDashboard.error).toBeDefined();
    sendGameMessage.mockReturnValue(true);
    requestPersonalActivity(state, { sendGameMessage, renderHud: vi.fn() });
    expect(sendGameMessage).toHaveBeenCalledTimes(2);
    expect(state.activityDashboard.loading).toBe(true);
  });

  it("gives up after the timeout with a retryable error, so reopening Yours sends a fresh request", () => {
    vi.useFakeTimers();
    const state = makeState();
    const sendGameMessage = vi.fn(() => true);
    const renderHud = vi.fn();
    requestPersonalActivity(state, { sendGameMessage, renderHud });
    vi.advanceTimersByTime(ACTIVITY_REQUEST_TIMEOUT_MS);
    expect(state.activityDashboard.loading).toBe(false);
    expect(state.activityDashboard.error).toBeDefined();
    expect(renderHud).toHaveBeenCalled();
    requestPersonalActivity(state, { sendGameMessage, renderHud });
    expect(sendGameMessage).toHaveBeenCalledTimes(2);
  });

  it("an older request's timeout never cancels a newer one still in flight", () => {
    vi.useFakeTimers();
    const state = makeState();
    const deps = { sendGameMessage: vi.fn(() => true), renderHud: vi.fn() };
    requestPersonalActivity(state, deps);
    vi.advanceTimersByTime(ACTIVITY_REQUEST_TIMEOUT_MS / 2);
    handleActivityDashboardMessage({ type: "PERSONAL_ACTIVITY_TIMELINE", timeline: timelineWith() }, state, deps);
    requestPersonalActivity(state, deps);
    vi.advanceTimersByTime(ACTIVITY_REQUEST_TIMEOUT_MS / 2);
    expect(state.activityDashboard.loading).toBe(true);
    expect(state.activityDashboard.error).toBeUndefined();
  });

  it("a timeline that answers in time clears loading and no later error appears", () => {
    vi.useFakeTimers();
    const state = makeState();
    const deps = { sendGameMessage: vi.fn(() => true), renderHud: vi.fn() };
    requestPersonalActivity(state, deps);
    handleActivityDashboardMessage({ type: "PERSONAL_ACTIVITY_TIMELINE", timeline: timelineWith() }, state, deps);
    vi.advanceTimersByTime(ACTIVITY_REQUEST_TIMEOUT_MS);
    expect(state.activityDashboard.error).toBeUndefined();
  });

  it("a socket drop releases both Chronicle feeds so the next open refetches", () => {
    const state = makeState();
    const sendGameMessage = vi.fn(() => true);
    requestPersonalActivity(state, { sendGameMessage, renderHud: vi.fn() });
    requestWorldPulse(state, { sendGameMessage, renderHud: vi.fn() });
    releaseActivityRequestsOnDisconnect(state);
    expect(state.activityDashboard.loading).toBe(false);
    expect(state.activityDashboard.worldPulseLoading).toBe(false);
    requestPersonalActivity(state, { sendGameMessage, renderHud: vi.fn() });
    requestWorldPulse(state, { sendGameMessage, renderHud: vi.fn() });
    expect(sendGameMessage).toHaveBeenCalledTimes(4);
  });

  it("World news also gives up after the timeout instead of loading forever", () => {
    vi.useFakeTimers();
    const state = makeState();
    requestWorldPulse(state, { sendGameMessage: vi.fn(() => true), renderHud: vi.fn() });
    vi.advanceTimersByTime(ACTIVITY_REQUEST_TIMEOUT_MS);
    expect(state.activityDashboard.worldPulseLoading).toBe(false);
    expect(state.activityDashboard.worldPulseError).toBeDefined();
  });
});

describe("the dashboard on the first login of a season", () => {
  const firstLoginState = () => {
    const state = makeState();
    state.changelog.seenAt = 1; // returning player with release notes they have not read
    state.activityDashboard.quietedSeasonId = ""; // server has not recorded this season yet
    return state;
  };
  const deps = () => ({ sendGameMessage: vi.fn(), renderHud: vi.fn() });

  it("does not auto-open What's New, and records the season on the server", () => {
    const state = firstLoginState();
    applyPersonalActivityTimelineMessage({ timeline: timelineWith({ cards: [] }) }, state, deps());
    expect(state.activityDashboard.open).toBe(false);
    expect(state.activityDashboard.updatesAutoOpenedThisSession).toBe(false);
    expect(state.activityDashboard.quietedSeasonId).toBe("season-1");
    expect(sentHintPatches).toEqual([{ dashboardQuietedSeasonId: "season-1" }]);
  });

  it("does not auto-open the Yours briefing either, even with unseen activity", () => {
    const state = firstLoginState();
    state.activitySeen.lastActivitySeenAt = 500;
    applyPersonalActivityTimelineMessage({ timeline: timelineWith({ cards: [{ kind: "COMBAT", occurredAt: 900 }] }) }, state, deps());
    expect(state.activityDashboard.open).toBe(false);
    expect(state.activityDashboard.autoOpenedThisSession).toBe(false);
  });

  it("opens the Chronicle on Yours on the next login in that season (server now holds the season)", () => {
    const state = firstLoginState();
    state.activityDashboard.quietedSeasonId = "season-1"; // INIT.player.dashboardQuietedSeasonId on the next login
    applyPersonalActivityTimelineMessage({ timeline: timelineWith({ cards: [] }) }, state, deps());
    expect(state.activityDashboard.open).toBe(true);
    expect(state.activityDashboard.activeView).toBe("YOURS");
    expect(sentHintPatches).toEqual([]);
  });

  it("is quiet again on the first login of the following season", () => {
    const state = firstLoginState();
    state.activityDashboard.quietedSeasonId = "season-1";
    state.bridgeDebugSeasonId = "season-2";
    applyPersonalActivityTimelineMessage({ timeline: timelineWith({ cards: [] }) }, state, deps());
    expect(state.activityDashboard.open).toBe(false);
    expect(sentHintPatches).toEqual([{ dashboardQuietedSeasonId: "season-2" }]);
  });

  it("never quiets on an unknown season id", () => {
    const state = firstLoginState();
    state.bridgeDebugSeasonId = "";
    applyPersonalActivityTimelineMessage({ timeline: timelineWith({ cards: [] }) }, state, deps());
    expect(state.activityDashboard.open).toBe(true);
    expect(sentHintPatches).toEqual([]);
  });
});

describe("applyPersonalActivityTimelineMessage", () => {
  it("stores the timeline and clears loading", () => {
    const state = makeState();
    state.activityDashboard.loading = true;
    const renderHud = vi.fn();
    applyPersonalActivityTimelineMessage({ timeline: timelineWith() }, state, { sendGameMessage: vi.fn(), renderHud });
    expect(state.activityDashboard.loading).toBe(false);
    expect(state.activityDashboard.timeline).toBeDefined();
    expect(renderHud).toHaveBeenCalled();
  });

  it("auto-opens once per session when there is unseen activity newer than the watermark", () => {
    const state = makeState();
    state.activitySeen.lastActivitySeenAt = 500;
    const timeline = timelineWith({ cards: [{ kind: "COMBAT", occurredAt: 900 }] });
    applyPersonalActivityTimelineMessage({ timeline }, state, { sendGameMessage: vi.fn(), renderHud: vi.fn() });
    expect(state.activityDashboard.open).toBe(true);
    expect(state.activityDashboard.autoOpenedThisSession).toBe(true);
  });

  it("opens on overnight losses in a browser that never opened the Updates tab, and starts its release notes at the current release", () => {
    // Fast playtest run 2 (2026-12-28): the missing watermark passed for a first visit on every login, so a player who
    // lost his only town overnight saw no report.
    const state = makeState();
    state.changelog.seenAt = 0;
    state.authSessionReady = true;
    state.activitySeen.lastActivitySeenAt = 500;
    const timeline = timelineWith({ cards: [{ kind: "COMBAT", occurredAt: 900 }] });
    applyPersonalActivityTimelineMessage({ timeline }, state, { sendGameMessage: vi.fn(), renderHud: vi.fn() });
    expect(state.activityDashboard.open).toBe(true);
    expect(state.activityDashboard.activeView).toBe("YOURS");
    expect(state.changelog.seenAt).toBe(latestClientChangelogTimestamp());
  });

  it("never auto-opens for a first-time visitor (activity or release notes)", () => {
    const state = makeState();
    state.changelog.seenAt = 0;
    state.activityDashboard.quietedSeasonId = "";
    const timeline = timelineWith({ cards: [{ kind: "COMBAT", occurredAt: 900 }] });
    const renderHud = vi.fn();
    applyPersonalActivityTimelineMessage({ timeline }, state, { sendGameMessage: vi.fn(), renderHud });
    expect(state.activityDashboard.open).toBe(false);
    expect(state.activityDashboard.autoOpenedThisSession).toBe(false);
    expect(state.activityDashboard.updatesAutoOpenedThisSession).toBe(false);
    expect(renderHud).toHaveBeenCalled();
  });

  it("does not auto-open a second time in the same session, even with newer activity", () => {
    const state = makeState();
    state.activityDashboard.autoOpenedThisSession = true;
    const timeline = timelineWith({ cards: [{ kind: "COMBAT", occurredAt: 900 }] });
    applyPersonalActivityTimelineMessage({ timeline }, state, { sendGameMessage: vi.fn(), renderHud: vi.fn() });
    expect(state.activityDashboard.open).toBe(false);
  });

  it("does not auto-open when every card is already older than the watermark", () => {
    const state = makeState();
    state.activitySeen.lastActivitySeenAt = 1_000;
    const timeline = timelineWith({ cards: [{ kind: "COMBAT", occurredAt: 500 }] });
    applyPersonalActivityTimelineMessage({ timeline }, state, { sendGameMessage: vi.fn(), renderHud: vi.fn() });
    expect(state.activityDashboard.open).toBe(false);
  });

  it("does not auto-open for an empty timeline", () => {
    const state = makeState();
    applyPersonalActivityTimelineMessage({ timeline: timelineWith({ cards: [] }) }, state, { sendGameMessage: vi.fn(), renderHud: vi.fn() });
    expect(state.activityDashboard.open).toBe(false);
  });
});

describe("acknowledgeActivitySeen", () => {
  it("sends the timeline's `to` as seenAt with the current season id", () => {
    const state = makeState();
    state.activityDashboard.timeline = timelineWith({ to: 5_000 });
    const sendGameMessage = vi.fn(() => true);
    acknowledgeActivitySeen(state, "season-9", { sendGameMessage, renderHud: vi.fn() });
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "ACKNOWLEDGE_ACTIVITY_SEEN", seenAt: 5_000, seasonId: "season-9" });
    expect(state.activityDashboard.acknowledgedFor).toBe(5_000);
  });

  it("is idempotent -- does not re-send once already acknowledged for this timeline", () => {
    const state = makeState();
    state.activityDashboard.timeline = timelineWith({ to: 5_000 });
    state.activityDashboard.acknowledgedFor = 5_000;
    const sendGameMessage = vi.fn(() => true);
    acknowledgeActivitySeen(state, "season-9", { sendGameMessage, renderHud: vi.fn() });
    expect(sendGameMessage).not.toHaveBeenCalled();
  });

  it("does nothing without a live current season id (avoids a guaranteed ACTIVITY_SEEN_SEASON_MISMATCH)", () => {
    const state = makeState();
    state.activityDashboard.timeline = timelineWith({ to: 5_000 });
    const sendGameMessage = vi.fn(() => true);
    acknowledgeActivitySeen(state, "", { sendGameMessage, renderHud: vi.fn() });
    expect(sendGameMessage).not.toHaveBeenCalled();
  });
});

describe("applyActivitySeenAcknowledgedMessage", () => {
  it("updates the local watermark from the server's echoed values", () => {
    const state = makeState();
    applyActivitySeenAcknowledgedMessage({ lastActivitySeenAt: 5_000, lastActivitySeenSeasonId: "season-9" }, state);
    expect(state.activitySeen).toEqual({ lastActivitySeenAt: 5_000, lastActivitySeenSeasonId: "season-9" });
  });
});

describe("handleActivityDashboardMessage", () => {
  it("handles PERSONAL_ACTIVITY_TIMELINE and returns true", () => {
    const state = makeState();
    const handled = handleActivityDashboardMessage({ type: "PERSONAL_ACTIVITY_TIMELINE", timeline: timelineWith() }, state, {
      sendGameMessage: vi.fn(),
      renderHud: vi.fn()
    });
    expect(handled).toBe(true);
    expect(state.activityDashboard.timeline).toBeDefined();
  });

  it("handles ACTIVITY_SEEN_ACKNOWLEDGED and returns true", () => {
    const state = makeState();
    const renderHud = vi.fn();
    const handled = handleActivityDashboardMessage(
      { type: "ACTIVITY_SEEN_ACKNOWLEDGED", lastActivitySeenAt: 1, lastActivitySeenSeasonId: "s" },
      state,
      { sendGameMessage: vi.fn(), renderHud }
    );
    expect(handled).toBe(true);
    // Regression (playtest 2026-11-18): the Chronicle badge kept its unread count until an unrelated redraw.
    expect(renderHud).toHaveBeenCalledTimes(1);
  });

  it("intercepts only its own ERROR code and clears loading, showing the retry hint rather than the server's text", () => {
    const state = makeState();
    state.activityDashboard.loading = true;
    const handled = handleActivityDashboardMessage(
      { type: "ERROR", code: "ACTIVITY_TIMELINE_UNAVAILABLE", message: "personal activity timeline timed out after 10000ms" },
      state,
      { sendGameMessage: vi.fn(), renderHud: vi.fn() }
    );
    expect(handled).toBe(true);
    expect(state.activityDashboard.loading).toBe(false);
    expect(state.activityDashboard.error).toBe(ACTIVITY_LOAD_FAILED_MESSAGE);
  });

  it("shows World news failures as the retry hint, not the server's text", () => {
    const state = makeState();
    state.activityDashboard.worldPulseLoading = true;
    handleActivityDashboardMessage(
      { type: "ERROR", code: "WORLD_PULSE_UNAVAILABLE", message: "world pulse timed out after 10000ms" },
      state,
      { sendGameMessage: vi.fn(), renderHud: vi.fn() }
    );
    expect(state.activityDashboard.worldPulseLoading).toBe(false);
    expect(state.activityDashboard.worldPulseError).toBe(WORLD_PULSE_LOAD_FAILED_MESSAGE);
  });

  it("leaves every other ERROR code unhandled, for the generic ERROR handler to process", () => {
    const state = makeState();
    const handled = handleActivityDashboardMessage({ type: "ERROR", code: "SOME_OTHER_ERROR" }, state, {
      sendGameMessage: vi.fn(),
      renderHud: vi.fn()
    });
    expect(handled).toBe(false);
  });

  it("returns false for unrelated message types", () => {
    const state = makeState();
    expect(handleActivityDashboardMessage({ type: "TILE_DELTA" }, state, { sendGameMessage: vi.fn(), renderHud: vi.fn() })).toBe(false);
  });
});

describe("a returning player with unread events and unread release notes", () => {
  const returningState = () => {
    const state = makeState();
    state.changelog.seenAt = 1; // release notes they have not read
    state.activitySeen.lastActivitySeenAt = 500;
    return state;
  };
  const raided = () => timelineWith({ cards: [{ kind: "TERRITORY_FLIP_GROUP", direction: "LOST", occurredAt: 900 }] });
  const deps = () => ({ sendGameMessage: vi.fn(), renderHud: vi.fn() });

  it("opens on Yours, not on Updates", () => {
    const state = returningState();
    applyPersonalActivityTimelineMessage({ timeline: raided() }, state, deps());
    expect(state.activityDashboard.open).toBe(true);
    expect(state.activityDashboard.activeView).toBe("YOURS");
  });

  it("a second timeline response before the HUD shows the briefing keeps it on Yours", () => {
    const state = returningState();
    applyPersonalActivityTimelineMessage({ timeline: raided() }, state, deps());
    applyPersonalActivityTimelineMessage({ timeline: raided() }, state, deps());
    expect(state.activityDashboard.activeView).toBe("YOURS");
  });

  it("does not open Updates while events in the timeline are still unread", () => {
    const state = returningState();
    state.activityDashboard.autoOpenedThisSession = true; // the Yours briefing was already used this session
    applyPersonalActivityTimelineMessage({ timeline: raided() }, state, deps());
    expect(state.activityDashboard.open).toBe(false);
    expect(state.activityDashboard.updatesAutoOpenedThisSession).toBe(false);
  });

  it("unseen release notes open the Chronicle on Yours, not Updates, once the timeline is read", () => {
    const state = returningState();
    state.activitySeen.lastActivitySeenAt = 950;
    applyPersonalActivityTimelineMessage({ timeline: raided() }, state, deps());
    expect(state.activityDashboard.open).toBe(true);
    expect(state.activityDashboard.activeView).toBe("YOURS");
  });

  it("the same unseen release notes do not reopen the Chronicle on the next page load", () => {
    const firstLoad = returningState();
    firstLoad.activitySeen.lastActivitySeenAt = 950;
    applyPersonalActivityTimelineMessage({ timeline: raided() }, firstLoad, deps());
    expect(firstLoad.activityDashboard.open).toBe(true);
    expect(firstLoad.changelog.seenAt).toBe(1); // the notes are still unseen: Updates keeps its badge

    const nextLoad = returningState(); // a fresh page load: per-session flags reset
    nextLoad.activitySeen.lastActivitySeenAt = 950;
    applyPersonalActivityTimelineMessage({ timeline: raided() }, nextLoad, deps());
    expect(nextLoad.activityDashboard.open).toBe(false);
  });

  it("newer release notes than the last auto-open still open the Chronicle", () => {
    storedValues.set(CLIENT_CHANGELOG_AUTO_OPENED_KEY, "2");
    const state = returningState();
    state.activitySeen.lastActivitySeenAt = 950;
    applyPersonalActivityTimelineMessage({ timeline: raided() }, state, deps());
    expect(state.activityDashboard.open).toBe(true);
  });
});

// Regression (fast playtest run 6, pt-grandparent): after a quiet night the game opened on the bare map.
describe("a night away with no activity", () => {
  const back = (elapsedMs: number, at: number): void => {
    resetWelcomeBack();
    applyWelcomeBackMessage({ type: "WELCOME_BACK", elapsedMs, goldEarned: 92, manpowerRefilled: 1_890, flagsDrawn: 0, incomeCapped: false, at });
  };
  const opensAfter = (seenAt = 0): boolean => {
    const state = makeState();
    state.activitySeen.lastActivitySeenAt = seenAt;
    applyPersonalActivityTimelineMessage({ timeline: timelineWith() }, state as never, { sendGameMessage: vi.fn(() => true), renderHud: vi.fn() });
    return state.activityDashboard.open;
  };
  afterEach(() => resetWelcomeBack());

  it("opens the Chronicle once it was 8 hours or more", () => {
    back(22 * 3_600_000, 500);
    expect(opensAfter()).toBe(true);
    back(2 * 3_600_000, 500);
    expect(opensAfter()).toBe(false);
  });
  it("not again for a summary already seen", () => {
    back(22 * 3_600_000, 500);
    expect(opensAfter(600)).toBe(false);
  });
});
