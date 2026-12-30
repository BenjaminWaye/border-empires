// @vitest-environment happy-dom
// The manpower orb's action button and its "I'm done", through the HUD's own click handler.
import { afterAll, describe, expect, it, vi } from "vitest";
import { pendingActionMarkers } from "../client-action-markers/client-action-markers.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { clearScreen, screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { resetDoneForTests } from "./client-hud-v2-done-runtime.js";
import { doneSuggestionsHtml } from "./client-hud-v2-done.js";
import { guideInputSignals, resetGuideInputSignalsForTests } from "../client-tutorial-guide/tutorial-guide-input-signals.js";
import { installHudV2 } from "./client-hud-v2.js";
import { forgetMyTowns } from "./client-hud-v2-town-runtime.js";

const START = 1_800_000_000_000;

// One HUD for the file: it installs once per page, so each case resets its state instead.
vi.useFakeTimers();
vi.setSystemTime(START);
document.body.innerHTML = '<div id="hud"></div><div id="tile-action-menu"></div><div id="side-panel"><button data-hud-v2-done="press"></button></div>';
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
const press = (): void => q("#hud-v2-orb-wrap [data-hud-v2-done='press']")!.click();
const sheet = (): HTMLElement => q("#hud-v2-done")!;
const recap = (): HTMLElement => q("#hud-v2-recap")!;

const install = (setup: (s: typeof state) => void) => {
  resetDoneForTests();
  clearScreen();
  forgetMyTowns();
  vi.clearAllMocks();
  state.tiles.clear();
  state.tilesRevision += 1;
  state.incomingAttacksByTile.clear();
  state.activeDevelopmentProcessCount = 0;
  state.activityDashboard.loading = false;
  state.activityDashboard.autoOpenedThisSession = false;
  setup(state);
  vi.advanceTimersByTime(20_000);
  return { state, deps, q, press, sheet };
};

/** Every development slot taken, so no building or beacon is on offer. */
const slotsBusy = (s: typeof state): void => { s.activeDevelopmentProcessCount = s.developmentProcessLimit; };

const underAttack = (state: ReturnType<typeof createInitialState>): void => {
  slotsBusy(state);
  state.tiles.set("4,4", { x: 4, y: 4, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile);
  state.incomingAttacksByTile.set("4,4", { attackerName: "Konrad", resolvesAt: START + 3_600_000 });
};

const face = (): HTMLElement => q(".hud-v2-face")!;
const later = (ms = 6_000): void => { vi.advanceTimersByTime(ms); };

describe("the orb's action button", () => {
  // Regression (fast playtest run 10, pt-warlord): the guide's gauge step never ticked, as the button led elsewhere.
  it("counts as tapping the gauge for the guide, whatever it says", () => {
    install(underAttack);
    resetGuideInputSignalsForTests();
    expect(face().dataset.hudV2Done).toBeUndefined();
    face().click();
    expect(guideInputSignals().gaugeTapped).toBe(true);
    resetGuideInputSignalsForTests();
  });

  it("lights up with nothing left to do, and pressing it signs the visit off", () => {
    const hud = install(() => undefined);
    expect(face().className).toContain("hud-v2-face-lit");
    expect(face().textContent).toBe("I'm done");
    // The ring and plate round it still open Manpower.
    expect(hud.q(".hud-v2-orb")?.dataset.hudV2Open).toBe("manpower");
    hud.press();
    expect(hud.sheet().hidden).toBe(true);
    expect(recap().hidden).toBe(false);
    expect(recap().textContent).toContain("See you");
    expect(recap().textContent).toContain("692 manpower unspent");
    // This visit's results are asked for, without the answer opening the Chronicle over the sheet.
    expect(hud.deps.sendGameMessage).toHaveBeenCalledWith({ type: "REQUEST_PERSONAL_ACTIVITY" }, expect.any(String));
    expect(hud.state.activityDashboard.autoOpenedThisSession).toBe(true);
  });

  it("offers the next thing and goes there, then says I'm done without lighting up", () => {
    const hud = install(underAttack);
    expect(face().textContent).toBe("Attacked(4, 4)");
    face().click();
    // Its menu has no order to give under attack and hid the fight (fast playtest run 3): the place only.
    expect(openSingleTileActionMenu).not.toHaveBeenCalled();
    expect(hud.state.camX).toBe(4);
    expect(pendingActionMarkers().at(-1)).toMatchObject({ x: 4, y: 4, label: "Under attack" });
    later();
    expect(hud.sheet().hidden).toBe(true);
    expect(face().textContent).toBe("I'm done");
    expect(face().className).not.toContain("hud-v2-face-lit");
    // Another attack is news.
    hud.state.tiles.set("5,5", { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile);
    hud.state.incomingAttacksByTile.set("5,5", { attackerName: "Mira", resolvesAt: Date.now() + 60_000 });
    later();
    expect(face().textContent).toContain("Attacked");
  });

  it("lists what is left when the player says they are done, and lets them leave anyway", () => {
    const hud = install(underAttack);
    face().click();
    later();
    hud.press();
    expect(hud.sheet().textContent).toContain("692 manpower left");
    expect(hud.sheet().textContent).toContain("You are under attack");
    hud.q("[data-hud-v2-done='anyway']")!.click();
    expect(recap().textContent).toContain("See you");
    // It must not fall back to the list on the next checks.
    later(12_000);
    expect(recap().textContent).toContain("See you");
  });

  it("can be done early from the Manpower panel, whatever is still offered", () => {
    const hud = install(underAttack);
    hud.q("#side-panel button")!.click();
    expect(hud.sheet().hidden).toBe(false);
    expect(hud.sheet().textContent).toContain("You are under attack");
  });

  it("counts a suggestion opened from the list as looked at", () => {
    const hud = install(underAttack);
    hud.q("#side-panel button")!.click();
    hud.q(".hud-v2-done-row")!.click();
    later();
    expect(face().textContent).toBe("I'm done");
  });

  it("keeps the focused button through a repaint of the list", () => {
    const hud = install(underAttack);
    hud.q("#side-panel button")!.click();
    const anyway = hud.q("[data-hud-v2-done='anyway']")!;
    anyway.focus();
    hud.state.manpower = 600;
    later();
    expect(hud.sheet().textContent).toContain("600 manpower left");
    expect(document.activeElement).toBe(anyway);
    hud.state.manpower = 692;
  });

  it("does not sign off on the figures from before a reconnect", () => {
    const hud = install(underAttack);
    hud.state.awaitingFreshPlayerUntil = Date.now() + 8_000;
    later(2_000);
    hud.press();
    expect(hud.sheet().hidden).toBe(true);
    later(10_000);
    hud.q("#side-panel button")!.click();
    expect(hud.sheet().textContent).toContain("You are under attack");
  });

  const withDrones = (s: typeof state): void => {
    s.tiles.set("2,2", { x: 2, y: 2, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", afc: { ownerId: "me", status: "active" } } as Tile);
    s.scoutDroneCharges = { max: 8, refillMs: 14_400_000, usedAt: [Date.now()] };
  };

  // Review of PR #3426: the dock hides under a screen, and these picks took the plan's taps or left their prompt up.
  it("clears the screen, the panel and every other map pick before planning a flight", () => {
    const hud = install(withDrones);
    const renderPlacementOverlay = vi.fn();
    hud.deps.actionFlow.renderPlacementOverlay = renderPlacementOverlay;
    screen.id = "chronicle";
    hud.state.activePanel = "manpower";
    hud.state.garrisonMany.active = true;
    hud.state.buildingPlacement = { active: true, structureType: "RELAY_BEACON", x: 3, y: 3 };
    document.querySelector<HTMLElement>("[data-hud-v2-done='explore']")!.click();
    expect(screen.id).toBeNull();
    expect(hud.deps.setActivePanel).toHaveBeenCalledWith(null);
    expect(hud.state.garrisonMany.active).toBe(false);
    expect(hud.state.buildingPlacement).toMatchObject({ active: false, structureType: "" });
    expect(renderPlacementOverlay).toHaveBeenCalled();
    expect(hud.state.scoutDronePicking.active).toBe(true);
    delete hud.deps.actionFlow.renderPlacementOverlay;
    Object.assign(hud.state, { activePanel: null, scoutDroneCharges: undefined, scoutDronePicking: { ...hud.state.scoutDronePicking, active: false, stops: [] } });
  });

  it("offers no drones until the server has said how many are left", () => {
    install((s) => { withDrones(s); s.scoutDroneCharges = undefined; });
    expect(face().textContent).toBe("I'm done");
  });

  it("opens an empty flight plan while drones are left, and keeps the stops of one already open", () => {
    const hud = install(withDrones);
    expect(face().textContent).toBe("Explore7 drones");
    face().click();
    expect(hud.state.scoutDronePicking).toMatchObject({ active: true, stops: [] });
    later();
    // Looked at, but drones are left: "I'm done" doesn't light up.
    expect(face().textContent).toBe("I'm done");
    expect(face().className).not.toContain("hud-v2-face-lit");
    hud.state.scoutDronePicking.stops = [{ x: 9, y: 9 }];
    hud.press();
    expect(hud.sheet().textContent).toContain("7 drones ready");
    hud.q(".hud-v2-done-row")!.click();
    expect(hud.sheet().hidden).toBe(true);
    expect(hud.state.scoutDronePicking.stops).toHaveLength(1);
    Object.assign(hud.state, { scoutDroneCharges: undefined, scoutDronePicking: { ...hud.state.scoutDronePicking, active: false, stops: [] } });
  });

  const openGround = (s: typeof state): void => {
    slotsBusy(s);
    s.homeTile = { x: 7, y: 7 };
    s.tiles.set("7,7", { x: 7, y: 7, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" } as Tile);
    s.tiles.set("7,8", { x: 7, y: 8, terrain: "LAND" } as Tile);
    s.serverReach = new Set(["7,7", "7,8"]);
    s.serverReachRevision = 1;
  };

  // Regression (owner, 2026-12-29): gold "I'm done" over a full pool with land to claim.
  it("offers open land in reach and shows the map at home, never which tile", () => {
    const hud = install(openGround);
    expect(face().textContent).toBe("Expand1 open tile");
    screen.id = "chronicle";
    face().click();
    expect(screen.id).toBeNull();
    expect(hud.state.camX).toBe(7);
    expect(openSingleTileActionMenu).not.toHaveBeenCalled();
    later();
    expect(face().textContent).toBe("I'm done");
    expect(face().className).not.toContain("hud-v2-face-lit");
    Object.assign(hud.state, { homeTile: undefined, serverReach: undefined, serverReachRevision: 0 });
  });

  it("offers a Relay Beacon and opens its preview, spending nothing", () => {
    const hud = install((s) => { openGround(s); s.activeDevelopmentProcessCount = 0; });
    expect(face().textContent).toBe("BuildRelay Beacon");
    hud.state.activePanel = "manpower";
    // An open flight plan would take the tap that moves the beacon.
    hud.state.scoutDronePicking.active = true;
    face().click();
    expect(hud.state.scoutDronePicking.active).toBe(false);
    expect(hud.deps.setActivePanel).toHaveBeenCalledWith(null);
    expect(hud.state.buildingPlacement).toMatchObject({ active: true, structureType: "RELAY_BEACON" });
    expect(hud.deps.sendGameMessage).not.toHaveBeenCalled();
    Object.assign(hud.state, { homeTile: undefined, serverReach: undefined, serverReachRevision: 0, activePanel: null, buildingPlacement: { active: false, structureType: "", x: 0, y: 0 } });
  });

  it("closes on Esc without also opening Settings", () => {
    const hud = install(() => undefined);
    hud.press();
    expect(recap().hidden).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(recap().hidden).toBe(true);
    expect(hud.deps.setActivePanel).not.toHaveBeenCalledWith("settings");
    expect(screen.id).toBeNull();
  });
});

describe("the recap", () => {
  it("counts this visit's results up to the real figures, once they have loaded", () => {
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => setTimeout(run, 16));
    const hud = install(() => undefined);
    hud.press();
    hud.state.activityDashboard.loading = false;
    hud.state.activityDashboard.timeline = { cards: [{ kind: "TERRITORY_FLIP_GROUP", direction: "GAINED", tileCount: 1_271, occurredAt: Date.now() + 1 }] } as never;
    later();
    expect(recap().querySelector(".hud-v2-recap-title")?.textContent).toBe("A bigger empire");
    expect(recap().querySelector(".hud-v2-recap-stat")?.textContent).toBe("+1,271tiles");
    hud.state.activityDashboard.timeline = undefined as never;
    vi.unstubAllGlobals();
  });

  // Review of PR #3434: a drone or a freed slot swapped it for "Before you go" while it was being read.
  it("stays up when something new turns up to do", () => {
    const hud = install(() => undefined);
    hud.press();
    underAttack(hud.state);
    later(12_000);
    expect(recap().hidden).toBe(false);
    expect(hud.sheet().hidden).toBe(true);
  });

  it("shows at once on I'm done anyway, even while reconnecting", () => {
    const hud = install(underAttack);
    hud.q("#side-panel button")!.click();
    hud.state.awaitingFreshPlayerUntil = Date.now() + 8_000;
    hud.q("[data-hud-v2-done='anyway']")!.click();
    expect(recap().hidden).toBe(false);
    later(9_000);
  });

  it("goes back to the map on Keep playing", () => {
    install(() => undefined).press();
    expect(q("#hud-v2-done")!.parentElement!.hasAttribute("inert")).toBe(true);
    q("#hud-v2-recap [data-hud-v2-done='close']")!.click();
    expect(recap().hidden).toBe(true);
    expect(q("#hud-v2-done")!.parentElement!.hasAttribute("inert")).toBe(false);
  });

  it("says so when the browser won't let it close the tab", () => {
    const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
    install(() => undefined).press();
    q("#hud-v2-recap [data-hud-v2-done='exit']")!.click();
    expect(close).toHaveBeenCalledOnce();
    later(1_000);
    expect(recap().textContent).toContain("Your browser won't let the game close this tab");
    expect(q("#hud-v2-recap [data-hud-v2-done='close']")).not.toBeNull();
    close.mockRestore();
  });
});

it("lists three things and says how many more there are", () => {
  const rows = ["a", "b", "c", "d", "e"].map((title) => ({ kind: "flag" as const, title, sub: "" }));
  const html = doneSuggestionsHtml(rows, 10);
  expect(html.match(/hud-v2-done-row/g)).toHaveLength(3);
  expect(html).toContain("+2 more");
});
