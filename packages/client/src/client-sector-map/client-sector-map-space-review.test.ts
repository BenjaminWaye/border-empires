// @vitest-environment happy-dom
// The space Sector Map's UI review fixes (2026-12-05): the map centres above
// the phone's sheet and the sheet folds; a key says what the shapes mean; the
// selected sector keeps its name; the arrow keys reach unclaimed stars.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSectorListRows, type SectorBoard, type SectorListRow } from "../client-sector-list/client-sector-list.js";
import { FIT_VIEW } from "./client-sector-map-clusters.js";
import { bindSectorMap, resetSectorMapView, sectorMapHtml, sectorMapKeyHtml } from "./client-sector-map-html.js";
import { OPEN_LABELS_MAX, sectorMapLayerHtml, STAR_PICK_COUNT, STAR_PICK_MIN_ZOOM, starPicks } from "./client-sector-map-layer.js";
import { sectorMapLiftPx } from "./client-sector-map-sheet.js";
import { galaxyStarsNow, galaxyStarStates, starKey } from "./client-sector-map-stars.js";

const board = (overrides: Partial<SectorBoard> = {}): SectorBoard => ({ status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false, ...overrides });
const manyOpen = (count: number): SectorListRow[] =>
  buildSectorListRows({
    publicBoard: board({ seasonId: "season-9" }),
    openSectors: Array.from({ length: count }, (_, n) => ({ sectorId: `open-${n}`, title: `Open ${n}`, wsUrl: `ws://127.0.0.1:${4000 + n}/ws`, starIndex: n * 3, board: board({ seasonId: `s${n}` }) }))
  });

const setMedia = (matches: boolean): void => {
  window.matchMedia = vi.fn().mockReturnValue({ matches, addEventListener: () => undefined, removeEventListener: () => undefined }) as unknown as typeof window.matchMedia;
};

const mount = (cardHtml: string) => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const layer = { rows: manyOpen(2), selectedKey: "", canFund: true, fundProminent: false };
  host.innerHTML = sectorMapHtml({ ...layer, cardHtml, view: FIT_VIEW });
  const slot = host.querySelector<HTMLElement>(".sector-map-card-slot")!;
  Object.defineProperty(slot, "offsetHeight", { configurable: true, get: () => (slot.classList.contains("is-folded") ? 120 : 380) });
  bindSectorMap(host, { layer, onSelect: vi.fn(), storage: window.sessionStorage });
  return { host, slot, screen: host.querySelector<HTMLElement>("[data-sector-map]")! };
};

const CARD = '<div class="respawn-modal"><div class="respawn-modal-scroll"><div class="respawn-kicker">K</div><h2 class="respawn-title">T</h2><p>Long</p><section class="respawn-actions"><button>Go</button></section></div></div>';

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the map above the phone's sheet", () => {
  it("lifts the map by half the sheet's height, only where the card is a sheet", () => {
    expect(sectorMapLiftPx(380, true)).toBe(190);
    expect(sectorMapLiftPx(380, false)).toBe(0);
    setMedia(true);
    const { screen } = mount(CARD);
    expect(screen.style.getPropertyValue("--sector-map-lift")).toBe("190px");
  });

  it("does not lift the map on a desktop, where the card sits beside it", () => {
    setMedia(false);
    const { screen } = mount(CARD);
    expect(screen.style.getPropertyValue("--sector-map-lift")).toBe("0px");
  });

  it("folds the sheet, lowers the lift, and keeps the fold across a redraw", () => {
    setMedia(true);
    const first = mount(CARD);
    const toggle = first.slot.querySelector<HTMLButtonElement>("[data-sector-map-sheet-toggle]")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    toggle.click();
    expect(first.slot.classList.contains("is-folded")).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toBe("Show more");
    expect(first.screen.style.getPropertyValue("--sector-map-lift")).toBe("60px");
    // A redraw on the same host (a new marker picked) keeps the sheet folded.
    const layer = { rows: manyOpen(2), selectedKey: "", canFund: true, fundProminent: false };
    first.host.innerHTML = sectorMapHtml({ ...layer, cardHtml: CARD, view: FIT_VIEW });
    bindSectorMap(first.host, { layer, onSelect: vi.fn(), storage: window.sessionStorage });
    expect(first.host.querySelector(".sector-map-card-slot")!.classList.contains("is-folded")).toBe(true);
    resetSectorMapView(first.host);
  });

  it("has no fold button when there is no card", () => {
    setMedia(true);
    const { slot } = mount("");
    expect(slot.querySelector("[data-sector-map-sheet-toggle]")).toBeNull();
  });
});

describe("the map key", () => {
  it("names each shape, and says a star funds only where funding is offered", () => {
    expect(sectorMapKeyHtml(true)).toContain("Unclaimed star · tap to fund");
    expect(sectorMapKeyHtml(false)).not.toContain("tap to fund");
    expect(sectorMapKeyHtml(false)).toContain("Open sector");
    const host = document.createElement("div");
    host.innerHTML = sectorMapHtml({ rows: manyOpen(1), selectedKey: "", canFund: false, fundProminent: false, cardHtml: "" });
    expect(host.querySelector(".sector-map-key")).not.toBeNull();
  });
});

describe("the selected sector's name", () => {
  it("stays on its marker when too many open sectors are in view for labels", () => {
    const rows = manyOpen(OPEN_LABELS_MAX + 4);
    const selected = rows.find((row) => row.key.includes("open-2"))!;
    const host = document.createElement("div");
    host.innerHTML = sectorMapLayerHtml({ rows, selectedKey: selected.key, canFund: false, fundProminent: false, view: { zoom: 64, x: 0, y: 0 }, boxPx: 4000, marginPercent: 10_000 });
    const labelled = Array.from(host.querySelectorAll(".sector-map-marker.is-open .sector-map-label")).map((label) => label.textContent);
    expect(labelled.some((text) => text?.includes("Open 2"))).toBe(true);
    expect(labelled.some((text) => text?.includes("Open 3"))).toBe(false);
  });
});

describe("unclaimed stars the arrow keys reach", () => {
  const free = galaxyStarStates(galaxyStarsNow(), []).free;

  it("offers the nearest few unclaimed stars as buttons once zoomed in, and none zoomed out", () => {
    const view = { zoom: STAR_PICK_MIN_ZOOM * 2, x: 0, y: 0 };
    const picks = starPicks(free, view, 800, [], undefined);
    expect(picks).toHaveLength(STAR_PICK_COUNT);
    expect(starPicks(free, FIT_VIEW, 800, [], undefined)).toEqual([]);
    const host = document.createElement("div");
    host.innerHTML = sectorMapLayerHtml({ rows: [], selectedKey: "", canFund: true, fundProminent: false, view, boxPx: 800 });
    const buttons = Array.from(host.querySelectorAll<HTMLElement>(".sector-map-marker.is-pick"));
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons[0]!.dataset.sectorMapSelect).toMatch(/^star:\d+$/);
    expect(buttons[0]!.hasAttribute("data-sector-map-mark")).toBe(true);
    expect(buttons[0]!.getAttribute("aria-label")).toMatch(/^Unclaimed star \d+$/);
  });

  it("leaves out stars under another marker, the selected star, and maps that cannot fund", () => {
    const view = { zoom: 8, x: 0, y: 0 };
    const nearest = starPicks(free, view, 800, [], undefined)[0]!;
    const blocked = starPicks(free, view, 800, [nearest.place], undefined);
    expect(blocked.map((pick) => pick.star)).not.toContain(nearest.star);
    expect(starPicks(free, view, 800, [], nearest.star).map((pick) => pick.star)).not.toContain(nearest.star);
    const host = document.createElement("div");
    host.innerHTML = sectorMapLayerHtml({ rows: [], selectedKey: "", canFund: false, fundProminent: false, view, boxPx: 800 });
    expect(host.querySelector(".is-pick")).toBeNull();
  });

  it("selects the star when its button is pressed", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const layer = { rows: [], selectedKey: "", canFund: true, fundProminent: false };
    host.innerHTML = sectorMapHtml({ ...layer, cardHtml: "", view: { zoom: 8, x: 0, y: 0 }, boxPx: 800 });
    const onSelect = vi.fn();
    bindSectorMap(host, { layer, onSelect, storage: window.sessionStorage });
    const button = host.querySelector<HTMLElement>(".sector-map-marker.is-pick")!;
    button.click();
    expect(onSelect).toHaveBeenCalledWith(button.dataset.sectorMapSelect);
    expect(starKey(Number(button.dataset.sectorMapSelect!.slice(5)))).toBe(button.dataset.sectorMapSelect);
  });
});
