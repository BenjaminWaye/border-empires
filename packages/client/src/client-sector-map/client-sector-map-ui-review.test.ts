// @vitest-environment happy-dom
// The Sector Map's UI review fixes (2026-12-04): clusters grouped in real pixels so
// they never overlap on a phone, the zoom buttons off the map, labels that stay
// inside the map, one tab stop with arrow keys between markers, and clusters that
// say in words whether any sector in them has room.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSectorListRows, type OpenSectorListItem, type SectorBoard, type SectorListRow } from "../client-sector-list/client-sector-list.js";
import { CLUSTER_CELL_MIN_PX, clusterCellPercent, FIT_VIEW, SECTOR_MAP_MARKER_PX, sectorMapMarks, sectorMapPoint } from "./client-sector-map-clusters.js";
import { bindSectorMap, sectorMapHtml, sectorMapViewFor } from "./client-sector-map-html.js";
import { clusterLabel, sectorMapLayerHtml } from "./client-sector-map-layer.js";
import { nextMarkInDirection } from "./client-sector-map-view.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const board = (overrides: Partial<SectorBoard> = {}): SectorBoard => ({ status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false, ...overrides });

const openSectors = (count: number, full: (index: number) => boolean = () => false): OpenSectorListItem[] =>
  Array.from({ length: count }, (_, index) => ({
    sectorId: `open-${index}`,
    title: "Islands, standard map",
    wsUrl: `ws://127.0.0.1:${4000 + index}/ws`,
    board: board({ seasonId: `hosted-open-${index}`, startedAt: Date.now() - DAY_MS, full: full(index) })
  }));

const galaxyRows = (count: number, full?: (index: number) => boolean): SectorListRow[] =>
  buildSectorListRows({ publicBoard: board({ seasonId: "season-9" }), openSectors: openSectors(count, full) });

const layer = (rows: readonly SectorListRow[]) => ({ rows, selectedKey: "public", canFund: true, fundProminent: false });

const parse = (html: string): HTMLElement => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el;
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("clusters on a phone-sized map", () => {
  it("makes a cell at least 64px however small the map is", () => {
    for (const boxPx of [280, 343, 375, 600, 1000]) {
      expect((clusterCellPercent(boxPx) / 100) * boxPx).toBeGreaterThanOrEqual(CLUSTER_CELL_MIN_PX - 0.001);
    }
  });

  it("keeps every grouped marker a whole marker away from its neighbours on a 343px map", () => {
    const boxPx = 343;
    const points = Array.from({ length: 1000 }, (_, index) => sectorMapPoint(`hosted:open-${index}`));
    for (const view of [FIT_VIEW, { zoom: 4, x: 0.2, y: -0.1 }]) {
      const marks = sectorMapMarks(points, new Set(), view, clusterCellPercent(boxPx), boxPx);
      expect(marks.length).toBeGreaterThan(10);
      for (const [i, a] of marks.entries()) {
        for (const b of marks.slice(i + 1)) {
          // Neighbouring cells' markers sit apart in at least one direction by a marker's width (projection rounds).
          const apartPx = (Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top)) / 100) * boxPx;
          expect(apartPx).toBeGreaterThanOrEqual(SECTOR_MAP_MARKER_PX - 1);
        }
      }
    }
  });
});

describe("the map's controls and labels", () => {
  it("puts the zoom buttons in a bar above the map, not on it", () => {
    const el = parse(sectorMapHtml({ ...layer(galaxyRows(30)), cardHtml: "" }));
    expect(el.querySelectorAll(".sector-map-bar [data-sector-map-zoom]")).toHaveLength(3);
    expect(el.querySelector(".sector-map [data-sector-map-zoom]")).toBeNull();
  });

  it("grows a label inward when its marker is near the left or right edge", () => {
    const el = parse(sectorMapLayerHtml({ ...layer(galaxyRows(3)), view: FIT_VIEW, boxPx: 375 }));
    const markers = Array.from(el.querySelectorAll<HTMLElement>(".sector-map-marker"));
    expect(markers.length).toBeGreaterThan(0);
    for (const marker of markers) {
      const left = parseFloat(marker.style.left);
      expect(marker.classList.contains("label-start")).toBe(left < 25);
      expect(marker.classList.contains("label-end")).toBe(left > 75);
    }
  });
});

describe("keyboard and screen readers", () => {
  it("says how many sectors a cluster holds and whether any has room", () => {
    const rows = galaxyRows(5, (index) => index < 3);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    expect(clusterLabel(["hosted:open-0", "hosted:open-1", "hosted:open-3", "hosted:open-4"], byKey)).toBe("4 sectors, 2 with room. Zoom in");
    expect(clusterLabel(["hosted:open-0", "hosted:open-1"], byKey)).toBe("2 sectors, all full. Zoom in");
    const el = parse(sectorMapLayerHtml({ ...layer(galaxyRows(200)), view: FIT_VIEW, boxPx: 375 }));
    const cluster = el.querySelector<HTMLElement>(".sector-map-cluster");
    expect(cluster?.getAttribute("aria-label")).toMatch(/^\d+ sectors, (all full|\d+ with room)\. Zoom in$/);
  });

  it("makes the map one stop in the tab order, on the selected sector", () => {
    const el = parse(sectorMapLayerHtml({ ...layer(galaxyRows(200)), view: FIT_VIEW, boxPx: 600 }));
    const stops = el.querySelectorAll('[data-sector-map-mark][tabindex="0"]');
    expect(stops).toHaveLength(1);
    expect((stops[0] as HTMLElement).dataset.sectorMapSelect).toBe("public");
    expect(el.querySelectorAll('[data-sector-map-mark][tabindex="-1"]').length).toBeGreaterThan(10);
  });

  it("moves between markers with the arrow keys, by where they sit on screen", () => {
    const at = (left: number, top: number): HTMLElement => Object.assign(document.createElement("button"), { style: `left:${left}%;top:${top}%` });
    const centre = at(50, 50);
    const right = at(70, 52);
    const farRight = at(90, 50);
    const below = at(48, 80);
    const marks = [centre, right, farRight, below];
    expect(nextMarkInDirection(marks, centre, "ArrowRight")).toBe(right);
    expect(nextMarkInDirection(marks, centre, "ArrowDown")).toBe(below);
    expect(nextMarkInDirection(marks, centre, "ArrowUp")).toBeUndefined();
    expect(nextMarkInDirection(marks, farRight, "ArrowLeft")).toBe(right);
  });

  it("hands the tab stop to the marker an arrow key moves to", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const input = layer(galaxyRows(200));
    host.innerHTML = sectorMapHtml({ ...input, cardHtml: "", view: sectorMapViewFor(host) });
    bindSectorMap(host, { layer: input, onSelect: vi.fn(), storage: window.sessionStorage });
    const stop = host.querySelector<HTMLElement>('[data-sector-map-mark][tabindex="0"]');
    stop?.focus();
    const keys = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"];
    const moved = keys.some((key) => {
      stop?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      return document.activeElement !== stop;
    });
    expect(moved).toBe(true);
    expect(host.querySelectorAll('[data-sector-map-mark][tabindex="0"]')).toHaveLength(1);
    expect(document.activeElement?.getAttribute("tabindex")).toBe("0");
  });
});
