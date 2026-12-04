// The Sector Map's markers in one view (client-sector-map-clusters.ts): the
// Core, the player's own sectors on their ring, open sectors alone or in
// clusters, and "Fund a new sector". Redrawn on its own when the player zooms
// or pans, so the card beside the map (and the join card's bound buttons)
// stays as it is.
import type { SectorListRow } from "../client-sector-list/client-sector-list.js";
import { clusterCellPercent, projectToBox, SECTOR_MAP_RIM_PERCENT, sectorMapMarks, sectorMapPoint, type SectorMapPoint, type SectorMapView } from "./client-sector-map-clusters.js";
import { FUND_MARKER_KEY, isPinnedSectorRow, placeSectorMarkers } from "./client-sector-map-model.js";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export type SectorMapLayerInput = {
  rows: readonly SectorListRow[];
  selectedKey: string;
  canFund: boolean;
  fundProminent: boolean;
  view: SectorMapView;
  /** The map's width in pixels (it is square), once measured: sets the cluster cell (clusterCellPercent). */
  boxPx?: number;
};

/** Open sectors drawn alone show their name only while few are in view; more would bury the map in labels. */
export const OPEN_LABELS_MAX = 4;

type Place = { left: number; top: number };

// A label near the left or right edge grows inward instead of past the edge (seen on a phone 2026-12-04:
// "Public Sector Contest" was cut off at the right).
const edgeClass = (place: Place): string => (place.left < 25 ? "label-start" : place.left > 75 ? "label-end" : "");

/**
 * Every marker carries data-sector-map-mark and a tabindex: the map is one stop in the tab order (the marker
 * with tabindex 0), and the arrow keys move between markers (client-sector-map-html.ts).
 */
const markAttrs = (place: Place, focusable: boolean): string => `style="${at(place)}" data-sector-map-mark tabindex="${focusable ? 0 : -1}"`;

const markerClass = (row: SectorListRow, selected: boolean, place: Place): string =>
  ["sector-map-marker", row.key === "public" ? "is-public" : !isPinnedSectorRow(row) ? "is-open" : "is-hosted", row.full ? "is-full" : "", row.here ? "is-here" : "", selected ? "is-selected" : "", edgeClass(place)]
    .filter(Boolean)
    .join(" ");

const at = (place: Place): string => `left:${place.left}%;top:${place.top}%`;

const markerHtml = (row: SectorListRow, place: Place, selected: boolean, labelled: boolean, focusable: boolean): string => {
  const label = row.full ? `${row.title} (${row.fullReason})` : row.title;
  const sub = row.here ? '<span class="sector-map-sub">You are here</span>' : row.full ? '<span class="sector-map-sub">Full</span>' : "";
  return `<button type="button" class="${markerClass(row, selected, place)}" ${markAttrs(place, focusable)} data-sector-map-select="${escapeHtml(row.key)}" aria-pressed="${selected}" aria-label="${escapeHtml(label)}">
        <span class="sector-map-world" aria-hidden="true"></span>${row.here ? '<span class="sector-map-ring" aria-hidden="true"></span>' : ""}
        ${labelled ? `<span class="sector-map-label">${escapeHtml(row.title)}${sub}</span>` : ""}
      </button>`;
};

const fundHtml = (place: Place, prominent: boolean, focusable: boolean): string =>
  `<button type="button" class="sector-map-marker is-fund${prominent ? " is-prominent" : ""} ${edgeClass(place)}" ${markAttrs(place, focusable)} data-hosted-sectors-open="host">
        <span class="sector-map-world" aria-hidden="true"></span><span class="sector-map-label">Fund a new sector</span>
      </button>`;

/** "12 sectors, 3 with room": whether a cluster is worth opening is never told by its colour alone. */
export const clusterLabel = (keys: readonly string[], rowsByKey: ReadonlyMap<string, SectorListRow>): string => {
  const withRoom = keys.filter((key) => rowsByKey.get(key)?.full === false).length;
  return `${keys.length} sectors, ${withRoom === 0 ? "all full" : `${withRoom} with room`}. Zoom in`;
};

const clusterHtml = (keys: readonly string[], place: Place, target: SectorMapView, selected: boolean, rowsByKey: ReadonlyMap<string, SectorListRow>, focusable: boolean): string => {
  const allFull = keys.every((key) => rowsByKey.get(key)?.full);
  const classes = ["sector-map-cluster", allFull ? "is-full" : "", selected ? "is-selected" : ""].filter(Boolean).join(" ");
  return `<button type="button" class="${classes}" ${markAttrs(place, focusable)} data-sector-map-view="${target.zoom},${target.x},${target.y}" aria-label="${escapeHtml(clusterLabel(keys, rowsByKey))}">${keys.length}</button>`;
};

/** The player's own sectors and Fund keep the ring they always had, scaled into galaxy units so they zoom with the rest. */
const pinnedPoints = (keys: readonly string[]): SectorMapPoint[] =>
  placeSectorMarkers(keys).map((place) => ({ key: place.key, x: (place.left - 50) / SECTOR_MAP_RIM_PERCENT, y: (place.top - 50) / SECTOR_MAP_RIM_PERCENT }));

export const hasOpenSectors = (rows: readonly SectorListRow[]): boolean => rows.some((row) => !isPinnedSectorRow(row));

export const sectorMapLayerHtml = ({ rows, selectedKey, canFund, fundProminent, view, boxPx = 0 }: SectorMapLayerInput): string => {
  const rowsByKey = new Map(rows.map((row) => [row.key, row]));
  const pinnedKeys = [...rows.filter(isPinnedSectorRow).map((row) => row.key), ...(canFund ? [FUND_MARKER_KEY] : [])];
  const pinned = new Set(pinnedKeys);
  const points = [...pinnedPoints(pinnedKeys), ...rows.filter((row) => !isPinnedSectorRow(row)).map((row) => sectorMapPoint(row.key))];
  const marks = sectorMapMarks(points, pinned, view, clusterCellPercent(boxPx), boxPx);
  const openAlone = marks.filter((mark) => mark.kind === "single" && !pinned.has(mark.key)).length;
  // The one tab stop: the selected sector (or the cluster holding it), else this page's own, else the first marker.
  const hereKey = rows.find((row) => row.here)?.key ?? "";
  const holds = (mark: (typeof marks)[number], key: string): boolean => (mark.kind === "cluster" ? mark.keys.includes(key) : mark.key === key);
  const focusMark = marks.find((mark) => holds(mark, selectedKey)) ?? marks.find((mark) => holds(mark, hereKey)) ?? marks[0];
  const html = marks.map((mark) => {
    const focusable = mark === focusMark;
    if (mark.kind === "cluster") return clusterHtml(mark.keys, mark, mark.target, mark.keys.includes(selectedKey), rowsByKey, focusable);
    if (mark.key === FUND_MARKER_KEY) return fundHtml(mark, fundProminent, focusable);
    const row = rowsByKey.get(mark.key);
    if (!row) return "";
    return markerHtml(row, mark, row.key === selectedKey, isPinnedSectorRow(row) || openAlone <= OPEN_LABELS_MAX, focusable);
  });
  const core = projectToBox(view, 0, 0);
  return `<div class="sector-map-core" style="${at(core)}" aria-hidden="true"><span>The Core</span></div>${html.join("")}`;
};
