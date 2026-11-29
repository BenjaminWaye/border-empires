// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { BATTLE_WARNING_BANNER_ID, createBattleWarningBanner } from "./client-battle-warning-banner.js";
import { battleWarningView, createBattleWarningStore, recordOwnTileLosses } from "./client-battle-warnings.js";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("battle warning banner", () => {
  it("shows the terse alert and jumps the camera to the fight on tap", () => {
    const state = createInitialState();
    state.me = "me";
    const store = createBattleWarningStore();
    const now = Date.now();
    recordOwnTileLosses(store, state, [{ x: 40, y: 22, newOwnerId: "barbarian-1" }], now);
    const banner = createBattleWarningBanner(state, store);
    banner.sync(battleWarningView(store, state, now));
    const el = document.getElementById(BATTLE_WARNING_BANNER_ID) as HTMLButtonElement;
    expect(el.textContent).toBe("Under attack · Insurgents · 1 tile lost");
    expect(el.style.display).toBe("block");
    el.click();
    expect([state.camX, state.camY]).toEqual([40, 22]);
    expect(state.selected).toEqual({ x: 40, y: 22 });
    // Tapped: hidden until the next loss.
    banner.sync(battleWarningView(store, state, now));
    expect(el.style.display).toBe("none");
  });

  // Regression (first-15 round 2): appended to <body> the banner (z-index 32) painted over every sheet inside #hud,
  // which is position: fixed and so its own stacking context, hiding the Modules / Combat reports close buttons.
  it("mounts inside #hud so HUD sheets stack above it", () => {
    const hud = document.createElement("div");
    hud.id = "hud";
    document.body.appendChild(hud);
    const state = createInitialState();
    state.me = "me";
    const store = createBattleWarningStore();
    const now = Date.now();
    recordOwnTileLosses(store, state, [{ x: 1, y: 1, newOwnerId: "barbarian-1" }], now);
    createBattleWarningBanner(state, store).sync(battleWarningView(store, state, now));
    expect(document.getElementById(BATTLE_WARNING_BANNER_ID)?.parentElement).toBe(hud);
  });

  it("creates no element until there is something to show", () => {
    const state = createInitialState();
    createBattleWarningBanner(state, createBattleWarningStore()).sync(undefined);
    expect(document.getElementById(BATTLE_WARNING_BANNER_ID)).toBeNull();
  });
});
