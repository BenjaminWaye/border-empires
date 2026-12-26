// @vitest-environment happy-dom
// The "I'm done" lamp on the manpower orb, through the HUD's own click handler.
import { afterAll, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { clearScreen, screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { resetDoneForTests } from "./client-hud-v2-done-runtime.js";
import { signOffHtml } from "./client-hud-v2-done.js";
import { installHudV2 } from "./client-hud-v2.js";
import { forgetMyTowns } from "./client-hud-v2-town-runtime.js";

const START = 1_800_000_000_000;

// One HUD for the file: it installs once per page, so each case resets its state instead.
vi.useFakeTimers();
vi.setSystemTime(START);
document.body.innerHTML = '<div id="hud"></div><div id="tile-action-menu"></div>';
const state = createInitialState();
Object.assign(state, { me: "me", authSessionReady: true, hasEverInitialized: true, firstChunkAt: 1, mapPrep: undefined, profileSetupRequired: false, seasonPending: false, needsSeasonJoin: false, manpower: 692, manpowerCap: 2_082 });
const openSingleTileActionMenu = vi.fn();
const deps: HudV2Deps = {
  state, renderHud: vi.fn(), requestViewRefresh: vi.fn(), wrapX: (x) => x, wrapY: (y) => y,
  setActivePanel: vi.fn(), sendGameMessage: vi.fn(() => true), ownerColor: () => "#888",
  actionFlow: {
    chooseTech: vi.fn(), cancelOngoingCapture: vi.fn(), handleTileAction: vi.fn(), hideTileActionMenu: vi.fn(), requestTileDetailIfNeeded: vi.fn(),
    tileMenuViewForTile: () => undefined as never, openSingleTileActionMenu
  }
};
installHudV2(deps);
afterAll(() => { vi.useRealTimers(); });

const q = <T extends HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const press = (): void => q("[data-hud-v2-done='press']")!.click();
const sheet = (): HTMLElement => q("#hud-v2-done")!;

const install = (setup: (s: typeof state) => void) => {
  resetDoneForTests();
  clearScreen();
  forgetMyTowns();
  vi.clearAllMocks();
  state.tiles.clear();
  state.incomingAttacksByTile.clear();
  state.activityDashboard.loading = false;
  state.activityDashboard.autoOpenedThisSession = false;
  setup(state);
  vi.advanceTimersByTime(20_000);
  return { state, deps, q, press, sheet };
};

const underAttack = (state: ReturnType<typeof createInitialState>): void => {
  state.tiles.set("4,4", { x: 4, y: 4, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile);
  state.incomingAttacksByTile.set("4,4", { attackerName: "Konrad", resolvesAt: START + 3_600_000 });
};

describe("I'm done lamp", () => {
  it("is lit with nothing left to do, and pressing it signs the visit off", () => {
    const hud = install(() => undefined);
    expect(hud.q(".hud-v2-done-lamp-lit")).not.toBeNull();
    // The orb underneath still opens Manpower.
    expect(hud.q(".hud-v2-orb")?.dataset.hudV2Open).toBe("manpower");
    hud.press();
    expect(hud.sheet().hidden).toBe(false);
    expect(hud.sheet().textContent).toContain("See you");
    expect(hud.sheet().textContent).toContain("692 manpower unspent");
    // This visit's results are asked for, without the answer opening the Chronicle over the sheet.
    expect(hud.deps.sendGameMessage).toHaveBeenCalledWith({ type: "REQUEST_PERSONAL_ACTIVITY" }, expect.any(String));
    expect(hud.state.activityDashboard.autoOpenedThisSession).toBe(true);
  });

  it("stays dark with something to do, lists it, and lets the player leave anyway", () => {
    const hud = install(underAttack);
    expect(hud.q(".hud-v2-done-lamp")).not.toBeNull();
    expect(hud.q(".hud-v2-done-lamp-lit")).toBeNull();
    hud.press();
    expect(hud.sheet().textContent).toContain("692 manpower left");
    expect(hud.sheet().textContent).toContain("You are under attack");
    hud.q("[data-hud-v2-done='anyway']")!.click();
    expect(hud.sheet().textContent).toContain("See you");
    // It must not fall back to the list on the next checks.
    vi.advanceTimersByTime(12_000);
    expect(hud.sheet().textContent).toContain("See you");
  });

  it("goes to the place a suggestion names and gets out of the way", () => {
    const hud = install(underAttack);
    hud.press();
    hud.q(".hud-v2-done-row")!.click();
    expect(openSingleTileActionMenu).toHaveBeenCalledWith(expect.objectContaining({ x: 4, y: 4 }), expect.any(Number), expect.any(Number));
    vi.advanceTimersByTime(500);
    expect(hud.sheet().hidden).toBe(true);
  });

  it("closes on Esc without also opening Settings", () => {
    const hud = install(() => undefined);
    hud.press();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(hud.sheet().hidden).toBe(true);
    expect(hud.deps.setActivePanel).not.toHaveBeenCalledWith("settings");
    expect(screen.id).toBeNull();
  });
});

it("escapes names in the sign-off and shows three things ahead", () => {
  const items = ["<b>x</b>", "two", "three", "four"].map((text) => ({ kind: "queue" as const, text }));
  const html = signOffHtml({ forecast: { items, returnIn: { inMs: 13_500_000, reason: "manpower is full" } }, results: ["+12 tiles", "3 built"], manpower: 0 });
  expect(html).toContain("See you in 3h 45m");
  expect(html).toContain("+12 tiles · 3 built");
  expect(html).toContain("&lt;b&gt;x");
  expect(html).toContain("+1 more");
  expect(html).not.toContain("four");
  expect(html).not.toContain("unspent");
});
