// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  WAYSTATION_POPUP_PENDING_DASHBOARD_GRACE_MS,
  resetWaystationPopupGateForTests,
  showWaystationActivationOverlayWhenClear,
  type WaystationPopupGateState
} from "./client-waystation-activation-gate.js";
import type { WaystationActivationInfo } from "./client-waystation-activation.js";

// A returning player logging in: the personal-activity
// request that opens the dashboard / What's New is still in flight.
const returningPlayerState = (): WaystationPopupGateState =>
  ({
    authSessionReady: true,
    profileSetupRequired: false,
    changelog: { open: false },
    needsSeasonJoin: false,
    joinSeasonOverlayOpen: false,
    respawnOverlayOpen: false,
    seasonWinner: undefined,
    seasonEndDismissed: false,
    afcModuleLandings: new Map(),
    afcJoinDrop: { phase: "idle" },
    activityDashboard: { open: false, loading: true }
  }) as unknown as WaystationPopupGateState;

const info: WaystationActivationInfo = {
  x: 3,
  y: 4,
  grantedEffect: "MANPOWER",
  revealedTown: false,
  grantedManpower: 100,
  onJumpToLocation: () => undefined
};

const popup = (): HTMLElement | null => document.getElementById("waystation-activation-overlay");

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = "";
  resetWaystationPopupGateForTests();
});

afterEach(() => {
  resetWaystationPopupGateForTests();
  vi.useRealTimers();
});

describe("showWaystationActivationOverlayWhenClear", () => {
  it("holds the popup while the dashboard (What's New) is still loading in, then shows it after the dashboard is dismissed", () => {
    const state = returningPlayerState();
    showWaystationActivationOverlayWhenClear(info, state);
    expect(popup()).toBeNull(); // before the dashboard opens

    state.activityDashboard.loading = false;
    state.activityDashboard.open = true; // What's New opens
    vi.advanceTimersByTime(1_000);
    expect(popup()).toBeNull(); // never painted over it

    state.activityDashboard.open = false; // player clicks What's New away
    vi.advanceTimersByTime(500);
    expect(popup()).not.toBeNull();
  });

  it("shows immediately when no dialog is open or pending", () => {
    const state = returningPlayerState();
    state.activityDashboard.loading = false;
    showWaystationActivationOverlayWhenClear(info, state);
    expect(popup()).not.toBeNull();
  });

  it("gives up waiting on a dropped activity request after the grace period", () => {
    const state = returningPlayerState();
    showWaystationActivationOverlayWhenClear(info, state);
    vi.advanceTimersByTime(WAYSTATION_POPUP_PENDING_DASHBOARD_GRACE_MS + 1_000);
    expect(popup()).not.toBeNull();
  });

  it("holds the popup while the AFC drop animation plays, then shows it once the AFC lands", () => {
    const state = returningPlayerState();
    state.activityDashboard.loading = false;
    state.afcJoinDrop.phase = "playing";
    showWaystationActivationOverlayWhenClear(info, state);
    expect(popup()).toBeNull();
    vi.advanceTimersByTime(2_000);
    expect(popup()).toBeNull(); // never painted over the landing

    state.afcJoinDrop.phase = "done";
    vi.advanceTimersByTime(500);
    expect(popup()).not.toBeNull();
  });

  it("does not hold the popup while the drop is only waiting for an off-screen AFC (can last minutes)", () => {
    const state = returningPlayerState();
    state.activityDashboard.loading = false;
    state.afcJoinDrop.phase = "waiting";
    showWaystationActivationOverlayWhenClear(info, state);
    expect(popup()).not.toBeNull();
  });
});

// Playtest 2026-11-18: a Discovered tip still queued (held behind an open screen) showed after the Activated card.
describe("Waystation Activated card and the queued Discovered tip", () => {
  it("drops a queued Waystation Discovered tip when the Activated card is shown", () => {
    vi.stubGlobal("localStorage", window.localStorage);
    const state = { ...returningPlayerState(), activityDashboard: { open: false, loading: false }, discoveryTipQueue: ["TOWN", "WAYSTATION"], authEmail: "" } as unknown as WaystationPopupGateState;
    showWaystationActivationOverlayWhenClear(info, state);
    expect(popup()).not.toBeNull();
    expect(state.discoveryTipQueue).toEqual(["TOWN"]);
    vi.unstubAllGlobals();
  });
});
