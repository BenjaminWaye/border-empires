// @vitest-environment happy-dom
// The clustered galaxy map (docs/sector-map-plan.md §8), including the client
// load test at the owner's target of 1,000 open sectors.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSectorListRows, type OpenSectorListItem, type SectorBoard, type SectorListRow } from "../client-sector-list/client-sector-list.js";
import { sectorCardHtml } from "./client-sector-map-card.js";
import { CLUSTER_CELL_PERCENT, FIT_VIEW, SECTOR_MAP_MAX_ZOOM, sectorMapMarks, sectorMapPoint, type SectorMapView } from "./client-sector-map-clusters.js";
import { bindSectorMap, sectorMapHtml, sectorMapViewFor } from "./client-sector-map-html.js";
import { OPEN_LABELS_MAX, sectorMapLayerHtml } from "./client-sector-map-layer.js";
import { isPinnedSectorRow } from "./client-sector-map-model.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const board = (overrides: Partial<SectorBoard> = {}): SectorBoard => ({ status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false, ...overrides });

const openSectors = (count: number): OpenSectorListItem[] =>
  Array.from({ length: count }, (_, index) => ({
    sectorId: `open-${index}`,
    title: "Islands, standard map",
    wsUrl: `ws://127.0.0.1:${4000 + index}/ws`,
    board: board({ seasonId: `hosted-open-${index}`, startedAt: Date.now() - DAY_MS, full: index % 10 === 0 })
  }));

// This page on the public sector, one hosted sector of the player's own, and `count` open sectors.
const galaxyRows = (count: number): SectorListRow[] => buildSectorListRows({
  publicBoard: board({ seasonId: "season-9" }),
  hostedSectors: [{ sectorId: "s1", state: "open", title: "Continents, standard map" }],
  hostedBoards: new Map([["s1", board({ seasonId: "hosted-1" })]]),
  openSectors: openSectors(count)
});

const layerInput = (rows: readonly SectorListRow[], view: SectorMapView = FIT_VIEW) => ({ rows, selectedKey: "public", canFund: true, fundProminent: false, view });

const mountMap = (rows: readonly SectorListRow[]) => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const onSelect = vi.fn();
  const layer = { rows, selectedKey: "public", canFund: true, fundProminent: false };
  host.innerHTML = sectorMapHtml({ ...layer, cardHtml: "<p>card</p>", view: sectorMapViewFor(host) });
  bindSectorMap(host, { layer, onSelect, storage: window.sessionStorage });
  return { host, onSelect };
};

afterEach(() => {
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

describe("open sectors in the sector list", () => {
  it("adds open sectors after the player's own, once each, entered by address", () => {
    const rows = buildSectorListRows({
      publicBoard: board(),
      hostedSectors: [{ sectorId: "open-1", state: "open", title: "Mine" }],
      openSectors: openSectors(3)
    });
    expect(rows.map((row) => row.key)).toEqual(["public", "hosted:open-1", "hosted:open-0", "hosted:open-2"]);
    // A sector the player belongs to keeps its member row (ticket entry); the rest are entered by address.
    expect(rows[1]?.action).toBe("enter-hosted");
    expect(rows[3]).toMatchObject({ action: "enter-open", sectorId: "open-2", wsUrl: "ws://127.0.0.1:4002/ws" });
    // A full one cannot be entered.
    expect(rows[2]).toMatchObject({ full: true, action: "none" });
  });

  it("offers Land here on an open sector's card, carrying its address for the entry listener", () => {
    const row = galaxyRows(3).find((candidate) => candidate.key === "hosted:open-1") as SectorListRow;
    const html = sectorCardHtml(row, Date.now());
    expect(html).toContain('data-sector-land="hosted:open-1"');
    expect(html).toContain('data-sector-season="hosted-open-1"');
    expect(html).toContain('data-sector-enter-open="open-1"');
    expect(html).toContain('data-sector-ws="ws://127.0.0.1:4001/ws"');
    expect(html).toContain("Land here");
  });
});

describe("the galaxy's clusters", () => {
  it("groups open sectors but never the player's own sectors or Fund", () => {
    const rows = galaxyRows(200);
    const html = sectorMapLayerHtml(layerInput(rows));
    expect(html).toContain('data-sector-map-select="public"');
    expect(html).toContain('data-sector-map-select="hosted:s1"');
    expect(html).toContain('data-hosted-sectors-open="host"');
    expect(html).toContain("sector-map-cluster");
  });

  it("groups a full open sector with the rest instead of pinning it beside the player's own", () => {
    const rows = galaxyRows(1);
    expect(rows.find((row) => row.key === "hosted:open-0")).toMatchObject({ full: true, action: "none" });
    expect(isPinnedSectorRow(rows.find((row) => row.key === "hosted:open-0") as SectorListRow)).toBe(false);
    expect(isPinnedSectorRow(rows.find((row) => row.key === "hosted:s1") as SectorListRow)).toBe(true);
  });

  it("splits a cluster each time it is tapped, until every sector stands alone", () => {
    const points = galaxyRows(1_000).filter((row) => row.action === "enter-open" || row.full).map((row) => sectorMapPoint(row.key));
    const cluster = sectorMapMarks(points, new Set(), FIT_VIEW).find((mark) => mark.kind === "cluster");
    if (!cluster || cluster.kind !== "cluster") throw new Error("expected a cluster at the fitted view");
    const inside = sectorMapMarks(points.filter((point) => cluster.keys.includes(point.key)), new Set(), cluster.target);
    expect(cluster.target.zoom).toBeGreaterThan(FIT_VIEW.zoom);
    expect(inside.length).toBeGreaterThan(1);
  });

  it("draws nothing grouped at the deepest zoom", () => {
    const points = [sectorMapPoint("hosted:a"), sectorMapPoint("hosted:b")];
    const view = { zoom: SECTOR_MAP_MAX_ZOOM, x: points[0]?.x ?? 0, y: points[0]?.y ?? 0 };
    expect(sectorMapMarks(points, new Set(), view).every((mark) => mark.kind === "single")).toBe(true);
  });

  it("names open sectors only while few stand alone in view", () => {
    const few = sectorMapLayerHtml(layerInput(galaxyRows(3)));
    expect(few).toContain("Islands, standard map");
    const many = sectorMapLayerHtml(layerInput(galaxyRows(1_000)));
    const alone = (many.match(/sector-map-marker is-open/g) ?? []).length;
    if (alone > OPEN_LABELS_MAX) expect(many).not.toContain('<span class="sector-map-label">Islands, standard map');
  });
});

describe("zooming and panning", () => {
  it("zooms into a tapped cluster and keeps that zoom when the map is drawn again", () => {
    const rows = galaxyRows(300);
    const { host } = mountMap(rows);
    const cluster = host.querySelector<HTMLButtonElement>(".sector-map-cluster");
    expect(cluster).not.toBeNull();
    cluster?.click();
    expect(sectorMapViewFor(host).zoom).toBeGreaterThan(1);
    // The card's own page redraws everything on its next render: the zoom survives it.
    const layer = { rows, selectedKey: "public", canFund: true, fundProminent: false };
    host.innerHTML = sectorMapHtml({ ...layer, cardHtml: "", view: sectorMapViewFor(host) });
    expect(sectorMapViewFor(host).zoom).toBeGreaterThan(1);
  });

  it("zooms with + and −, and Fit shows the whole galaxy again", () => {
    const { host } = mountMap(galaxyRows(50));
    host.querySelector<HTMLButtonElement>('[data-sector-map-zoom="in"]')?.click();
    host.querySelector<HTMLButtonElement>('[data-sector-map-zoom="in"]')?.click();
    expect(sectorMapViewFor(host).zoom).toBe(4);
    host.querySelector<HTMLButtonElement>('[data-sector-map-zoom="out"]')?.click();
    expect(sectorMapViewFor(host).zoom).toBe(2);
    host.querySelector<HTMLButtonElement>('[data-sector-map-zoom="fit"]')?.click();
    expect(sectorMapViewFor(host)).toEqual(FIT_VIEW);
  });

  it("selects an open sector drawn alone", () => {
    const { host, onSelect } = mountMap(galaxyRows(2));
    host.querySelector<HTMLButtonElement>('[data-sector-map-select="hosted:open-1"]')?.click();
    expect(onSelect).toHaveBeenCalledWith("hosted:open-1");
  });

  it("shows the zoom buttons even with no open sectors: the galaxy itself is there to explore", () => {
    const { host } = mountMap(galaxyRows(0));
    expect(host.querySelector("[data-sector-map-zoom]")).not.toBeNull();
  });
});

// The owner's target is 1,000 open sectors on one map (2026-11-30). The map must stay quick to draw and
// bounded in what it puts in the page, however many sectors there are, and every sector must be reachable.
describe("load: 1,000 open sectors", () => {
  const rows = galaxyRows(1_000);

  // Bounds, not stopwatch times: a wall-clock limit under happy-dom flakes on a loaded CI runner. Drawing
  // cost follows the number of markers, so bounding the markers bounds the work.
  it("draws the whole galaxy with under 60 markers, bounded by the box rather than by the sector count", () => {
    const { host } = mountMap(rows);
    const markers = host.querySelectorAll(".sector-map-marker, .sector-map-cluster").length;
    // At most one marker per grid cell in the box, plus the pinned ones.
    const cells = Math.ceil(100 / CLUSTER_CELL_PERCENT + 2) ** 2;
    expect(markers).toBeLessThanOrEqual(cells + 3);
    expect(markers).toBeLessThan(60);
  });

  it("redraws only the markers on every zoom step, never more than the box holds", () => {
    const { host } = mountMap(rows);
    const card = host.querySelector(".sector-map-card-slot")?.firstElementChild;
    const counts: number[] = [];
    const press = (zoom: string): void => {
      host.querySelector<HTMLButtonElement>(`[data-sector-map-zoom="${zoom}"]`)?.click();
      counts.push(host.querySelectorAll(".sector-map-marker, .sector-map-cluster").length);
    };
    for (let step = 0; step < 7; step += 1) press("in");
    for (let step = 0; step < 7; step += 1) press("out");
    expect(counts).toHaveLength(14);
    expect(Math.max(...counts)).toBeLessThanOrEqual(Math.ceil(100 / CLUSTER_CELL_PERCENT + 2) ** 2 + 3);
    // The card beside the map is the same element: a zoom step leaves it (and its bound buttons) alone.
    expect(host.querySelector(".sector-map-card-slot")?.firstElementChild).toBe(card);
  });

  it("reaches every one of the 1,000 sectors by tapping clusters from the fitted view", () => {
    const points = rows.filter((row) => row.key.startsWith("hosted:open-")).map((row) => sectorMapPoint(row.key));
    expect(points).toHaveLength(1_000);
    const reached = new Set<string>();
    const visit = (view: SectorMapView, members: typeof points, depth: number): void => {
      expect(depth).toBeLessThan(12);
      for (const mark of sectorMapMarks(members, new Set(), view)) {
        if (mark.kind === "single") reached.add(mark.key);
        else visit(mark.target, members.filter((point) => mark.keys.includes(point.key)), depth + 1);
      }
    };
    visit(FIT_VIEW, points, 0);
    expect(reached.size).toBe(1_000);
  });
});
