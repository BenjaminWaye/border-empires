// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LANDING_WAIT_DELAY_MS,
  LANDING_WAIT_FALLBACK_DELAY_MS,
  REDEPLOY_BUTTON_TEXT,
  REDEPLOY_RETRY_MS,
  REDEPLOY_TITLE,
  resetLandingWaitForTests,
  syncLandingWaitNotice
} from "./client-landing-wait.js";

// A knocked-out House no longer lands on its own (owner decision 2026-11-29):
// its player sees "Your empire fell" and lands only by pressing Redeploy.
const landless = { me: "p1", authSessionReady: true, needsSeasonJoin: false, seasonPending: false, hasOwnedTileInCache: false, houseLandless: true };
const panel = () => document.getElementById("landing-wait-notice");
const button = () => panel()?.querySelector<HTMLButtonElement>("button") ?? null;
const noSend = (): boolean => false;

afterEach(() => {
  resetLandingWaitForTests();
  panel()?.remove();
  vi.useRealTimers();
});

describe("Your empire fell + Redeploy", () => {
  // Regression (playtest run 6, pt-optimiser): the card offered Redeploy with no hint of what it does.
  it("says what Redeploy does", () => {
    syncLandingWaitNotice(landless, noSend, 0);
    syncLandingWaitNotice(landless, noSend, LANDING_WAIT_DELAY_MS);
    expect(panel()?.querySelector(".landing-wait-effect")?.textContent).toBe("Calls down a new AFC on free land, if any is left.");
  });

  // Regression (playtest run 6, pt-predator): the card never said who took the land.
  it("names the House that took the land, once the notice says so", () => {
    syncLandingWaitNotice(landless, noSend, 0);
    syncLandingWaitNotice(landless, noSend, LANDING_WAIT_DELAY_MS);
    const cause = () => panel()?.querySelector<HTMLElement>(".landing-wait-cause");
    expect(cause()?.hidden).toBe(true);
    syncLandingWaitNotice({ ...landless, fellToName: "House Cinderfell" }, noSend, LANDING_WAIT_DELAY_MS + 1);
    expect(cause()?.textContent).toBe("Your land fell to House Cinderfell.");
    expect(cause()?.hidden).toBe(false);
  });

  it("appears once the player has had no land for the delay, and goes when the House lands", () => {
    syncLandingWaitNotice(landless, noSend, 1_000);
    expect(panel()).toBeNull();
    syncLandingWaitNotice(landless, noSend, 1_000 + LANDING_WAIT_DELAY_MS);
    expect(panel()?.querySelector("h2")?.textContent).toBe(REDEPLOY_TITLE);
    expect(button()?.textContent).toBe(REDEPLOY_BUTTON_TEXT);
    syncLandingWaitNotice({ ...landless, houseLandless: false }, noSend, 2_000 + LANDING_WAIT_DELAY_MS);
    expect(panel()).toBeNull();
  });

  // Regression (review of #3114): the tile cache's hasOwnedTileInCache stays true after the last tile
  // falls mid-session, so it alone never opened the panel. The server's live flag must win.
  it("trusts the server's landless flag over a stale tile cache, both ways", () => {
    syncLandingWaitNotice({ ...landless, hasOwnedTileInCache: true }, noSend, 0);
    syncLandingWaitNotice({ ...landless, hasOwnedTileInCache: true }, noSend, LANDING_WAIT_DELAY_MS);
    expect(panel()).not.toBeNull();
    panel()?.remove();
    resetLandingWaitForTests();
    // An intact empire whose map is still loading (nothing cached yet) is not shown the panel.
    syncLandingWaitNotice({ ...landless, houseLandless: false }, noSend, 0);
    syncLandingWaitNotice({ ...landless, houseLandless: false }, noSend, LANDING_WAIT_FALLBACK_DELAY_MS * 2);
    expect(panel()).toBeNull();
  });

  it("falls back to the tile cache, behind the longer delay, before the first PLAYER_UPDATE", () => {
    const unknown = { ...landless, houseLandless: undefined };
    syncLandingWaitNotice(unknown, noSend, 0);
    syncLandingWaitNotice(unknown, noSend, LANDING_WAIT_FALLBACK_DELAY_MS - 1);
    expect(panel()).toBeNull();
    syncLandingWaitNotice(unknown, noSend, LANDING_WAIT_FALLBACK_DELAY_MS);
    expect(panel()).not.toBeNull();
  });

  it("sends a redeploy on press, then re-arms the button so a refused press can be retried", () => {
    vi.useFakeTimers();
    const redeploy = vi.fn(() => true);
    syncLandingWaitNotice(landless, redeploy, 0);
    syncLandingWaitNotice(landless, redeploy, LANDING_WAIT_DELAY_MS);

    button()?.click();
    expect(redeploy).toHaveBeenCalledTimes(1);
    expect(button()?.disabled).toBe(true);
    button()?.click();
    expect(redeploy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(REDEPLOY_RETRY_MS);
    expect(button()?.disabled).toBe(false);
  });

  it("keeps the button armed when the message could not be sent", () => {
    syncLandingWaitNotice(landless, noSend, 0);
    syncLandingWaitNotice(landless, noSend, LANDING_WAIT_DELAY_MS);
    button()?.click();
    expect(button()?.disabled).toBe(false);
  });

  it("is not shown before joining, during the countdown, after the contest is won, or before sign-in", () => {
    for (const state of [
      { ...landless, needsSeasonJoin: true },
      { ...landless, seasonPending: true },
      { ...landless, seasonWinner: { playerId: "x" } },
      { ...landless, authSessionReady: false },
      { ...landless, me: "" }
    ]) {
      resetLandingWaitForTests();
      syncLandingWaitNotice(state, noSend, 0);
      syncLandingWaitNotice(state, noSend, LANDING_WAIT_DELAY_MS * 2);
      expect(panel()).toBeNull();
    }
  });

  it("restarts the delay after the player held land again", () => {
    syncLandingWaitNotice(landless, noSend, 0);
    syncLandingWaitNotice({ ...landless, houseLandless: false }, noSend, 10_000);
    syncLandingWaitNotice(landless, noSend, 12_000);
    syncLandingWaitNotice(landless, noSend, 12_000 + LANDING_WAIT_DELAY_MS - 1);
    expect(panel()).toBeNull();
  });
});
