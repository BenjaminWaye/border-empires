// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { screen, SCREEN_HOST_ID, type HudV2Deps } from "./client-hud-v2-context.js";
import { closeScreen, openScreen } from "./client-hud-v2-screens.js";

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

describe("Insurgents profile screen", () => {
  afterEach(() => {
    if (screen.id) closeScreen(depsFor(createInitialState()), { toMap: true });
    document.body.innerHTML = "";
  });

  // Regression: tapping the Insurgents' name opened an empty House profile (rank, career, charge cards).
  it("explains who the Insurgents are instead of showing a player profile", () => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const state = createInitialState();
    state.me = "p1";
    state.activePlayerProfileId = "barbarian-1";
    openScreen(depsFor(state), "profile");
    const body = document.getElementById("v2s-body");
    expect(body?.querySelector("[data-v2-insurgents-profile]")).not.toBeNull();
    expect(body?.textContent).toContain("The planet's own defenders");
    expect(body?.textContent).not.toContain("Charge Cards");
    expect(body?.querySelector(".v2p-rank")).toBeNull();
    expect(document.getElementById("v2s-title")?.textContent).toBe("Insurgents");
  });

  it("still shows a House's profile for a player", () => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const state = createInitialState();
    state.me = "p1";
    state.activePlayerProfileId = "p2";
    openScreen(depsFor(state), "profile");
    expect(document.querySelector("[data-v2-insurgents-profile]")).toBeNull();
    expect(document.getElementById("v2s-body")?.textContent).toContain("Charge Cards");
  });
});
