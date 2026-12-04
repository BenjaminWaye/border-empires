// @vitest-environment happy-dom
// Regressions from the #3150 code review (2026-12-04): touch taps after a pan,
// wheel zoom, a map with nothing to zoom, the join map's zoom between visits,
// the list fallback at 1,000 open sectors, this page's own sector in the
// listing, and an open sector that cannot be entered.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSectorListRows, OPEN_LIST_MAX, sectorListHtml, type OpenSectorListItem, type SectorBoard, type SectorListRow } from "../client-sector-list/client-sector-list.js";
import { handleOpenSectorEntryClick, OPEN_SECTOR_ENTRY_ERROR } from "../client-sector-list/client-open-sector-entry.js";
import { renderJoinSeasonOverlay } from "../client-join-season-overlay.js";
import { readLandIntent, resetPageLandIntent } from "../client-sector-land-intent/client-sector-land-intent.js";
import { FIT_VIEW, projectToBox, SECTOR_MAP_MAX_ZOOM, wheelZoomFactor, zoomViewAt } from "./client-sector-map-clusters.js";
import { bindSectorMap, sectorMapHtml, sectorMapViewFor } from "./client-sector-map-html.js";
import { createSectorMapOverlay } from "./client-sector-map-overlay.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const board = (overrides: Partial<SectorBoard> = {}): SectorBoard => ({ status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false, ...overrides });

const openSectors = (count: number, wsUrl = (index: number) => `ws://127.0.0.1:${4000 + index}/ws`): OpenSectorListItem[] =>
  Array.from({ length: count }, (_, index) => ({
    sectorId: `open-${index}`,
    title: `Open ${index}`,
    wsUrl: wsUrl(index),
    board: board({ seasonId: `hosted-open-${index}`, startedAt: Date.now() - DAY_MS, full: index % 10 === 0 })
  }));

const galaxyRows = (count: number): SectorListRow[] => buildSectorListRows({ publicBoard: board({ seasonId: "season-9" }), openSectors: openSectors(count) });

const mountMap = (rows: readonly SectorListRow[]) => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const onSelect = vi.fn();
  const layer = { rows, selectedKey: "public", canFund: false, fundProminent: false };
  host.innerHTML = sectorMapHtml({ ...layer, cardHtml: "", view: sectorMapViewFor(host) });
  const map = host.querySelector<HTMLElement>(".sector-map")!;
  // happy-dom lays nothing out: give the map a 400px box so drags and the wheel have a size to work in.
  map.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400, x: 0, y: 0, toJSON: () => ({}) });
  bindSectorMap(host, { layer, onSelect, storage: window.sessionStorage });
  return { host, onSelect, map };
};

const pointer = (type: string, x: number, init: PointerEventInit = {}): PointerEvent =>
  new PointerEvent(type, { bubbles: true, clientX: x, clientY: 100, button: 0, buttons: type === "pointerup" ? 0 : 1, isPrimary: true, pointerId: 1, ...init });

/** Zooms in, then drags the map 60px: a real pan (moved past the threshold). */
const dragMap = (host: HTMLElement, map: HTMLElement): void => {
  host.querySelector<HTMLButtonElement>('[data-sector-map-zoom="in"]')?.click();
  map.dispatchEvent(pointer("pointerdown", 100));
  map.dispatchEvent(pointer("pointermove", 160));
  map.dispatchEvent(pointer("pointerup", 160));
  expect(sectorMapViewFor(host)).not.toEqual({ zoom: 2, x: 0, y: 0 });
};

const nextTask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  resetPageLandIntent();
  window.sessionStorage.clear();
  document.body.innerHTML = "";
  document.body.classList.remove("season-lobby-active");
});

describe("dragging the map", () => {
  it("lets Enter select a focused marker after a touch pan, which no click follows", async () => {
    const { host, onSelect, map } = mountMap(galaxyRows(3));
    dragMap(host, map);
    // A touch pan ends with no click. Later, Enter on a focused marker clicks it with no pointer events.
    await nextTask();
    const marker = host.querySelector<HTMLButtonElement>("[data-sector-map-select]")!;
    marker.click();
    expect(onSelect).toHaveBeenCalledWith(marker.dataset.sectorMapSelect);
  });

  it("swallows the click a mouse drag ends in, and captures the pointer once the drag starts", () => {
    const { host, onSelect, map } = mountMap(galaxyRows(3));
    const capture = vi.fn();
    map.setPointerCapture = capture;
    map.hasPointerCapture = () => false;
    host.querySelector<HTMLButtonElement>('[data-sector-map-zoom="in"]')?.click();
    map.dispatchEvent(pointer("pointerdown", 100));
    // Not on press: that would send a plain tap's click to the map instead of its marker.
    expect(capture).not.toHaveBeenCalled();
    map.dispatchEvent(pointer("pointermove", 160));
    expect(capture).toHaveBeenCalledWith(1);
    map.dispatchEvent(pointer("pointerup", 160));
    host.querySelector<HTMLButtonElement>("[data-sector-map-select]")!.click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("never pans on a hover after a press that ended off the map", () => {
    const { host, map } = mountMap(galaxyRows(3));
    host.querySelector<HTMLButtonElement>('[data-sector-map-zoom="in"]')?.click();
    const before = sectorMapViewFor(host);
    // Pressed on the map, released outside before any drag: the map never heard the pointerup.
    map.dispatchEvent(pointer("pointerdown", 100));
    map.dispatchEvent(pointer("pointermove", 180, { buttons: 0 }));
    expect(sectorMapViewFor(host)).toEqual(before);
    // A press interrupted by switching windows, or by losing the capture, ends there too.
    map.dispatchEvent(pointer("pointerdown", 100));
    window.dispatchEvent(new Event("blur"));
    map.dispatchEvent(pointer("pointermove", 180));
    expect(sectorMapViewFor(host)).toEqual(before);
    map.dispatchEvent(pointer("pointerdown", 100));
    map.dispatchEvent(pointer("lostpointercapture", 100));
    map.dispatchEvent(pointer("pointermove", 180));
    expect(sectorMapViewFor(host)).toEqual(before);
  });

  it("pans with the primary button only", () => {
    const { host, map } = mountMap(galaxyRows(3));
    host.querySelector<HTMLButtonElement>('[data-sector-map-zoom="in"]')?.click();
    const before = sectorMapViewFor(host);
    map.dispatchEvent(pointer("pointerdown", 100, { button: 2 }));
    map.dispatchEvent(pointer("pointermove", 200, { button: 2 }));
    expect(sectorMapViewFor(host)).toEqual(before);
    map.dispatchEvent(pointer("pointerdown", 100, { isPrimary: false, pointerId: 2 }));
    map.dispatchEvent(pointer("pointermove", 200, { isPrimary: false, pointerId: 2 }));
    expect(sectorMapViewFor(host)).toEqual(before);
    map.dispatchEvent(pointer("pointerdown", 100));
    map.dispatchEvent(pointer("pointermove", 200));
    expect(sectorMapViewFor(host)).not.toEqual(before);
  });
});

describe("wheel zoom", () => {
  it("zooms in proportion to the wheel's travel, and not at all for an empty or sideways event", () => {
    expect(wheelZoomFactor(0, 0, 0)).toBe(1);
    expect(wheelZoomFactor(40, 3, 0)).toBe(1);
    // One small trackpad event is a small step, not ×1.5.
    expect(wheelZoomFactor(0, -4, 0)).toBeGreaterThan(1);
    expect(wheelZoomFactor(0, -4, 0)).toBeLessThan(1.05);
    expect(wheelZoomFactor(0, 4, 0)).toBeLessThan(1);
    // Lines and pages count as pixels; one event never more than doubles or halves.
    expect(wheelZoomFactor(0, -3, 1)).toBeCloseTo(wheelZoomFactor(0, -48, 0));
    // A momentum flick reports thousands of pixels in one event: one + press at most.
    expect(wheelZoomFactor(0, -3000, 0)).toBe(1.5);
    expect(wheelZoomFactor(0, 5, 2)).toBeCloseTo(1 / 1.5);
  });

  it("does not reach the deepest zoom from one trackpad flick", () => {
    const { host, map } = mountMap(galaxyRows(3));
    for (let step = 0; step < 20; step += 1) map.dispatchEvent(new WheelEvent("wheel", { deltaY: -4, bubbles: true, cancelable: true }));
    expect(sectorMapViewFor(host).zoom).toBeGreaterThan(1);
    expect(sectorMapViewFor(host).zoom).toBeLessThan(SECTOR_MAP_MAX_ZOOM / 8);
    map.dispatchEvent(new WheelEvent("wheel", { deltaY: 0, deltaX: 30, bubbles: true, cancelable: true }));
    expect(sectorMapViewFor(host).zoom).toBeGreaterThan(1);
  });

  it("keeps the point under the cursor in place", () => {
    const view = { zoom: 2, x: 0.1, y: -0.2 };
    const next = zoomViewAt(view, 2, 30, 70);
    const gx = view.x + (30 - 50) / (view.zoom * 42);
    const gy = view.y + (70 - 50) / (view.zoom * 42);
    const after = projectToBox(next, gx, gy);
    expect(after.left).toBeCloseTo(30, 1);
    expect(after.top).toBeCloseTo(70, 1);
    expect(zoomViewAt(view, 0.25, 30, 70)).toEqual(FIT_VIEW);
  });

  it("zooms one step at most for a momentum flick's single huge event", () => {
    const { host, map } = mountMap(galaxyRows(3));
    map.dispatchEvent(new WheelEvent("wheel", { deltaY: -3000, bubbles: true, cancelable: true }));
    expect(sectorMapViewFor(host).zoom).toBe(1.5);
  });

  it("goes back to the whole galaxy, and lets the page scroll, when the zoom bar goes away", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const draw = (rows: readonly SectorListRow[]): void => {
      const layer = { rows, selectedKey: "public", canFund: false, fundProminent: false };
      host.innerHTML = sectorMapHtml({ ...layer, cardHtml: "", view: sectorMapViewFor(host) });
      bindSectorMap(host, { layer, onSelect: vi.fn(), storage: window.sessionStorage });
    };
    draw(galaxyRows(30));
    host.querySelector<HTMLButtonElement>('[data-sector-map-zoom="in"]')?.click();
    expect(sectorMapViewFor(host).zoom).toBe(2);
    expect(host.querySelector(".sector-map")?.classList.contains("is-static")).toBe(false);
    // The listing refresh failed: only the player's own sector is left, and no zoom bar.
    draw(buildSectorListRows({ publicBoard: board() }).concat(buildSectorListRows({ hostedSectors: [{ sectorId: "s1", state: "open", title: "Mine" }] })));
    expect(host.querySelector("[data-sector-map-zoom]")).toBeNull();
    expect(sectorMapViewFor(host)).toEqual(FIT_VIEW);
    expect(host.querySelector(".sector-map")?.classList.contains("is-static")).toBe(true);
    expect(host.querySelector(".sector-map-hint")?.textContent).not.toContain("Plus");
  });

  it("leaves a map without open sectors (no zoom bar) unzoomable", () => {
    const rows = buildSectorListRows({ publicBoard: board(), hostedSectors: [{ sectorId: "s1", state: "open", title: "Mine" }] });
    const { host, map } = mountMap(rows);
    expect(host.querySelector("[data-sector-map-zoom]")).toBeNull();
    map.dispatchEvent(new WheelEvent("wheel", { deltaY: -400, bubbles: true, cancelable: true }));
    map.dispatchEvent(new KeyboardEvent("keydown", { key: "+", bubbles: true }));
    expect(sectorMapViewFor(host)).toEqual(FIT_VIEW);
  });
});

describe("the join map between visits", () => {
  it("opens on the whole galaxy again after the card was closed", () => {
    const state = {
      needsSeasonJoin: true, joinSeasonOverlayOpen: true, joinSeasonId: "season-9", joinSeasonPending: false, joinSeasonWaiting: false,
      seasonPending: false, seasonPendingScheduledStartAt: 0, seasonLobbyWaitingCount: 0, seasonLobbyMaxPlayers: 0, seasonLobbyRoster: [],
      profileSetupRequired: false, seasonStartedAt: 0, singleContest: false, joinSeasonClosedMessage: "", sectorListRows: galaxyRows(30), sectorListLoadedFor: "",
      sectorMapSelectedKey: "", authIsGuest: false, authEmail: "house@example.com", me: "me-1", playerColors: new Map(),
      leaderboard: { overall: [] as unknown[], selfOverall: undefined as unknown, byTiles: [], byIncome: [], byTechs: [] }
    };
    const overlayEl = document.createElement("div");
    document.body.appendChild(overlayEl);
    const renderHud = vi.fn(() => renderJoinSeasonOverlay({ state: state as never, overlayEl, renderHud, joinSeason: () => true }));
    renderHud();
    overlayEl.querySelector<HTMLButtonElement>('[data-sector-map-zoom="in"]')?.click();
    expect(sectorMapViewFor(overlayEl).zoom).toBe(2);
    state.joinSeasonOverlayOpen = false;
    renderHud();
    state.joinSeasonOverlayOpen = true;
    renderHud();
    expect(sectorMapViewFor(overlayEl)).toEqual(FIT_VIEW);
  });
});

describe("the sector list without the map", () => {
  it("names a few open sectors, those with room first, and counts the rest", () => {
    const rows = buildSectorListRows({ publicBoard: board(), hostedSectors: [{ sectorId: "s1", state: "open", title: "Mine" }], openSectors: openSectors(1_000) });
    const el = document.createElement("div");
    el.innerHTML = sectorListHtml(rows, false);
    const named = Array.from(el.querySelectorAll<HTMLElement>("[data-sector-row]"));
    expect(named).toHaveLength(2 + OPEN_LIST_MAX);
    // open-0 is full; the first eight with room are named.
    expect(named.slice(2).map((row) => row.dataset.sectorRow)).toEqual(["hosted:open-1", "hosted:open-2", "hosted:open-3", "hosted:open-4", "hosted:open-5", "hosted:open-6", "hosted:open-7", "hosted:open-8"]);
    expect(el.querySelector(".sector-list-more")?.textContent).toContain(`${1_000 - OPEN_LIST_MAX} more open sectors`);
  });

  it("never offers this page's own sector as one to enter when its board could not be read", () => {
    const rows = buildSectorListRows({ publicBoard: board(), hosted: { sectorId: "open-2", title: "Here" }, openSectors: openSectors(4) });
    expect(rows.find((row) => row.key === "hosted:open-2")).toBeUndefined();
    expect(rows.filter((row) => row.action === "enter-open").map((row) => row.sectorId)).toEqual(["open-1", "open-3"]);
  });
});

describe("an open sector that cannot be entered", () => {
  it("keeps the map open, says so, and leaves no Land here note behind", async () => {
    const rows = buildSectorListRows({ publicBoard: board({ seasonId: "season-9" }), openSectors: openSectors(2, () => "ftp://not-a-sector/ws") });
    const overlay = createSectorMapOverlay({ loadRows: async () => rows, openHostedList: vi.fn(), canFund: () => false, storage: window.sessionStorage });
    await overlay.open();
    const el = document.getElementById("sector-map-overlay")!;
    el.querySelector<HTMLButtonElement>('[data-sector-map-select="hosted:open-1"]')!.click();
    const land = el.querySelector<HTMLButtonElement>("[data-sector-land]")!;
    expect(land.matches("[data-sector-enter-open]")).toBe(true);
    land.click();
    expect(readLandIntent(window.sessionStorage)?.target).toBe("hosted:open-1");
    // The page-wide entry listener (mountOpenSectorEntry) runs after the map's own handlers.
    const navigate = vi.fn();
    expect(handleOpenSectorEntryClick(land, { storage: window.sessionStorage, pageIsLocal: true, navigate })).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    expect(overlay.isOpen()).toBe(true);
    expect(readLandIntent(window.sessionStorage)).toBeUndefined();
    expect(el.querySelector('[role="alert"]')?.textContent).toBe(OPEN_SECTOR_ENTRY_ERROR);
    // A second try does not stack a second message.
    handleOpenSectorEntryClick(land, { storage: window.sessionStorage, pageIsLocal: true, navigate });
    expect(el.querySelectorAll('[role="alert"]')).toHaveLength(1);
  });
});
