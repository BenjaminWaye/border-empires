// @vitest-environment happy-dom
// Owner report 2026-12-06: the module landing after opening an AFC Module Manifest was rarely seen. The camera moved
// to the AFC, but the new HUD's full-screen Manifest stayed open over the map, so the landing played behind it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { createPopupBlockedCheck } from "../client-map-unobstructed/client-popup-gate.js";
import { AFC_MODULE_TOUCHDOWN_MS } from "../client-afc-module-delivery/client-afc-module-landing-timeline.js";
import { dropCloseUp, LANDING_ZOOM, landingZoomFor } from "./client-hud-v2-camera.js";
import { screen, SCREEN_HOST_ID, type HudV2Deps } from "./client-hud-v2-context.js";
import { closeScreen, openScreen } from "./client-hud-v2-screens.js";
import { MODULE_LANDING_CLASS, showModuleLanding, syncTechRequests } from "./client-hud-v2-tech-requests.js";

const depsFor = (state: ReturnType<typeof createInitialState>): HudV2Deps =>
  ({
    state,
    ownerColor: () => "#888",
    sendGameMessage: () => true,
    renderHud: () => undefined,
    requestViewRefresh: () => undefined,
    wrapX: (x: number) => x,
    wrapY: (y: number) => y,
    actionFlow: { hideTileActionMenu: () => undefined }
  }) as unknown as HudV2Deps;

describe("AFC Module landing after a Manifest unlock", () => {
  const land = (state: ReturnType<typeof createInitialState>) =>
    state.afcModuleLandings.set("1,2", [{ landsAt: performance.now() + AFC_MODULE_TOUCHDOWN_MS, techId: "trade" }]);
  // Run each glide straight to its end.
  beforeEach(() => void vi.stubGlobal("requestAnimationFrame", (step: FrameRequestCallback) => (step(Number.MAX_SAFE_INTEGER), 1)));
  afterEach(() => {
    dropCloseUp();
    vi.unstubAllGlobals();
    if (screen.id) closeScreen(depsFor(createInitialState()), { toMap: true });
    document.body.innerHTML = "";
  });

  const open = (id: "manifest" | "ranks") => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const state = createInitialState();
    state.me = "p1";
    const deps = depsFor(state);
    openScreen(deps, id);
    return { state, deps };
  };

  it("closes the Manifest to the map once the module has docked", () => {
    const { state, deps } = open("manifest");
    state.afcModuleLandingFocus = true;
    showModuleLanding(deps);
    expect(screen.id).toBeNull();
    expect(state.afcModuleLandingFocus).toBe(false);
  });

  it("leaves the Manifest open for any other unlock", () => {
    const { deps } = open("manifest");
    showModuleLanding(deps);
    expect(screen.id).toBe("manifest");
  });

  it("does not close a screen the player opened since", () => {
    const { state, deps } = open("ranks");
    state.afcModuleLandingFocus = true;
    showModuleLanding(deps);
    expect(screen.id).toBe("ranks");
    expect(state.afcModuleLandingFocus).toBe(false);
  });

  it("zooms in on the landing", () => {
    const { state, deps } = open("manifest");
    state.zoom = 22;
    land(state);
    state.afcModuleLandingFocus = true;
    showModuleLanding(deps);
    expect(state.zoom).toBe(landingZoomFor(window.innerWidth, window.innerHeight));
  });

  it("never zooms out to it", () => {
    const { state, deps } = open("manifest");
    state.zoom = LANDING_ZOOM + 20;
    land(state);
    state.afcModuleLandingFocus = true;
    showModuleLanding(deps);
    expect(state.zoom).toBe(LANDING_ZOOM + 20);
  });

  it("leaves the zoom alone for other unlocks and under a screen opened since", () => {
    const { state, deps } = open("ranks");
    state.zoom = 22;
    land(state);
    showModuleLanding(deps);
    state.afcModuleLandingFocus = true;
    showModuleLanding(deps);
    expect(state.zoom).toBe(22);
  });

  it("fits the AFC on a phone instead of zooming past its sockets", () => {
    expect(landingZoomFor(1440, 900)).toBe(LANDING_ZOOM);
    expect(landingZoomFor(390, 780) * 3).toBeLessThan(390 * 0.7);
  });

  // Owner question 2026-12-27: the guide card sat over the falling module on a phone.
  it("fades the cards floating over the map until the module is down", () => {
    const { state, deps } = open("manifest");
    const now = vi.spyOn(performance, "now").mockReturnValue(1_000);
    land(state);
    state.afcModuleLandingFocus = true;
    syncTechRequests(deps);
    expect(document.body.classList.contains(MODULE_LANDING_CLASS)).toBe(true);
    now.mockReturnValue(60_000);
    syncTechRequests(deps);
    expect(document.body.classList.contains(MODULE_LANDING_CLASS)).toBe(false);
    now.mockRestore();
  });

  it("does not zoom when nothing is coming down", () => {
    const { state, deps } = open("manifest");
    state.zoom = 22;
    state.afcModuleLandingFocus = true;
    showModuleLanding(deps);
    expect(state.zoom).toBe(22);
  });

  it("holds popups back until the module is down", () => {
    const state = createInitialState();
    const gate = createPopupBlockedCheck();
    Object.assign(state, { authSessionReady: true, profileSetupRequired: false, mapPrep: undefined, needsSeasonJoin: false });
    state.activityDashboard.loading = false;
    expect(gate.isBlocked(state)).toBe(false);
    land(state);
    expect(gate.isBlocked(state)).toBe(true);
  });
});
