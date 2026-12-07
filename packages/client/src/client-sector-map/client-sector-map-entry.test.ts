// @vitest-environment happy-dom
// The Sector Map in game is Space View zoomed out, Dukes only (owner, 2026-12-07); the join card offers
// funding only once the public sector is full.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSectorListRows, publicSectorFull, sectorListHtml, type SectorBoard } from "../client-sector-list/client-sector-list.js";
import { createStrategicMapController } from "../client-space-view/client-strategic-map/client-strategic-map-controller.js";
import { LEAVE_QUIET_MS } from "../client-space-view/client-strategic-map/client-strategic-map-gestures.js";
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

describe("Sector Map entry guard", () => {
  const mount = () => mountSectorMapOverlay({ loadRows: vi.fn(async () => buildSectorListRows({ publicBoard: board() })), openHostedList: vi.fn(), canFund: () => true, storage: window.sessionStorage });
  it("opens over the Shop, which shares the My sectors panel class", () => {
    // Regression (review of PR 3217): the guard matched .hosted-sectors-panel, so an open Shop blocked the map.
    const shop = document.createElement("section");
    shop.className = "hosted-sectors-panel";
    shop.innerHTML = '<button type="button" data-shop-close>x</button>';
    document.body.appendChild(shop);
    mount();
    openSectorMap();
    expect(document.getElementById("sector-map-overlay")).not.toBeNull();
  });

  it("does not open over My sectors, which the map falls back to", () => {
    const list = document.createElement("section");
    list.className = "hosted-sectors-panel";
    list.innerHTML = '<button type="button" data-hosted-sectors-close>x</button>';
    document.body.appendChild(list);
    mount();
    openSectorMap();
    expect(document.getElementById("sector-map-overlay")).toBeNull();
  });

  it("keeps My sectors visible while Space View hides the HUD around it", () => {
    // Regression (review of PR 3217): the panel sits in #hud, which Space View hides with visibility.
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../client-hosted-sectors/client-hosted-sectors.css"), "utf8");
    expect(css).toMatch(/\.hosted-sectors-panel\s*\{[^}]*visibility:\s*visible/);
  });
});

describe("Space View's strategic map", () => {
  const mount = () => {
    let clock = 10_000;
    let onReturn: () => void = () => undefined;
    const onZoomedOutPastWidest = vi.fn((back: () => void) => { onReturn = back; });
    const screen = document.createElement("div");
    document.body.appendChild(screen);
    const map = createStrategicMapController({ screen, onSelectSystem: vi.fn(), onClose: vi.fn(), onZoomedOutPastWidest, now: () => clock });
    const canvas = screen.querySelector("canvas")!;
    const wheel = (deltaY: number, gapMs = 16): void => {
      clock += gapMs;
      canvas.dispatchEvent(new WheelEvent("wheel", { deltaY, cancelable: true }));
    };
    const pointer = (type: string, pointerId: number, clientX: number): void => {
      canvas.dispatchEvent(new PointerEvent(type, { pointerId, clientX, clientY: 100 }));
    };
    return { map, wheel, pointer, onZoomedOutPastWidest, returnFromMap: () => onReturn() };
  };

  it("carries on out to the Sector Map on a deliberate zoom out past its widest", () => {
    const { map, wheel, onZoomedOutPastWidest } = mount();
    map.show();
    wheel(100, LEAVE_QUIET_MS);
    wheel(100);
    expect(onZoomedOutPastWidest).not.toHaveBeenCalled();
    wheel(100);
    expect(onZoomedOutPastWidest).toHaveBeenCalledTimes(1);
    map.dispose();
  });

  it("does not let the zoom that revealed it, or trackpad momentum, run straight on out", () => {
    const { map, wheel, onZoomedOutPastWidest } = mount();
    map.show();
    for (let i = 0; i < 60; i += 1) wheel(40);
    expect(onZoomedOutPastWidest).not.toHaveBeenCalled();
    map.dispose();
  });

  it("ignores a sideways scroll", () => {
    // Regression (review of PR 3217): deltaY 0 counted as a zoom out and opened the Sector Map.
    const { map, wheel, onZoomedOutPastWidest } = mount();
    map.show();
    wheel(0, LEAVE_QUIET_MS);
    for (let i = 0; i < 20; i += 1) wheel(0);
    expect(onZoomedOutPastWidest).not.toHaveBeenCalled();
    map.dispose();
  });

  it("does not reopen on momentum still running after the Sector Map closes", () => {
    const { map, wheel, onZoomedOutPastWidest, returnFromMap } = mount();
    map.show();
    wheel(300, LEAVE_QUIET_MS);
    expect(onZoomedOutPastWidest).toHaveBeenCalledTimes(1);
    returnFromMap();
    for (let i = 0; i < 30; i += 1) wheel(60);
    expect(onZoomedOutPastWidest).toHaveBeenCalledTimes(1);
    wheel(300, LEAVE_QUIET_MS);
    expect(onZoomedOutPastWidest).toHaveBeenCalledTimes(2);
    map.dispose();
  });

  it("stops at the widest on a zoom out that started zoomed in", () => {
    // Regression (review of PR 3217): one long flick out from zoomed in carried on into the Sector Map.
    const { map, wheel, onZoomedOutPastWidest } = mount();
    map.show();
    for (let i = 0; i < 4; i += 1) wheel(-100, LEAVE_QUIET_MS);
    wheel(100, LEAVE_QUIET_MS);
    for (let i = 0; i < 40; i += 1) wheel(100);
    expect(onZoomedOutPastWidest).not.toHaveBeenCalled();
    map.dispose();
  });

  it("adds up single mouse-wheel notches a moment apart", () => {
    // Regression (review of PR 3217): notches 300 ms or more apart each started over and never left.
    const { map, wheel, onZoomedOutPastWidest } = mount();
    map.show();
    wheel(100, 400);
    wheel(100, 400);
    expect(onZoomedOutPastWidest).not.toHaveBeenCalled();
    wheel(100, 400);
    expect(onZoomedOutPastWidest).toHaveBeenCalledTimes(1);
    map.dispose();
  });

  it("stops at the widest on a pinch that started zoomed in", () => {
    const { map, wheel, pointer, onZoomedOutPastWidest } = mount();
    map.show();
    wheel(-100, LEAVE_QUIET_MS);
    pointer("pointerdown", 1, 100);
    pointer("pointerdown", 2, 300);
    for (let x = 295; x >= 110; x -= 5) pointer("pointermove", 2, x);
    expect(onZoomedOutPastWidest).not.toHaveBeenCalled();
    map.dispose();
  });

  it("leaves on a real pinch in, once, but not on two fingers wobbling", () => {
    const { map, pointer, onZoomedOutPastWidest } = mount();
    map.show();
    pointer("pointerdown", 1, 100);
    pointer("pointerdown", 2, 300);
    for (const x of [299, 300, 298, 300, 299]) pointer("pointermove", 2, x);
    expect(onZoomedOutPastWidest).not.toHaveBeenCalled();
    for (const x of [280, 282, 250, 252, 230, 200, 180]) pointer("pointermove", 2, x);
    expect(onZoomedOutPastWidest).toHaveBeenCalledTimes(1);
    map.dispose();
  });
});

describe("Funding on the join card", () => {
  it("counts no landing site as full, and falls back to every sector full without a public row", () => {
    expect(publicSectorFull(buildSectorListRows({ publicBoard: board({ noLandingSite: true }) }))).toBe(true);
    const hostedOnly = (full: boolean) => buildSectorListRows({ hostedSectors: [{ sectorId: "a", state: "open", title: "A" }], hostedBoards: new Map([["a", board({ full })]]) });
    expect(publicSectorFull(hostedOnly(true))).toBe(true);
    expect(publicSectorFull(hostedOnly(false))).toBe(false);
  });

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
