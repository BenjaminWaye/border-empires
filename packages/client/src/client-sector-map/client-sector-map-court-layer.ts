// What the Court map drew besides the Planets, on the one galaxy map (owner, 2026-12-11; see
// client-sector-map-court.ts): starlanes, territory patches, raids in flight, Probe orbits, smoke after a hit
// and the gold arc of a build. Lanes, patches and raid courses are one SVG in the markers' own frame, so a zoom
// or a glide moves them with the markers; Probe orbits, smoke, build arcs and raiders are small DOM marks of a
// fixed pixel size, animated by CSS (client-sector-map-court.css), so the map is not redrawn every frame.
import type { MapRaid } from "../client-space-view/client-strategic-map/client-strategic-map-renderer.js";
import { raidProgress } from "../client-space-view/client-strategic-map/client-strategic-map-renderer.js";
import {
  buildStarlanes,
  buildStrategicNodes,
  computeTerritoryPatches,
  type MapPoint,
  type Starlane,
  type StrategicNode,
  type TerritoryPatch
} from "../client-space-view/client-strategic-map/client-strategic-map-layout.js";
import type { SpacePlanetState } from "../client-space-view/client-space-view-state.js";
import type { SystemMarkers } from "../client-space-view/client-space-view-markers.js";
import { projectToBox, SECTOR_MAP_RIM_PERCENT, type SectorMapView } from "./client-sector-map-clusters.js";
import { escapeHtml, type SectorMapPlanet } from "./client-sector-map-court.js";

/** What Space View knows about the galaxy right now: its Probes, the raids in the air and each system's marks. */
export type SectorMapCourtStatus = {
  orbiting: ReadonlySet<string>;
  raids: readonly MapRaid[];
  markers: ReadonlyMap<string, SystemMarkers>;
};

export const NO_COURT_STATUS: SectorMapCourtStatus = { orbiting: new Set(), raids: [], markers: new Map() };

type CourtGraph = { nodes: StrategicNode<SectorMapPlanet>[]; lanes: Starlane[]; patches: TerritoryPatch[] };

// The lanes are a spanning tree over every Planet (quadratic): built once per list of Planets, not on every pan.
const graphs = new WeakMap<readonly SectorMapPlanet[], CourtGraph>();
export const courtGraphOf = (planets: readonly SectorMapPlanet[]): CourtGraph => {
  const known = graphs.get(planets);
  if (known) return known;
  const nodes = buildStrategicNodes(planets);
  const lanes = buildStarlanes(nodes);
  const graph = { nodes, lanes, patches: computeTerritoryPatches(nodes, lanes) };
  graphs.set(planets, graph);
  return graph;
};

// The Court map's patch sizes, in pixels at every zoom, as the Court map drew them: zoomed in, territory stays a
// band along its lanes instead of swamping the map.
const PATCH_LANE_PX = 26;
const PATCH_NODE_PX = 15;
// Before the box is measured: the Court map's sizes on a ~320px disc radius, in galaxy units at the fit zoom.
const UNMEASURED_PX_PER_UNIT = 320;
// Tighter than the Court map's 1.9: over the bright sky a wide halo reads as fog.
const HALO = 1.5;

const PATCH_FILL: Partial<Record<SpacePlanetState, { fill: string; halo: string }>> = {
  owned: { fill: "rgba(214,150,68,0.32)", halo: "rgba(214,150,68,0.10)" },
  contested: { fill: "rgba(200,60,50,0.30)", halo: "rgba(200,60,50,0.10)" },
  other: { fill: "rgba(70,170,160,0.26)", halo: "rgba(70,170,160,0.09)" }
};

const r2 = (value: number): string => (Math.round(value * 100) / 100).toString();

const patchSvg = (graph: CourtGraph, patch: TerritoryPatch, place: (p: MapPoint) => { left: number; top: number }, pxToBox: number): string => {
  const paint = PATCH_FILL[patch.state];
  if (!paint) return "";
  const members = new Set(patch.nodeIndices);
  const lanes = graph.lanes.filter(([a, b]) => members.has(a) && members.has(b));
  const pass = (fill: string, grow: number): string => {
    const path = lanes
      .map(([a, b]) => {
        const pa = place(graph.nodes[a]!.point);
        const pb = place(graph.nodes[b]!.point);
        return `M${r2(pa.left)} ${r2(pa.top)}L${r2(pb.left)} ${r2(pb.top)}`;
      })
      .join("");
    const discs = patch.nodeIndices
      .map((index) => {
        const p = place(graph.nodes[index]!.point);
        return `<circle cx="${r2(p.left)}" cy="${r2(p.top)}" r="${r2(PATCH_NODE_PX * pxToBox * grow)}"/>`;
      })
      .join("");
    return `<g fill="${fill}" stroke="${fill}" stroke-width="${r2(PATCH_LANE_PX * pxToBox * grow)}">${path ? `<path d="${path}"/>` : ""}${discs}</g>`;
  };
  return `${pass(paint.halo, HALO)}${pass(paint.fill, 1)}`;
};

/** The SVG under the markers: quiet starlanes, territory patches and each raid's dashed course. */
export const sectorMapCourtSvg = (planets: readonly SectorMapPlanet[], status: SectorMapCourtStatus, view: SectorMapView, boxPx = 0): string => {
  if (planets.length === 0) return "";
  const graph = courtGraphOf(planets);
  const place = (p: MapPoint): { left: number; top: number } => projectToBox(view, p.x, p.y);
  // Percent of the box per pixel on screen.
  const pxToBox = boxPx > 0 ? 100 / boxPx : SECTOR_MAP_RIM_PERCENT / UNMEASURED_PX_PER_UNIT;
  const lanes = graph.lanes
    .map(([a, b]) => {
      const pa = place(graph.nodes[a]!.point);
      const pb = place(graph.nodes[b]!.point);
      return `M${r2(pa.left)} ${r2(pa.top)}L${r2(pb.left)} ${r2(pb.top)}`;
    })
    .join("");
  const pointOf = new Map(graph.nodes.map((node) => [node.model.seasonId, node.point]));
  const courses = status.raids
    .map((raid) => {
      const from = pointOf.get(raid.fromSeasonId);
      const to = pointOf.get(raid.seasonId);
      if (!from || !to) return "";
      const a = place(from);
      const b = place(to);
      return `<line class="sector-map-raid-course" x1="${r2(a.left)}" y1="${r2(a.top)}" x2="${r2(b.left)}" y2="${r2(b.top)}" data-sector-map-raid="${escapeHtml(`${raid.fromSeasonId}>${raid.seasonId}`)}"/>`;
    })
    .join("");
  return `<svg class="sector-map-court-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    ${lanes ? `<path class="sector-map-starlanes" d="${lanes}"/>` : ""}
    ${graph.patches.map((patch) => patchSvg(graph, patch, place, pxToBox)).join("")}
    ${courses}
  </svg>`;
};

const at = (place: { left: number; top: number }): string => `left:${r2(place.left)}%;top:${r2(place.top)}%`;

/**
 * The marks over the markers: a raider where it is now, gliding on to its target in the time left; a dashed
 * orbit where a Probe watches; smoke where a system was hit lately; a turning gold arc where one of yours builds.
 */
export const sectorMapCourtMarksHtml = (planets: readonly SectorMapPlanet[], status: SectorMapCourtStatus, view: SectorMapView, nowMs: number): string => {
  if (planets.length === 0) return "";
  const graph = courtGraphOf(planets);
  const marks: string[] = [];
  for (const node of graph.nodes) {
    const id = node.model.seasonId;
    const attr = escapeHtml(id);
    const m = status.markers.get(id);
    const orbited = status.orbiting.has(id);
    if (!m?.smoking && !m?.building && !orbited) continue;
    const place = projectToBox(view, node.point.x, node.point.y);
    if (orbited) marks.push(`<span class="sector-map-probe-orbit" style="${at(place)}" data-sector-map-probe="${attr}" aria-hidden="true"></span>`);
    if (m?.smoking) marks.push(`<span class="sector-map-smoke" style="${at(place)}" data-sector-map-smoke="${attr}" aria-hidden="true"><i></i><i></i><i></i></span>`);
    if (m?.building) marks.push(`<span class="sector-map-building" style="${at(place)}" data-sector-map-building="${attr}" aria-hidden="true"></span>`);
  }
  const pointOf = new Map(graph.nodes.map((node) => [node.model.seasonId, node.point]));
  for (const raid of status.raids) {
    const from = pointOf.get(raid.fromSeasonId);
    const to = pointOf.get(raid.seasonId);
    if (!from || !to) continue;
    const t = raidProgress(raid, nowMs);
    const now = projectToBox(view, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
    const end = projectToBox(view, to.x, to.y);
    const leftMs = Math.max(0, raid.arrivesAt - nowMs);
    marks.push(
      `<span class="sector-map-raider" style="${at(now)};--raid-to-left:${r2(end.left)}%;--raid-to-top:${r2(end.top)}%;animation-duration:${Math.round(leftMs)}ms" data-sector-map-raider="${escapeHtml(`${raid.fromSeasonId}>${raid.seasonId}`)}" aria-hidden="true"></span>`
    );
  }
  return marks.join("");
};
