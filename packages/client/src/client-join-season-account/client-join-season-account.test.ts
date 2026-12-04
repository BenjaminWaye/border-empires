// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { renderJoinSeasonOverlay } from "../client-join-season-overlay.js";
import { appendJoinAccountFooter, joinAccountFooterHtml } from "./client-join-season-account.js";

// Regression: the full-screen join card hid the HUD, so Settings > Log Out was
// unreachable and a player on the wrong account could not switch before landing.
const makeState = (overrides: Record<string, unknown> = {}) => ({
  needsSeasonJoin: true, joinSeasonOverlayOpen: true, joinSeasonId: "season-9", joinSeasonPending: false, joinSeasonWaiting: false,
  seasonPending: false, seasonPendingScheduledStartAt: Date.now() + 60_000, seasonLobbyWaitingCount: 0, seasonLobbyMaxPlayers: 0, seasonLobbyRoster: [],
  profileSetupRequired: false, seasonStartedAt: 0, singleContest: false, joinSeasonClosedMessage: "", sectorListRows: [], sectorListLoadedFor: "",
  authIsGuest: false, authEmail: "house@example.com", authUserLabel: "", me: "me-1", playerColors: new Map(),
  leaderboard: { overall: [] as unknown[], selfOverall: undefined as unknown, byTiles: [], byIncome: [], byTechs: [] },
  ...overrides
});

const mount = (state: ReturnType<typeof makeState>) => {
  const overlayEl = document.createElement("div");
  const logOut = vi.fn();
  const renderHud = (): void => renderJoinSeasonOverlay({ state: state as never, overlayEl, renderHud, joinSeason: () => true, logOut });
  renderHud();
  return { overlayEl, logOut, renderHud };
};

describe("join card account switch", () => {
  it.each([
    ["join card", {}],
    ["waiting view", { joinSeasonWaiting: true }],
    ["closed card", { joinSeasonClosedMessage: "Joining is closed." }],
    ["pending lobby", { seasonPending: true }]
  ])("the %s shows who is signed in and a Switch account button that logs out", (_name, overrides) => {
    const { overlayEl, logOut } = mount(makeState(overrides));
    expect(overlayEl.querySelector("[data-join-account]")?.textContent).toContain("house@example.com");
    overlayEl.querySelector<HTMLButtonElement>("[data-join-logout]")?.click();
    expect(logOut).toHaveBeenCalledTimes(1);
  });

  it("is not shown while the join is in flight", () => {
    const { overlayEl } = mount(makeState({ joinSeasonPending: true }));
    expect(overlayEl.querySelector("[data-join-logout]")).toBeNull();
  });

  it("names a guest, whose button reads Log out to match the guest warning", () => {
    const html = joinAccountFooterHtml({ authEmail: "", authIsGuest: true });
    expect(html).toContain("Playing as a guest");
    expect(html).toContain(">Log out</button>");
  });

  it("escapes the email and keeps the full address in the tooltip", () => {
    const html = joinAccountFooterHtml({ authEmail: "<b>@x", authIsGuest: false });
    expect(html).toContain('title="&#60;b&#62;@x">&#60;b&#62;@x</strong>');
    expect(html).toContain(">Switch account</button>");
  });

  it("is not shown in the pending lobby while its auto-retry join is in flight", () => {
    const { overlayEl } = mount(makeState({ seasonPending: true, joinSeasonPending: true }));
    expect(overlayEl.querySelector("[data-join-logout]")).toBeNull();
  });

  it("redraws when the signed-in account changes under the join card", () => {
    const state = makeState({ authIsGuest: true, authEmail: "" });
    const { overlayEl, renderHud } = mount(state);
    expect(overlayEl.querySelector("[data-join-account]")?.textContent).toContain("Playing as a guest");
    state.authIsGuest = false;
    state.authEmail = "saved@example.com";
    renderHud();
    expect(overlayEl.querySelector("[data-join-account]")?.textContent).toContain("saved@example.com");
  });

  it("names an account with no email address by its display name", () => {
    expect(joinAccountFooterHtml({ authEmail: "", authIsGuest: false, authUserLabel: "Lady Vex" })).toContain("Signed in as <strong");
    expect(joinAccountFooterHtml({ authEmail: "", authIsGuest: false, authUserLabel: "Lady Vex" })).toContain(">Lady Vex</strong>");
  });

  it("in map mode goes only on this sector's card, never another sector's card", () => {
    const overlayEl = document.createElement("div");
    overlayEl.innerHTML = '<div class="respawn-modal-scroll" data-other-sector><h2>Sector 2</h2></div>';
    appendJoinAccountFooter(overlayEl, { authEmail: "house@example.com", authIsGuest: false }, vi.fn());
    expect(overlayEl.querySelector("[data-join-account]")).toBeNull();
    overlayEl.innerHTML += '<div class="respawn-modal-scroll" data-here><h2 id="join-season-title">Sector open</h2></div>';
    appendJoinAccountFooter(overlayEl, { authEmail: "house@example.com", authIsGuest: false }, vi.fn());
    expect(overlayEl.querySelector("[data-here] [data-join-account]")).not.toBeNull();
    expect(overlayEl.querySelector("[data-other-sector] [data-join-account]")).toBeNull();
  });
});
