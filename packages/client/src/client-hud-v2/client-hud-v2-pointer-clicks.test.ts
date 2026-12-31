// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type HudV2Deps, screen } from "./client-hud-v2-context.js";
import { installAlertCenterToMap } from "./client-hud-v2-pointer-clicks.js";

const setup = (): { button: HTMLButtonElement; renderHud: ReturnType<typeof vi.fn> } => {
  document.body.innerHTML = `<section id="hud-v2-screen"></section><button id="capture-goto"></button>`;
  const renderHud = vi.fn();
  installAlertCenterToMap({ state: { activePanel: null }, renderHud } as unknown as HudV2Deps);
  screen.id = "ranks";
  return { button: document.querySelector<HTMLButtonElement>("#capture-goto")!, renderHud };
};

// Regression (fast playtest run 3, pt-predator): the enemy-flag alert's Center, tapped on Ranks, moved the map
// underneath the screen and looked like it did nothing.
describe("an alert's Center over an open screen", () => {
  beforeEach(() => { screen.id = null; });

  it("closes the screen so the place is seen", () => {
    const { button } = setup();
    button.dataset.feedFocusX = "4";
    button.click();
    expect(screen.id).toBeNull();
  });

  it("leaves the screen alone when the alert opens a panel instead", () => {
    const { button } = setup();
    button.dataset.captureOpenPanel = "domains";
    button.click();
    expect(screen.id).toBe("ranks");
  });
});
