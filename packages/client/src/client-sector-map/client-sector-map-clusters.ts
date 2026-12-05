// The galaxy map's view and clusters (docs/sector-map-plan.md §8, owner
// decision 2026-11-30: up to 1,000 open sectors on one zoomable map whose
// clusters split as the player zooms in).
//
// Every sector keeps the spot the strategic map hashes from its key
// (strategicPosition: the unit disc around the Core), so a sector never moves
// when others open or close. The view is a zoom and a centre in those units;
// at zoom 1 the whole disc fits the box.
//
// Open sectors from the listing are grouped on a grid fixed to the galaxy,
// not to the screen, so panning never regroups them: every sector in one
// cell draws as one cluster with its count, at the cell's centre of mass.
// Tapping a cluster zooms until its members are about four cells apart, so
// each tap splits it. At the deepest zoom nothing is grouped.
//
// The player's own sectors (this page's, the public contest, the ones they
// belong to) and "Fund a new sector" are pinned: never grouped, always drawn.
import { strategicPosition, type MapPoint } from "../client-space-view/client-strategic-map/client-strategic-map-layout.js";

export type SectorMapView = { zoom: number; x: number; y: number };
export const FIT_VIEW: SectorMapView = { zoom: 1, x: 0, y: 0 };
export const SECTOR_MAP_MAX_ZOOM = 128;

/** Percent of the box from its centre to the disc's rim at zoom 1, leaving room for labels at the edge. */
export const SECTOR_MAP_RIM_PERCENT = 42;
/** One grid cell, in percent of the box: about the size of a marker with room around it. */
export const CLUSTER_CELL_PERCENT = 11;
/** A marker's tap target (px). */
export const SECTOR_MAP_MARKER_PX = 44;
/** The smallest cell in pixels: a marker plus a gap, so clusters never sit on top of each other on a phone. */
export const CLUSTER_CELL_MIN_PX = 64;

/**
 * The cell for a box this many pixels wide (the map is square): never under CLUSTER_CELL_MIN_PX, so a 340px
 * phone map groups into fewer, larger cells than a desktop one. Unknown size (0): the desktop default.
 */
export const clusterCellPercent = (boxPx: number): number =>
  boxPx > 0 ? Math.max(CLUSTER_CELL_PERCENT, (CLUSTER_CELL_MIN_PX / boxPx) * 100) : CLUSTER_CELL_PERCENT;
/** Markers this far outside the box are not drawn (percent), so a label at the edge is not cut off mid-marker. */
export const DRAW_MARGIN_PERCENT = 6;

export type SectorMapPoint = { key: string; x: number; y: number };

export type SectorMapMark =
  | { kind: "single"; key: string; left: number; top: number }
  | { kind: "cluster"; key: string; keys: string[]; left: number; top: number; target: SectorMapView };

const round = (value: number): number => Math.round(value * 10) / 10;

export const sectorMapPoint = (key: string): SectorMapPoint => {
  const point: MapPoint = strategicPosition(key);
  return { key, x: point.x, y: point.y };
};

export const clampView = (view: SectorMapView): SectorMapView => {
  const zoom = Math.min(SECTOR_MAP_MAX_ZOOM, Math.max(1, Number.isFinite(view.zoom) ? view.zoom : 1));
  // The centre stays inside the disc, so the galaxy can never be panned out of sight.
  const clamp = (value: number): number => Math.min(1, Math.max(-1, Number.isFinite(value) ? value : 0));
  return zoom === 1 ? FIT_VIEW : { zoom, x: clamp(view.x), y: clamp(view.y) };
};

/** Where a galaxy point falls in the box, in percent (50, 50 is the box's centre). */
export const projectToBox = (view: SectorMapView, x: number, y: number): { left: number; top: number } => ({
  left: round(50 + (x - view.x) * view.zoom * SECTOR_MAP_RIM_PERCENT),
  top: round(50 + (y - view.y) * view.zoom * SECTOR_MAP_RIM_PERCENT)
});

const inBox = (place: { left: number; top: number }, margin: number): boolean =>
  place.left >= -margin && place.left <= 100 + margin && place.top >= -margin && place.top <= 100 + margin;

/** The view a cluster's tap opens: centred on it, zoomed until its members are about four cells apart. */
const zoomIntoCluster = (view: SectorMapView, members: readonly SectorMapPoint[], cx: number, cy: number, cellPercent: number): SectorMapView => {
  let spread = 0;
  for (const point of members) spread = Math.max(spread, Math.abs(point.x - cx), Math.abs(point.y - cy));
  const needed = spread > 0 ? (2 * cellPercent) / (spread * SECTOR_MAP_RIM_PERCENT) : SECTOR_MAP_MAX_ZOOM;
  return clampView({ zoom: Math.max(view.zoom * 2, needed), x: cx, y: cy });
};

/**
 * The markers to draw in this view: each pinned point alone, the rest grouped by grid cell. Only what falls
 * in the box is returned, so the number of markers is bounded by the box, not by the number of sectors.
 *
 * A grouped marker (a cluster, or a sector alone in its cell) is kept half a marker inside its cell, so two
 * neighbouring cells' markers are always at least a marker apart (seen 2026-12-04: on a phone the 44px
 * clusters overlapped when they sat at their members' centre near a cell edge).
 */
export const sectorMapMarks = (
  points: readonly SectorMapPoint[],
  pinned: ReadonlySet<string>,
  view: SectorMapView,
  cellPercent: number = CLUSTER_CELL_PERCENT,
  boxPx = 0,
  marginPercent: number = DRAW_MARGIN_PERCENT
): SectorMapMark[] => {
  const margin = Math.max(DRAW_MARGIN_PERCENT, marginPercent);
  const marks: SectorMapMark[] = [];
  const lone: LoneMark[] = [];
  const clusterMembers = new Map<SectorMapMark, SectorMapPoint[]>();
  const cells = new Map<string, { ix: number; iy: number; members: SectorMapPoint[] }>();
  const grouping = view.zoom < SECTOR_MAP_MAX_ZOOM;
  const cellUnits = cellPercent / (view.zoom * SECTOR_MAP_RIM_PERCENT);
  // Half a marker, as a share of a cell (at most just under half, so the band never inverts).
  const insetShare = Math.min(0.49, (boxPx > 0 ? (SECTOR_MAP_MARKER_PX / 2 / boxPx) * 100 : cellPercent * 0.35) / cellPercent);
  const keepInCell = (value: number, index: number): number =>
    Math.min((index + 1 - insetShare) * cellUnits, Math.max((index + insetShare) * cellUnits, value));
  for (const point of points) {
    if (pinned.has(point.key) || !grouping) {
      const place = projectToBox(view, point.x, point.y);
      if (inBox(place, margin)) marks.push({ kind: "single", key: point.key, ...place });
      continue;
    }
    const ix = Math.floor(point.x / cellUnits);
    const iy = Math.floor(point.y / cellUnits);
    const cell = cells.get(`${ix}:${iy}`);
    if (cell) cell.members.push(point);
    else cells.set(`${ix}:${iy}`, { ix, iy, members: [point] });
  }
  for (const { ix, iy, members } of cells.values()) {
    let sx = 0;
    let sy = 0;
    for (const point of members) {
      sx += point.x;
      sy += point.y;
    }
    const cx = keepInCell(sx / members.length, ix);
    const cy = keepInCell(sy / members.length, iy);
    const place = projectToBox(view, cx, cy);
    if (!inBox(place, margin)) continue;
    const first = members[0] as SectorMapPoint;
    if (members.length === 1) {
      const mark: SectorMapMark = { kind: "single", key: first.key, ...place };
      marks.push(mark);
      lone.push({ mark, point: first, own: projectToBox(view, first.x, first.y) });
      continue;
    }
    const keys = members.map((point) => point.key).sort();
    const mark: SectorMapMark = { kind: "cluster", key: `cluster:${keys[0]}:${keys.length}`, keys, ...place, target: zoomIntoCluster(view, members, cx, cy, cellPercent) };
    marks.push(mark);
    clusterMembers.set(mark, members);
  }
  const clearPercent = boxPx > 0 ? (SECTOR_MAP_MARKER_PX / boxPx) * 100 : cellPercent * 0.7;
  return placeLoneOnStars(marks, lone, clusterMembers, { view, clearPercent, cellPercent }).filter((mark) => inBox(mark, margin));
};

type LoneMark = { mark: SectorMapMark; point: SectorMapPoint; own: { left: number; top: number } };

/**
 * Every lone sector is drawn on its own star, which the sky draws under it (owner, 2026-12-05: a green
 * marker beside its gold star; it had been nudged to keep neighbouring cells' markers apart). One whose star
 * is within a marker's width of another open sector's marker joins it in a cluster instead (a cluster
 * stands for several stars, so it has no one star to sit on); zooming in parts them.
 */
const placeLoneOnStars = (
  marks: SectorMapMark[],
  lone: readonly LoneMark[],
  clusterMembers: Map<SectorMapMark, SectorMapPoint[]>,
  { view, clearPercent, cellPercent }: { view: SectorMapView; clearPercent: number; cellPercent: number }
): SectorMapMark[] => {
  const loneByMark = new Map(lone.map((entry) => [entry.mark, entry]));
  const distance = (a: { left: number; top: number }, b: { left: number; top: number }): number => Math.hypot(a.left - b.left, a.top - b.top);
  const asCluster = (members: SectorMapPoint[]): SectorMapMark => {
    const cx = members.reduce((sum, point) => sum + point.x, 0) / members.length;
    const cy = members.reduce((sum, point) => sum + point.y, 0) / members.length;
    const keys = members.map((point) => point.key).sort();
    const mark: SectorMapMark = { kind: "cluster", key: `cluster:${keys[0]}:${keys.length}`, keys, ...projectToBox(view, cx, cy), target: zoomIntoCluster(view, members, cx, cy, cellPercent) };
    clusterMembers.set(mark, members);
    return mark;
  };
  const replace = (gone: readonly SectorMapMark[], added: SectorMapMark): void => {
    for (const mark of gone) {
      const at = marks.indexOf(mark);
      if (at >= 0) marks.splice(at, 1);
    }
    marks.push(added);
  };
  for (const entry of lone) {
    if (!marks.includes(entry.mark)) continue;
    const others = marks.filter((other) => other !== entry.mark && distance(other, entry.own) < clearPercent);
    // Only open sectors and clusters are joined; the player's own markers are never folded away.
    const join = others
      .filter((other) => other.kind === "cluster" || loneByMark.has(other))
      .sort((a, b) => distance(a, entry.own) - distance(b, entry.own))[0];
    if (!join) {
      entry.mark.left = entry.own.left;
      entry.mark.top = entry.own.top;
      continue;
    }
    const joined = join.kind === "cluster" ? [...(clusterMembers.get(join) ?? []), entry.point] : [(loneByMark.get(join) as LoneMark).point, entry.point];
    replace([entry.mark, join], asCluster(joined));
  }
  return marks;
};

/** Zooms by a factor about the view's centre (the + and − buttons, the mouse wheel). */
export const zoomView = (view: SectorMapView, factor: number): SectorMapView => clampView({ ...view, zoom: view.zoom * factor });

/**
 * Zooms by a factor about a point of the box (percent), which stays under the cursor: the mouse wheel
 * zooms where the player points, not about the centre.
 */
export const zoomViewAt = (view: SectorMapView, factor: number, leftPercent: number, topPercent: number): SectorMapView => {
  const next = clampView({ ...view, zoom: view.zoom * factor });
  if (next.zoom === 1) return next;
  const gx = view.x + (leftPercent - 50) / (view.zoom * SECTOR_MAP_RIM_PERCENT);
  const gy = view.y + (topPercent - 50) / (view.zoom * SECTOR_MAP_RIM_PERCENT);
  return clampView({ zoom: next.zoom, x: gx - (leftPercent - 50) / (next.zoom * SECTOR_MAP_RIM_PERCENT), y: gy - (topPercent - 50) / (next.zoom * SECTOR_MAP_RIM_PERCENT) });
};

/** Pixels of wheel travel that double (or halve) the zoom. */
const WHEEL_PX_PER_DOUBLING = 300;
/** Wheel lines and pages in pixels (WheelEvent.deltaMode 1 and 2). */
const WHEEL_LINE_PX = 16;
const WHEEL_PAGE_PX = 400;
/** The most one wheel event zooms (a momentum flick reports thousands of pixels at once): one + press's worth or less. */
export const WHEEL_MAX_STEP = 1.5;

/**
 * The zoom factor for one wheel event, in proportion to how far the wheel moved: a trackpad's many small
 * events add up to a smooth zoom instead of each stepping ×1.5. A horizontal or empty event zooms nothing (1).
 * One event zooms by at most WHEEL_MAX_STEP either way.
 */
export const wheelZoomFactor = (deltaX: number, deltaY: number, deltaMode: number): number => {
  if (deltaY === 0 || Math.abs(deltaX) > Math.abs(deltaY)) return 1;
  const px = deltaY * (deltaMode === 1 ? WHEEL_LINE_PX : deltaMode === 2 ? WHEEL_PAGE_PX : 1);
  return Math.min(WHEEL_MAX_STEP, Math.max(1 / WHEEL_MAX_STEP, 2 ** (-px / WHEEL_PX_PER_DOUBLING)));
};

/** Pans by a drag of dx, dy percent of the box. */
export const panView = (view: SectorMapView, dxPercent: number, dyPercent: number): SectorMapView =>
  view.zoom === 1 ? view : clampView({ ...view, x: view.x - dxPercent / (view.zoom * SECTOR_MAP_RIM_PERCENT), y: view.y - dyPercent / (view.zoom * SECTOR_MAP_RIM_PERCENT) });
