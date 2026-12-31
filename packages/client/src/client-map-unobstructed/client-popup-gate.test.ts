import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { createBriefingPendingCheck, createPopupBlockedCheck, POPUP_PENDING_DASHBOARD_GRACE_MS, type PopupGateState } from "./client-popup-gate.js";

describe("waiting for the return briefing", () => {
  it("holds a popup until the report answers, also in a browser with no release-notes watermark", () => {
    // Fast playtest run 2 (2026-12-28): a missing watermark skipped the wait, so a House's demand came before the news of a lost town.
    const state = createInitialState() as unknown as PopupGateState;
    state.authSessionReady = true;
    state.changelog.seenAt = 0;
    state.activityDashboard.loading = true;
    const gate = createPopupBlockedCheck();
    expect(gate.isBlocked(state, 1_000)).toBe(true);
    state.activityDashboard.loading = false;
    expect(gate.isBlocked(state, 1_200)).toBe(false);
  });

  it("gives up after the grace, so a lost answer never silences popups", () => {
    const check = createBriefingPendingCheck();
    expect(check.isPending({ loading: true }, 0)).toBe(true);
    expect(check.isPending({ loading: true }, POPUP_PENDING_DASHBOARD_GRACE_MS)).toBe(false);
  });
});
