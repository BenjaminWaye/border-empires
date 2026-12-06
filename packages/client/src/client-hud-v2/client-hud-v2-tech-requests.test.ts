// @vitest-environment happy-dom
// Owner report 2026-12-06: the module landing after opening an AFC Module Manifest was rarely seen. The camera moved
// to the AFC, but the new HUD's full-screen Manifest stayed open over the map, so the landing played behind it.
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { screen, SCREEN_HOST_ID, type HudV2Deps } from "./client-hud-v2-context.js";
import { closeScreen, openScreen } from "./client-hud-v2-screens.js";
import { showModuleLanding } from "./client-hud-v2-tech-requests.js";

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
  afterEach(() => {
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
});
