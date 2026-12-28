// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { renderTargetingOverlay } from "./client-hud-targeting-overlay.js";

vi.mock("../client-scout-drone/client-scout-drone-hud.js", () => ({ renderScoutDroneHud: vi.fn() }));

// Regression (fast playtest run 7, pt-techtree): the magnifier and drone pill covered the Aether Wall card's Cancel on a phone.
describe("targeting card", () => {
  it("marks the page while an ability is aimed, so the phone's bottom controls step aside", () => {
    const state = createInitialState();
    const overlay = document.createElement("div");
    const clear = vi.fn(() => { state.aetherWallTargeting.active = false; });
    const render = (): void =>
      renderTargetingOverlay(state, overlay, {
        crystalTargetingTone: () => "amber",
        crystalTargetingTitle: () => "",
        clearCrystalTargeting: clear,
        keyFor: (x, y) => `${x},${y}`,
        parseKey: () => ({ x: 0, y: 0 }),
        rerender: () => render()
      });
    state.aetherWallTargeting.active = true;
    render();
    expect(document.body.classList.contains("targeting-armed")).toBe(true);
    overlay.querySelector<HTMLButtonElement>("#targeting-cancel")?.click();
    expect(document.body.classList.contains("targeting-armed")).toBe(false);
  });
});
