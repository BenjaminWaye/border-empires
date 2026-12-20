// @vitest-environment happy-dom
// The "Your empire fell" card names who took the House's land. Regression (review of #3140): the client read
// respawnNotice.fellToPlayerId, which only updates once a Redeploy lands, so a second knock-out named the first
// one's captor. It now reads PLAYER_UPDATE `landlessCause`, the knock-out still waiting for Redeploy.
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyAfcStateMessage, type AfcClientState } from "../client-afc-upgrades/client-afc-state.js";
import { landlessCauseText } from "../client-respawn-notice/client-empire-fell-message.js";
import { serverClock } from "../client-server-clock/client-server-clock.js";
import { LANDING_WAIT_DELAY_MS, resetLandingWaitForTests, syncLandingWaitNotice } from "./client-landing-wait.js";

const names = new Map([["ai-4", "House Vell"], ["player-2", "House Orrin"]]);
const nameOf = (id: string): string | undefined => names.get(id);
const base = { me: "p1", authSessionReady: true, needsSeasonJoin: false, seasonPending: false, hasOwnedTileInCache: false };
const panel = () => document.getElementById("landing-wait-notice");
const causeLine = () => panel()?.querySelector<HTMLElement>(".landing-wait-cause") ?? null;

/** What the join-season overlay passes the card for this client state. */
const render = (state: Partial<AfcClientState>, now: number): void =>
  syncLandingWaitNotice({ ...base, houseLandless: state.houseLandless, causeText: landlessCauseText(state.houseLandlessCause, nameOf) }, () => false, now);

afterEach(() => {
  resetLandingWaitForTests();
  panel()?.remove();
});

describe("Your empire fell: who took the land", () => {
  it("names the new captor on a second knock-out, not the previous one", () => {
    const state: Partial<AfcClientState> = {};
    applyAfcStateMessage(state, { type: "PLAYER_UPDATE", landless: true, landlessCause: { fellToPlayerId: "ai-4" } });
    render(state, 0);
    render(state, LANDING_WAIT_DELAY_MS);
    expect(causeLine()?.textContent).toBe("Your empire fell to House Vell.");

    // Redeploy lands: the cause is cleared with the card.
    applyAfcStateMessage(state, { type: "PLAYER_UPDATE", landless: false });
    expect(state.houseLandlessCause).toBeUndefined();
    render(state, 10_000);
    expect(panel()).toBeNull();

    applyAfcStateMessage(state, { type: "PLAYER_UPDATE", landless: true, landlessCause: { fellToPlayerId: "player-2" } });
    render(state, 20_000);
    render(state, 20_000 + LANDING_WAIT_DELAY_MS);
    expect(causeLine()?.textContent).toBe("Your empire fell to House Orrin.");
  });

  it("names the Insurgents for barbarians, and nothing for a withdrawal, an unknown House or no cause", () => {
    expect(landlessCauseText({ fellToPlayerId: "barbarian-1" }, nameOf)).toBe("Your empire fell to the Insurgents.");
    expect(landlessCauseText({ withdrawn: true }, nameOf)).toBeUndefined();
    expect(landlessCauseText({ fellToPlayerId: "stranger" }, nameOf)).toBeUndefined();
    expect(landlessCauseText({}, nameOf)).toBeUndefined();
    expect(landlessCauseText(undefined, nameOf)).toBeUndefined();
  });

  // Playtest Run 7: the card said who, never when.
  it("says when the empire fell", () => {
    const state: Partial<AfcClientState> = {};
    const now = 50 * 3_600_000;
    applyAfcStateMessage(state, { type: "PLAYER_UPDATE", landless: true, landlessCause: { fellToPlayerId: "ai-4", fellAt: now - 3 * 3_600_000 } });
    expect(landlessCauseText(state.houseLandlessCause, nameOf, now)).toBe("Your empire fell to House Vell 3h ago.");
    expect(landlessCauseText({ fellAt: now - 3 * 3_600_000 }, nameOf, now)).toBe("Fell 3h ago.");
    expect(landlessCauseText({ fellToPlayerId: "ai-4" }, nameOf, now)).toBe("Your empire fell to House Vell.");
  });

  // Review of #3355: fellAt is a server stamp, so a device clock hours off must not shift "3h ago".
  it("measures the time on the server's clock", () => {
    // Spied, not observed: the shared clock keeps its samples, which would leak into later tests.
    const offset = vi.spyOn(serverClock, "offsetMs").mockReturnValue(3 * 3_600_000);
    try {
      expect(landlessCauseText({ fellToPlayerId: "ai-4", fellAt: Date.now() }, nameOf)).toBe("Your empire fell to House Vell 3h ago.");
    } finally {
      offset.mockRestore();
    }
  });

  it("drops an earlier captor when a landless update carries no cause", () => {
    const state: Partial<AfcClientState> = {};
    applyAfcStateMessage(state, { type: "PLAYER_UPDATE", landless: true, landlessCause: { fellToPlayerId: "ai-4" } });
    applyAfcStateMessage(state, { type: "PLAYER_UPDATE", landless: true });
    expect(state.houseLandlessCause).toEqual({});
  });

  it("hides the line until the captor's name is known, then fills it in on the open card", () => {
    const state: Partial<AfcClientState> = {};
    applyAfcStateMessage(state, { type: "PLAYER_UPDATE", landless: true, landlessCause: { fellToPlayerId: "late" } });
    render(state, 0);
    render(state, LANDING_WAIT_DELAY_MS);
    expect(causeLine()?.hidden).toBe(true);
    names.set("late", "House Late");
    render(state, LANDING_WAIT_DELAY_MS + 1);
    expect(causeLine()?.hidden).toBe(false);
    expect(causeLine()?.textContent).toBe("Your empire fell to House Late.");
  });
});
