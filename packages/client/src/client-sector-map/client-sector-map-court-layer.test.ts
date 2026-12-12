// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { buildStarlanes, buildStrategicNodes } from "../client-space-view/client-strategic-map/client-strategic-map-layout.js";
import { NO_MARKERS } from "../client-space-view/client-space-view-markers.js";
import { FIT_VIEW } from "./client-sector-map-clusters.js";
import type { SectorMapPlanet } from "./client-sector-map-court.js";
import { courtGraphOf, NO_COURT_STATUS, sectorMapCourtMarksHtml, sectorMapCourtSvg, type SectorMapCourtStatus } from "./client-sector-map-court-layer.js";
import { sectorMapLayerHtml } from "./client-sector-map-layer.js";

const planets: SectorMapPlanet[] = [
  { seasonId: "a", label: "A", state: "owned", ownerKey: "me" },
  { seasonId: "b", label: "B", state: "owned", ownerKey: "me" },
  { seasonId: "c", label: "C", state: "other", ownerKey: "house:x" },
  { seasonId: "d", label: "D", state: "frontier" }
];

const status = (over: Partial<SectorMapCourtStatus> = {}): SectorMapCourtStatus => ({ ...NO_COURT_STATUS, ...over });

const doc = (html: string): Document => new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");

describe("The Court map's layers on the galaxy map (owner, 2026-12-11)", () => {
  it("draws the same starlanes the Court map drew", () => {
    const svg = doc(sectorMapCourtSvg(planets, NO_COURT_STATUS, FIT_VIEW));
    const path = svg.querySelector(".sector-map-starlanes")?.getAttribute("d") ?? "";
    expect(path.match(/M/g)?.length).toBe(buildStarlanes(buildStrategicNodes(planets)).length);
  });

  it("paints territory: one patch per owner group, and none for unowned systems", () => {
    const graph = courtGraphOf(planets);
    expect(graph.patches.map((patch) => patch.ownerKey).sort()).toEqual(["house:x", "me"]);
    const svg = doc(sectorMapCourtSvg(planets, NO_COURT_STATUS, FIT_VIEW));
    // Two passes (halo and core) per patch.
    expect(svg.querySelectorAll(".sector-map-court-svg g")).toHaveLength(4);
  });

  it("territory keeps the Court map's pixel size at every zoom, so zooming in does not swamp the map", () => {
    const width = (zoom: number): number => Number(doc(sectorMapCourtSvg(planets, NO_COURT_STATUS, { zoom, x: 0, y: 0 }, 800)).querySelector("g:nth-of-type(2)")?.getAttribute("stroke-width"));
    expect(width(4)).toBe(width(1));
    // 26px on an 800px box.
    expect(width(1)).toBeCloseTo(3.25, 2);
  });

  it("draws a raid's course and its raider part way along, gliding on for the time left", () => {
    const raid = { fromSeasonId: "a", seasonId: "c", launchedAt: 0, arrivesAt: 1000 };
    const svg = doc(sectorMapCourtSvg(planets, status({ raids: [raid] }), FIT_VIEW));
    expect(svg.querySelector('[data-sector-map-raid="a>c"]')).not.toBeNull();
    const raider = doc(sectorMapCourtMarksHtml(planets, status({ raids: [raid] }), FIT_VIEW, 250)).querySelector<HTMLElement>('[data-sector-map-raider="a>c"]');
    expect(raider?.style.animationDuration).toBe("750ms");
  });

  it("marks Probe orbits, smoke and builds", () => {
    const marks = doc(
      sectorMapCourtMarksHtml(
        planets,
        status({
          orbiting: new Set(["c"]),
          markers: new Map([
            ["a", { ...NO_MARKERS, smoking: true }],
            ["b", { ...NO_MARKERS, building: true }]
          ])
        }),
        FIT_VIEW,
        0
      )
    );
    expect(marks.querySelector('[data-sector-map-probe="c"]')).not.toBeNull();
    expect(marks.querySelector('[data-sector-map-smoke="a"]')).not.toBeNull();
    expect(marks.querySelector('[data-sector-map-building="b"]')).not.toBeNull();
  });

  it("skips a raid whose system is not on the map", () => {
    const raid = { fromSeasonId: "a", seasonId: "gone", launchedAt: 0, arrivesAt: 1000 };
    expect(sectorMapCourtMarksHtml(planets, status({ raids: [raid] }), FIT_VIEW, 0)).toBe("");
  });

  it("builds the lanes once per list of Planets, not on every pan", () => {
    expect(courtGraphOf(planets)).toBe(courtGraphOf(planets));
  });

  it("the layer draws them only when the map came from Space View", () => {
    const input = { rows: [], selectedKey: "", canFund: false, fundProminent: false, planets, view: FIT_VIEW };
    expect(sectorMapLayerHtml({ ...input, court: true })).toContain("sector-map-starlanes");
    expect(sectorMapLayerHtml({ ...input, court: false })).not.toContain("sector-map-starlanes");
  });
});
