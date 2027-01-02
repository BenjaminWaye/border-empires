// @vitest-environment happy-dom
// Playtest Run 5 (Henrik, 375x620): the Explore pill sat on top of open panels, over the victory bars, the tech
// text and the diplomacy card. The pill lives on <body> and #hud is its own stacking context, so its z-index beat
// every panel inside the HUD. It now waits while a screen, side panel or sheet is open.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setProfileEditOpen } from "../client-profile-edit-open/client-profile-edit-open.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { closeDiplomacyTradeScreen, openDiplomacyTradeScreen } from "../client-diplomacy-trade/client-diplomacy-trade.js";
import { screen } from "../client-hud-v2/client-hud-v2-context.js";
import { setOverMapCard } from "../client-hud-v2/client-hud-v2-over-map.js";
import { createHudV2Sheet } from "../client-hud-v2/client-hud-v2-sheet.js";
import { SCOUT_REPORT_READ_MS, renderScoutDroneHud } from "./client-scout-drone-hud.js";

const baseState = () => {
  const state = createInitialState();
  state.me = "me";
  state.authSessionReady = true;
  state.mapPrep = null;
  state.changelog.open = false;
  state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me", afc: { ownerId: "me", status: "active" } } as Tile);
  return state;
};
const deps = () => ({ send: vi.fn(() => true), rerender: vi.fn(), focus: vi.fn(), now: () => 1_000 });
const pillShown = (): boolean => document.getElementById("scout-drone-pill")?.style.display === "flex";

describe("Explore pill never covers an open panel", () => {
  afterEach(() => {
    screen.id = null;
  });

  it("shows on the bare map", () => {
    renderScoutDroneHud(baseState(), deps());
    expect(pillShown()).toBe(true);
  });

  it.each(["manifest", "diplomacy", "ranks", "chronicle"] as const)("hides while the %s screen is open, and comes back when it closes", (id) => {
    const state = baseState();
    screen.id = id;
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(false);
    screen.id = null;
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(true);
  });

  // Fast playtest run 3: the drone's report covered "This visit" on the goodbye card, its clock the Offer button.
  it.each(["done", "deal"] as const)("hides under the %s card, and comes back when it closes", (card) => {
    const state = baseState();
    setOverMapCard(card, true);
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(false);
    setOverMapCard(card, false);
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(true);
  });

  // Fast playtest run 4 (pt-explorer): after one look at a House in Diplomacy, no Explore pill and no drone report
  // for the rest of the session. Leaving the screen takes the deal's element away without closing the deal.
  it("comes back when Diplomacy takes its deal screen off the page", () => {
    const state = baseState();
    openDiplomacyTradeScreen({ targetName: "Elin", targetPlayerId: "ai-2", kind: "truce", durationHours: 12 }, { send: vi.fn(() => true), ownHoldings: () => ({ gold: 100 }) });
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(false);
    document.querySelector(".diplomacy-trade-overlay")!.remove();
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(true);
    closeDiplomacyTradeScreen();
  });

  // Fast playtest run 12 (five of six players): a report already read came back after every screen.
  it.each([[SCOUT_REPORT_READ_MS, false], [SCOUT_REPORT_READ_MS - 1, true]])("a report on screen for %i ms: back after a screen closes: %s", (seenMs, back) => {
    const state = baseState();
    state.scoutDroneReport = { at: 1_000, explored: 5, targetX: 2, targetY: 2, towns: 0, docks: 0, waystations: 0, resourceTiles: 0, resourcesSighted: [], planetaryDefenseTiles: 0, empiresSighted: [], finds: [] } as unknown as NonNullable<typeof state.scoutDroneReport>;
    renderScoutDroneHud(state, deps());
    const cardShown = (): boolean => document.getElementById("scout-report-card")?.style.display === "flex";
    expect(cardShown()).toBe(true);
    screen.id = "manifest";
    renderScoutDroneHud(state, { ...deps(), now: () => 1_000 + seenMs });
    expect(cardShown()).toBe(false);
    screen.id = null;
    renderScoutDroneHud(state, { ...deps(), now: () => 1_100 + seenMs });
    expect(cardShown()).toBe(back);
  });

  // Six-player playtest 2027-01-01 (pt-explorer): it came back after each tile, over the town it had pointed to.
  it.each([[SCOUT_REPORT_READ_MS, false], [SCOUT_REPORT_READ_MS - 1, true]])("a report on a phone's screen for %i ms: back after a tile's sheet closes: %s", (seenMs, back) => {
    const state = baseState();
    state.scoutDroneReport = { at: 1_000, explored: 5, targetX: 2, targetY: 2, towns: 0, docks: 0, waystations: 0, resourceTiles: 0, resourcesSighted: [], planetaryDefenseTiles: 0, empiresSighted: [], finds: [] } as unknown as NonNullable<typeof state.scoutDroneReport>;
    document.body.classList.add("hud-v2-compact");
    const sheet = Object.assign(document.createElement("div"), { id: "hud-v2-tile" });
    try {
      renderScoutDroneHud(state, deps());
      document.body.append(sheet);
      renderScoutDroneHud(state, { ...deps(), now: () => 1_000 + seenMs });
      sheet.remove();
      renderScoutDroneHud(state, { ...deps(), now: () => 1_100 + seenMs });
      expect(document.getElementById("scout-report-card")?.style.display === "flex").toBe(back);
    } finally {
      sheet.remove();
      document.body.classList.remove("hud-v2-compact");
    }
  });

  // Fast playtest run 4 (pt-explorer): closing a tile's sheet redraws nothing, so the pill stayed away until something else did.
  it("comes back by itself after a tile's sheet closes", () => {
    const empty = baseState();
    empty.tiles.clear();
    renderScoutDroneHud(empty, deps()); // nothing to show: stops the timer an earlier test left running
    vi.useFakeTimers();
    const state = baseState();
    state.tileActionMenu.visible = true;
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(false);
    state.tileActionMenu.visible = false;
    vi.advanceTimersByTime(1_100);
    expect(pillShown()).toBe(true);
    vi.useRealTimers();
  });

  it("hides while Space View replaces the map, and comes back on return (player report 2026-12-11)", () => {
    const state = baseState();
    state.activeScreen = "space";
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(false);
    state.activeScreen = "season";
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(true);
  });

  it("hides while a side panel such as Economy is open", () => {
    const state = baseState();
    state.activePanel = "economy";
    renderScoutDroneHud(state, deps());
    expect(pillShown()).toBe(false);
  });

  // Playtest 2026-12-28, 375 px: Explore covered the "Update your empire" form.
  it("hides while the empire's name, colour and crest are being edited", () => {
    try {
      setProfileEditOpen(true);
      renderScoutDroneHud(baseState(), deps());
      expect(pillShown()).toBe(false);
    } finally {
      setProfileEditOpen(false);
    }
    renderScoutDroneHud(baseState(), deps());
    expect(pillShown()).toBe(true);
  });

  it("hides while a sheet such as the Treasury is open", () => {
    const sheet = createHudV2Sheet(document.body, { label: "Treasury", detents: ["half", "full"], initial: "half" });
    try {
      renderScoutDroneHud(baseState(), deps());
      expect(pillShown()).toBe(false);
    } finally {
      sheet.close();
    }
    renderScoutDroneHud(baseState(), deps());
    expect(pillShown()).toBe(true);
  });

  it("holds the landing report back while a panel is open, unseen, until it closes", () => {
    const state = baseState();
    state.scoutDroneReport = { targetX: 2, targetY: 2, towns: 1, docks: 0, waystations: 0, resourceTiles: 0, planetaryDefenseTiles: 0, empiresSighted: [], at: 500, viewed: false };
    screen.id = "manifest";
    renderScoutDroneHud(state, deps());
    expect(document.getElementById("scout-report-card")?.style.display ?? "none").toBe("none");
    expect(state.scoutDroneReport.viewed).toBe(false);
    screen.id = null;
    renderScoutDroneHud(state, deps());
    expect(document.getElementById("scout-report-card")?.style.display).toBe("flex");
  });
});
