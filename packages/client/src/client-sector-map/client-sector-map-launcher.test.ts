// @vitest-environment happy-dom
// The galaxy button for players without a Planet who are in a hosted sector too, and Space View's hint that
// zooming on out of the strategic map reaches the Sector Map (owner, 2026-12-08).
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStrategicMapController } from "../client-space-view/client-strategic-map/client-strategic-map-controller.js";
import { LEAVE_QUIET_MS } from "../client-space-view/client-strategic-map/client-strategic-map-gestures.js";
import { registerSectorMapOpener } from "./client-sector-map-entry.js";
import { mountSectorMapLauncher, sectorMapLauncherShown } from "./client-sector-map-launcher.js";

afterEach(() => {
  registerSectorMapOpener(undefined);
  document.body.innerHTML = "";
});

const button = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>("[data-sector-map-launcher]")!;

describe("The galaxy button", () => {
  it("is shown only while the player is in a running hosted sector and has no Space View", () => {
    expect(sectorMapLauncherShown(["open"], false)).toBe(true);
    expect(sectorMapLauncherShown(["funding", "ended", "deleted"], false)).toBe(false);
    expect(sectorMapLauncherShown([], false)).toBe(false);
    expect(sectorMapLauncherShown(["open"], true)).toBe(false);
  });

  it("appears once the hosted sectors load, and opens the Sector Map", async () => {
    const open = vi.fn();
    registerSectorMapOpener(open);
    const launcher = mountSectorMapLauncher({ whenAuthReady: async () => undefined, hostedSectorStates: async () => ["open"] });
    await launcher.refresh();
    expect(button().hidden).toBe(false);
    button().click();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("stays hidden for a Duke, whose Space View leads there", async () => {
    document.body.insertAdjacentHTML("beforeend", '<button data-space-view-launcher></button>');
    const launcher = mountSectorMapLauncher({ whenAuthReady: async () => undefined, hostedSectorStates: async () => ["open"] });
    await launcher.refresh();
    expect(button().hidden).toBe(true);
  });

  it("stays hidden when the hosted list cannot be read", async () => {
    const launcher = mountSectorMapLauncher({ whenAuthReady: async () => undefined, hostedSectorStates: async () => { throw new Error("offline"); } });
    await launcher.refresh();
    expect(button().hidden).toBe(true);
  });
});

describe("Space View's zoom-out hint", () => {
  const mount = (canZoomOutPastWidest: () => boolean) => {
    let clock = 10_000;
    const screen = document.createElement("div");
    document.body.appendChild(screen);
    const map = createStrategicMapController({ screen, onSelectSystem: vi.fn(), onClose: vi.fn(), onZoomedOutPastWidest: vi.fn(), canZoomOutPastWidest, now: () => clock });
    const wheel = (deltaY: number): void => {
      clock += LEAVE_QUIET_MS;
      screen.querySelector("canvas")!.dispatchEvent(new WheelEvent("wheel", { deltaY, cancelable: true }));
    };
    return { map, wheel, hint: () => screen.querySelector<HTMLElement>("[data-space-view-zoom-out-hint]")! };
  };

  it("shows at the widest, and not once zoomed in or with the map closed", () => {
    const { map, wheel, hint } = mount(() => true);
    expect(hint().hidden).toBe(true);
    map.show();
    expect(hint().hidden).toBe(false);
    wheel(-100);
    expect(hint().hidden).toBe(true);
    wheel(100);
    expect(hint().hidden).toBe(false);
    map.hide();
    expect(hint().hidden).toBe(true);
    map.dispose();
  });

  it("does not show in a build without a Sector Map", () => {
    const { map, hint } = mount(() => false);
    map.show();
    expect(hint().hidden).toBe(true);
    map.dispose();
  });
});
