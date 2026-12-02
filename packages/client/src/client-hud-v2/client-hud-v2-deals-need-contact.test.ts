// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { closeDiplomacyTradeScreen } from "../client-diplomacy-trade/client-diplomacy-trade.js";
import type { LeaderboardOverallEntry } from "../client-types.js";
import { SCREEN_HOST_ID, type HudV2Deps } from "./client-hud-v2-context.js";
import { closeScreen, openScreen, screenClick } from "./client-hud-v2-screens.js";

// Deals need contact (owner decision 2026-11-30): a playtester got AI Houses to
// swear fealty without ever meeting them, because an unmet House's card in
// "Not met yet" opened the full deal screen.

const rank = (id: string, tiles: number, position: number): LeaderboardOverallEntry => ({ id, name: id, tiles, incomePerMinute: 0, techs: 0, manpowerCap: 0, score: tiles, rank: position });

const depsFor = (): HudV2Deps => {
  const state = createInitialState();
  state.me = "me";
  state.metPlayerIds = new Set(["ai-1"]);
  state.playerNames.set("ai-1", "Hugo");
  state.playerNames.set("ai-3", "Sigrid");
  state.leaderboard.overall = [rank("ai-3", 300, 1), rank("ai-1", 120, 2), rank("me", 40, 3)];
  return {
    state,
    renderHud: vi.fn(),
    requestViewRefresh: vi.fn(),
    wrapX: (x) => x,
    wrapY: (y) => y,
    setActivePanel: vi.fn(),
    sendGameMessage: vi.fn().mockReturnValue(true),
    actionFlow: { hideTileActionMenu: vi.fn() } as unknown as HudV2Deps["actionFlow"],
    ownerColor: () => "#888888"
  };
};

const body = (): string => document.getElementById(SCREEN_HOST_ID)?.textContent ?? "";
const notMetView = (): HTMLElement | null => document.querySelector("[data-v2-dip-not-met]");
const tradeView = (): Element | null => document.querySelector(".diplomacy-trade-overlay");

afterEach(() => {
  closeDiplomacyTradeScreen();
  document.body.innerHTML = "";
});

describe("deals need contact", () => {
  it("keeps unmet Houses listed, but their card opens a read-only view with no offer to make", () => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const deps = depsFor();
    openScreen(deps, "diplomacy");
    expect(body()).toContain("Not met yet · 1");
    expect(body()).not.toContain("You can still offer a deal");
    screenClick(deps, document.querySelector('[data-v2-dip-open="ai-3"]')!);
    expect(notMetView()?.textContent).toBe("Meet them first");
    // Regression (playtest run 6, pt-diplomat): nothing said how to meet a House.
    expect(document.querySelector("[data-v2-dip-not-met-how]")?.textContent).toBe("Find their land to meet them");
    expect(tradeView()).toBeNull();
    expect(body()).toContain("Sigrid");
    expect(body()).toContain("300 garrisoned tiles");
    expect(document.querySelector("[data-trade-kind], [data-trade-send]")).toBeNull();
    // Back returns to the list (there is no trade view whose removal would do it).
    screenClick(deps, document.querySelector("[data-v2-dip-back]")!);
    expect(document.querySelector("[data-v2-scroll='diplomacy']")).not.toBeNull();
    closeScreen(deps);
  });

  it("gates every other way into the deal (Rivals strip, profile, tile menu) the same way", () => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const deps = depsFor();
    openScreen(deps, "diplomacy", { diplomacyTarget: "ai-3" });
    expect(notMetView()).not.toBeNull();
    expect(tradeView()).toBeNull();
    closeScreen(deps);
  });

  it("still opens the full deal with a House you've met", () => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const deps = depsFor();
    openScreen(deps, "diplomacy", { diplomacyTarget: "ai-1" });
    expect(notMetView()).toBeNull();
    expect(tradeView()).not.toBeNull();
    closeScreen(deps);
  });

  it("shuts the profile's Diplomacy button for a House you haven't met", () => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const deps = depsFor();
    deps.state.activePlayerProfileId = "ai-3";
    openScreen(deps, "profile");
    expect(document.querySelector("[data-v2-profile-diplomacy]")).toBeNull();
    expect(document.querySelector<HTMLButtonElement>("[data-v2-profile-not-met]")?.disabled).toBe(true);
    expect(document.querySelector("[data-v2-dip-not-met-how]")?.textContent).toBe("Find their land to meet them");
    closeScreen(deps, { toMap: true });
    deps.state.activePlayerProfileId = "ai-1";
    openScreen(deps, "profile");
    expect(document.querySelector('[data-v2-profile-diplomacy="ai-1"]')).not.toBeNull();
    closeScreen(deps, { toMap: true });
  });
});
