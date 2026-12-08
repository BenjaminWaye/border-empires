// @vitest-environment happy-dom
// The galaxy button for players without a Planet who are in a hosted sector too, and Space View's hint that
// zooming on out of the strategic map reaches the Sector Map (owner, 2026-12-08).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStrategicMapController } from "../client-space-view/client-strategic-map/client-strategic-map-controller.js";
import { LEAVE_QUIET_MS } from "../client-space-view/client-strategic-map/client-strategic-map-gestures.js";
import { buildSectorListRows } from "../client-sector-list/client-sector-list.js";
import type { HostedSectorState } from "../client-hosted-sectors/client-hosted-sectors-api.js";
import { openSectorMap, registerSectorMapOpener } from "./client-sector-map-entry.js";
import { SECTOR_MAP_START_ZOOM, sectorMapStartView, sectorPoints } from "./client-sector-map-layer.js";
import { clampView } from "./client-sector-map-clusters.js";
import { mountSectorMapOverlay } from "./client-sector-map-overlay.js";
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

  it("keeps [hidden] in a rule of its own, so browsers without :has() still hide the button", () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "client-sector-map-launcher.css"), "utf8");
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((rule) => rule.split("{")[0]!.trim());
    const hiddenRule = rules.find((selectors) => selectors.includes(".sector-map-launcher[hidden]"));
    expect(hiddenRule).toBe(".sector-map-launcher[hidden]");
  });

  it("keeps the answer of the latest refresh when an older one finishes after it", async () => {
    const answers: Array<(states: HostedSectorState[]) => void> = [];
    const launcher = mountSectorMapLauncher({
      whenAuthReady: () => new Promise(() => undefined),
      hostedSectorStates: () => new Promise((resolve) => { answers.push(resolve); })
    });
    const signedIn = launcher.refresh();
    const signedOut = launcher.refresh();
    answers[1]!([]);
    await signedOut;
    answers[0]!(["open"]);
    await signedIn;
    expect(button().hidden).toBe(true);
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

describe("The Sector Map opened in game", () => {
  const rows = () => buildSectorListRows({
    publicBoard: { status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false },
    hostedSectors: [{ sectorId: "s-far", state: "open", title: "Far" }, { sectorId: "s-near", state: "open", title: "Near" }]
  });

  it("starts centred on this page's sector, with the others still in view", () => {
    const points = sectorPoints(rows());
    const here = points.find((point) => point.key === "public")!;
    const view = sectorMapStartView(rows(), false, true);
    expect(view).toEqual(clampView({ ...view, x: here.x, y: here.y }));
    expect(view.zoom).toBeLessThanOrEqual(SECTOR_MAP_START_ZOOM);
    // The join card's map is unchanged: framed around all of the player's sectors.
    expect(sectorMapStartView(rows())).not.toEqual(view);
  });

  it("shows this page's sector with Return, which closes the map back into the game", async () => {
    const onClose = vi.fn();
    mountSectorMapOverlay({ loadRows: async () => rows(), openHostedList: vi.fn(), canFund: () => false, storage: window.sessionStorage });
    openSectorMap(onClose);
    await vi.waitFor(() => expect(document.querySelector('[data-sector-card="public"] [data-sector-map-close]')).not.toBeNull());
    document.querySelector<HTMLElement>('[data-sector-card="public"] [data-sector-map-close]')!.click();
    expect(document.getElementById("sector-map-overlay")).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
