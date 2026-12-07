// @vitest-environment happy-dom
// The Sector Map in game is Space View zoomed out, Dukes only (owner, 2026-12-07); the join card offers
// funding only once the public sector is full.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSectorListRows, publicSectorFull, sectorListHtml, type SectorBoard } from "../client-sector-list/client-sector-list.js";
import { createStrategicMapController, PAST_WIDEST_GRACE_MS } from "../client-space-view/client-strategic-map/client-strategic-map-controller.js";
import { openSectorMap, registerSectorMapOpener } from "./client-sector-map-entry.js";
import { mountSectorMapOverlay } from "./client-sector-map-overlay.js";

const board = (overrides: Partial<SectorBoard> = {}): SectorBoard => ({ status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false, ...overrides });

afterEach(() => {
  registerSectorMapOpener(undefined);
  document.body.innerHTML = "";
});

describe("Sector Map entry", () => {
  it("does nothing in a build without hosted sectors", () => {
    expect(openSectorMap()).toBe(false);
  });

  it("opens the overlay once it is mounted, and not a second time while open", async () => {
    const loadRows = vi.fn(async () => buildSectorListRows({ publicBoard: board() }));
    mountSectorMapOverlay({ loadRows, openHostedList: vi.fn(), canFund: () => true, storage: window.sessionStorage });
    expect(openSectorMap()).toBe(true);
    expect(document.getElementById("sector-map-overlay")).not.toBeNull();
    await Promise.resolve();
    openSectorMap();
    expect(loadRows).toHaveBeenCalledTimes(1);
  });
});

describe("Space View's strategic map", () => {
  const mount = () => {
    let clock = 10_000;
    const onZoomedOutPastWidest = vi.fn();
    const screen = document.createElement("div");
    document.body.appendChild(screen);
    const map = createStrategicMapController({ screen, onSelectSystem: vi.fn(), onClose: vi.fn(), onZoomedOutPastWidest, now: () => clock });
    const canvas = screen.querySelector("canvas")!;
    const wheel = (deltaY: number): void => { canvas.dispatchEvent(new WheelEvent("wheel", { deltaY, cancelable: true })); };
    return { map, wheel, onZoomedOutPastWidest, advance: (ms: number) => { clock += ms; } };
  };

  it("carries on out to the Sector Map when zoomed out past its widest", () => {
    const { map, wheel, onZoomedOutPastWidest, advance } = mount();
    map.show();
    advance(PAST_WIDEST_GRACE_MS);
    wheel(100);
    expect(onZoomedOutPastWidest).toHaveBeenCalledTimes(1);
    map.dispose();
  });

  it("holds a moment first, so the zoom that revealed it does not run straight on out", () => {
    const { map, wheel, onZoomedOutPastWidest } = mount();
    map.show();
    wheel(100);
    expect(onZoomedOutPastWidest).not.toHaveBeenCalled();
    map.dispose();
  });

  it("only zooms out, without leaving, while zoomed in", () => {
    const { map, wheel, onZoomedOutPastWidest, advance } = mount();
    map.show();
    advance(PAST_WIDEST_GRACE_MS);
    wheel(-100);
    wheel(100);
    expect(onZoomedOutPastWidest).not.toHaveBeenCalled();
    wheel(100);
    expect(onZoomedOutPastWidest).toHaveBeenCalledTimes(1);
    map.dispose();
  });
});

describe("Funding on the join card", () => {
  it("is offered only once the public sector is full, waiting or not", () => {
    const open = buildSectorListRows({ publicBoard: board() });
    const full = buildSectorListRows({ publicBoard: board({ full: true }) });
    expect(publicSectorFull(open)).toBe(false);
    expect(publicSectorFull(full)).toBe(true);
    expect(publicSectorFull([])).toBe(false);
    expect(sectorListHtml(open, publicSectorFull(open), true)).not.toContain("Fund a new sector");
    expect(sectorListHtml(full, publicSectorFull(full), true)).toContain("Fund a new sector");
  });
});
