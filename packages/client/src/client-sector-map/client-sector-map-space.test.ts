// @vitest-environment happy-dom
// The Sector Map as space (owner direction 2026-12-04): the galaxy's unclaimed
// stars can be picked to fund a new sector on them, sectors sit on their stars,
// and the map opens zoomed in on the player's own sectors.
import { afterEach, describe, expect, it, vi } from "vitest";
import { GALAXY_BASE_STAR_COUNT, galaxyStarPoint } from "@border-empires/shared";
import { buildSectorListRows, type SectorBoard, type SectorListRow } from "../client-sector-list/client-sector-list.js";
import { FIT_VIEW, projectToBox, SECTOR_MAP_MAX_ZOOM } from "./client-sector-map-clusters.js";
import { unclaimedStarCardHtml } from "./client-sector-map-card.js";
import { bindSectorMap, resetSectorMapView, sectorMapHtml, sectorMapViewFor } from "./client-sector-map-html.js";
import { SECTOR_MAP_START_ZOOM, sectorMapLayerHtml, sectorMapStartView } from "./client-sector-map-layer.js";
import { createSectorMapOverlay } from "./client-sector-map-overlay.js";
import {
  galaxyStarsNow, galaxyStarStates, nearestFreeStar, parseGalaxyStars, refreshGalaxyStars, registerGalaxyStarsSource, starKey, starOfKey, starPlace
} from "./client-sector-map-stars.js";

const board = (overrides: Partial<SectorBoard> = {}): SectorBoard => ({ status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false, ...overrides });
const rowsWithStars = (): SectorListRow[] =>
  buildSectorListRows({
    publicBoard: board({ seasonId: "season-9" }),
    openSectors: [
      { sectorId: "open-a", title: "A", wsUrl: "ws://127.0.0.1:4001/ws", starIndex: 7, board: board({ seasonId: "a" }) },
      { sectorId: "open-b", title: "B", wsUrl: "ws://127.0.0.1:4002/ws", board: board({ seasonId: "b" }) }
    ]
  });

const box = () => ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400, x: 0, y: 0, toJSON: () => ({}) });

const mountMap = (rows: readonly SectorListRow[], canFund: boolean) => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const onSelect = vi.fn();
  const layer = { rows, selectedKey: "", canFund, fundProminent: false };
  host.innerHTML = sectorMapHtml({ ...layer, cardHtml: "", view: FIT_VIEW });
  const layerEl = host.querySelector<HTMLElement>("[data-sector-map-layer]")!;
  layerEl.getBoundingClientRect = box;
  host.querySelector<HTMLElement>(".sector-map")!.getBoundingClientRect = box;
  bindSectorMap(host, { layer, onSelect, storage: window.sessionStorage });
  return { host, onSelect, layerEl };
};

/** A click on empty space at a galaxy star's spot in the 400px box. */
const clickAtStar = (layerEl: HTMLElement, star: number): void => {
  const place = starPlace(FIT_VIEW, star);
  layerEl.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: place.left * 4, clientY: place.top * 4 }));
};

afterEach(() => {
  registerGalaxyStarsSource(undefined);
  document.body.innerHTML = "";
});

describe("the galaxy's stars", () => {
  it("reads the hosting service's galaxy, and refuses one that is not", () => {
    expect(parseGalaxyStars({ ok: true, starCount: 1600, held: [2, 40, -1, "x"] })).toEqual({ starCount: 1600, held: new Set([2, 40]) });
    expect(parseGalaxyStars({ starCount: 10, held: [] })).toBeUndefined();
    expect(parseGalaxyStars({ starCount: 1600, held: "2" })).toBeUndefined();
    expect(parseGalaxyStars(null)).toBeUndefined();
  });

  it("counts a listed sector's star as taken before the galaxy read says so", () => {
    const { free, held } = galaxyStarStates(galaxyStarsNow(), rowsWithStars());
    expect(held).toEqual([7]);
    expect(free).toHaveLength(GALAXY_BASE_STAR_COUNT - 1);
    expect(free).not.toContain(7);
  });

  it("reads the galaxy once, tells listeners, and not again while it is fresh", async () => {
    const source = vi.fn(async () => ({ starCount: 1600, held: new Set([3]) }));
    registerGalaxyStarsSource(source);
    refreshGalaxyStars(1_000);
    refreshGalaxyStars(1_000);
    await Promise.resolve();
    await Promise.resolve();
    expect(galaxyStarsNow().starCount).toBe(1600);
    refreshGalaxyStars(5_000);
    expect(source).toHaveBeenCalledTimes(1);
    refreshGalaxyStars(60_000);
    expect(source).toHaveBeenCalledTimes(2);
  });

  it("keys a star for the map's selection, and reads back only real stars", () => {
    expect(starOfKey(starKey(12))).toBe(12);
    for (const key of ["star:-1", "star:1.5", "star:", "public", "star:99999999"]) expect(starOfKey(key), key).toBeUndefined();
  });

  it("picks the free star nearest a tap, within a fingertip", () => {
    const place = starPlace(FIT_VIEW, 5);
    expect(nearestFreeStar([4, 5, 6], FIT_VIEW, 400, place.left, place.top)).toBe(5);
    // Far from every star: nothing is picked.
    const far = starPlace(FIT_VIEW, 4);
    expect(nearestFreeStar([5], FIT_VIEW, 400, far.left + 50, far.top + 50)).toBeUndefined();
  });
});

describe("picking an unclaimed star on the map", () => {
  it("selects the star under a tap on empty space when funding is offered", () => {
    const { onSelect, layerEl } = mountMap(rowsWithStars(), true);
    clickAtStar(layerEl, 20);
    expect(onSelect).toHaveBeenCalledWith("star:20");
  });

  it("never picks a star a sector holds, and picks none where funding is not offered", () => {
    const taken = mountMap(rowsWithStars(), true);
    clickAtStar(taken.layerEl, 7);
    expect(taken.onSelect).not.toHaveBeenCalledWith("star:7");
    const guest = mountMap(rowsWithStars(), false);
    clickAtStar(guest.layerEl, 20);
    expect(guest.onSelect).not.toHaveBeenCalled();
  });

  it("offers to fund a new sector on the star, through the hosted panel's own opener", () => {
    const el = document.createElement("div");
    el.innerHTML = unclaimedStarCardHtml(20, "public");
    const fund = el.querySelector<HTMLButtonElement>('[data-hosted-sectors-open="host"]')!;
    expect(fund.dataset.sectorStar).toBe("20");
    expect(fund.textContent).toBe("Fund a new sector here");
    expect(el.querySelector('[data-sector-map-select="public"]')?.textContent).toBe("Back");
  });

  it("shows the star's card in game, marks the star, and steps aside when funding opens", async () => {
    const overlay = createSectorMapOverlay({ loadRows: async () => rowsWithStars(), openHostedList: vi.fn(), canFund: () => true, storage: window.sessionStorage });
    await overlay.open();
    const el = document.getElementById("sector-map-overlay")!;
    el.querySelector<HTMLElement>("[data-sector-map-layer]")!.getBoundingClientRect = box;
    resetSectorMapView(el);
    el.querySelector<HTMLButtonElement>('[data-sector-map-zoom="fit"]')!.click();
    clickAtStar(el.querySelector<HTMLElement>("[data-sector-map-layer]")!, 20);
    expect(el.querySelector("[data-sector-card]")?.getAttribute("data-sector-card")).toBe("star:20");
    expect(el.querySelector(".sector-map-marker.is-star")).not.toBeNull();
    el.querySelector<HTMLButtonElement>("[data-sector-star]")!.click();
    expect(overlay.isOpen()).toBe(false);
  });
});

describe("sectors on their stars", () => {
  it("draws a sector placed on a star where the sky draws that star", () => {
    // At the deepest zoom nothing is grouped, so no marker is nudged inside its cell.
    const star = galaxyStarPoint(7);
    const view = { zoom: SECTOR_MAP_MAX_ZOOM, x: star.x, y: star.y };
    const el = document.createElement("div");
    el.innerHTML = sectorMapLayerHtml({ rows: rowsWithStars(), selectedKey: "", canFund: false, fundProminent: false, view });
    const marker = el.querySelector<HTMLElement>('[data-sector-map-select="hosted:open-a"]')!;
    const place = projectToBox(view, star.x, star.y);
    expect(marker.style.left).toBe(`${place.left}%`);
    expect(marker.style.top).toBe(`${place.top}%`);
  });

  it("opens zoomed in on the player's own sector and its nearest open neighbour, all in view", () => {
    const rows = rowsWithStars();
    const start = sectorMapStartView(rows);
    expect(start.zoom).toBeGreaterThan(1);
    expect(start.zoom).toBeLessThanOrEqual(SECTOR_MAP_START_ZOOM);
    const host = document.createElement("div");
    expect(sectorMapViewFor(host, rows)).toEqual(start);
    host.innerHTML = sectorMapLayerHtml({ rows, selectedKey: "", canFund: false, fundProminent: false, view: start });
    expect(host.querySelector('[data-sector-map-select="public"]')).not.toBeNull();
    expect(host.querySelectorAll("[data-sector-map-select]").length).toBeGreaterThanOrEqual(2);
    expect(sectorMapStartView([])).toEqual(FIT_VIEW);
  });
});
