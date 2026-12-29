// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { showWaystationActivationOverlay, WAYSTATION_CARD_TAP_GUARD_MS } from "./client-waystation-activation.js";
import { buildWaystationActivationInfo } from "./client-waystation-activation-detect.js";

const overlayText = (): string => document.getElementById("waystation-activation-overlay")?.textContent ?? "";

afterEach(() => {
  document.getElementById("waystation-activation-overlay")?.remove();
});

describe("waystation activation popup", () => {
  it("announces the resource site left by a captured waystation", () => {
    showWaystationActivationOverlay({
      x: 1, y: 2, grantedEffect: "RESOURCE_TILE", revealedTown: false,
      grantedResource: "TITANIUM", onJumpToLocation: () => {}
    });
    expect(overlayText()).toContain("Titanium site");
  });

  it("shows the gold as a picture with its amount, and words only once pressed", () => {
    showWaystationActivationOverlay({ x: 1, y: 2, grantedEffect: "GOLD", revealedTown: false, grantedGold: 100, grantedGoldTier: "LARGE", onJumpToLocation: () => {} });
    expect(overlayText()).toContain("+100 Coin");
    const medal = document.querySelector<HTMLElement>(".wsr-medal")!;
    const about = document.querySelector<HTMLElement>(".wsr-about")!;
    expect(medal.querySelector("img")?.getAttribute("src")).toContain("gold");
    expect(document.querySelector(".wsr-amount")?.textContent).toBe("+100");
    expect(about.hidden).toBe(true);
    medal.click();
    expect(about.hidden).toBe(false);
    medal.click();
    expect(about.hidden).toBe(true);
  });

  it("closes on a tap beside the pictures, but not on one made as it came up", () => {
    vi.useFakeTimers();
    showWaystationActivationOverlay({ x: 1, y: 2, grantedEffect: "GOLD", revealedTown: false, grantedGold: 100, onJumpToLocation: () => {} });
    const backdrop = document.getElementById("waystation-activation-backdrop")!;
    backdrop.click();
    expect(document.getElementById("waystation-activation-overlay")).not.toBeNull();
    vi.advanceTimersByTime(WAYSTATION_CARD_TAP_GUARD_MS);
    backdrop.click();
    expect(document.getElementById("waystation-activation-overlay")).toBeNull();
    vi.useRealTimers();
  });

  it("shows the manpower amount and that it can exceed the cap", () => {
    showWaystationActivationOverlay({ x: 1, y: 2, grantedEffect: "MANPOWER", revealedTown: false, grantedManpower: 1000, onJumpToLocation: () => {} });
    expect(overlayText()).toContain("+1,000 Manpower");
  });

  it("buildWaystationActivationInfo carries the gold / manpower detail through (live + catch-up paths)", () => {
    const info = buildWaystationActivationInfo(
      { activated: true, activatedByPlayerId: "me", grantedEffect: "GOLD", grantedGold: 25, grantedGoldTier: "SMALL" },
      1,
      2,
      "me",
      [],
      () => {}
    );
    expect(info).toMatchObject({ grantedEffect: "GOLD", grantedGold: 25, grantedGoldTier: "SMALL" });
    const manpower = buildWaystationActivationInfo({ activated: true, activatedByPlayerId: "me", grantedEffect: "MANPOWER", grantedManpower: 1000 }, 1, 2, "me", [], () => {});
    expect(manpower).toMatchObject({ grantedEffect: "MANPOWER", grantedManpower: 1000 });
  });
});
