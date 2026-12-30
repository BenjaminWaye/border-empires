// @vitest-environment happy-dom
// The 2D notice through the HUD's own call, with the pieces it reads for real (only the renderer choice is faked).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { noteNoticeGatePress, resetNoticeGateForTests } from "../client-notice-gate/client-notice-gate.js";
import { resetRendererFallbackNotice } from "../client-renderer-fallback-notice/client-renderer-fallback-notice.js";
import { createInitialState } from "../client-state/client-state.js";
import { renderRendererPromptOverlay } from "./client-renderer-prompt-overlay.js";

vi.mock("../client-renderer-mode.js", async (original) => ({ ...(await original<object>()), prefers2DRendererMode: true, isTrue3DRendererActive: () => false }));

const ready = () => {
  const state = createInitialState();
  state.connection = "initialized";
  state.authSessionReady = true;
  state.profileSetupRequired = false;
  state.needsSeasonJoin = false;
  state.changelog.open = false;
  state.activityDashboard.open = false;
  state.activityDashboard.chronicleOpen = false;
  state.activityDashboard.loading = false;
  return state;
};
const render = (state: ReturnType<typeof ready>): void =>
  renderRendererPromptOverlay({ state, overlayEl: document.createElement("div"), wsUrl: "", storageSet: () => undefined, renderHud: () => undefined });
const visible = (): boolean => {
  const notice = document.getElementById("be-renderer-fallback-notice");
  return notice !== null && notice.style.display !== "none";
};

describe("the 2D map notice", () => {
  beforeEach(() => {
    resetRendererFallbackNotice();
    resetNoticeGateForTests();
    document.body.innerHTML = "";
    window.localStorage.clear();
  });

  it("makes way when the Chronicle opens after it, and comes back", () => {
    const state = ready();
    render(state);
    expect(visible()).toBe(true);
    state.activityDashboard.chronicleOpen = true;
    render(state);
    expect(visible()).toBe(false);
    state.activityDashboard.chronicleOpen = false;
    render(state);
    expect(visible()).toBe(true);
  });

  it("waits for a tap to end before it shows, but stays under a tap on itself", () => {
    const state = ready();
    noteNoticeGatePress(true, Date.now());
    render(state);
    expect(visible()).toBe(false);
    resetNoticeGateForTests();
    render(state);
    noteNoticeGatePress(true, Date.now());
    render(state);
    expect(visible()).toBe(true);
  });

  it("waits for the landing page and a House's letter", () => {
    const state = ready();
    state.needsSeasonJoin = true;
    state.joinSeasonOverlayOpen = true;
    render(state);
    expect(visible()).toBe(false);
    state.needsSeasonJoin = false;
    document.body.innerHTML = '<div class="ae-card"></div>';
    render(state);
    expect(visible()).toBe(false);
    document.body.innerHTML = "";
    render(state);
    expect(visible()).toBe(true);
  });
});
