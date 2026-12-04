// The Sector Map's markers in one view (client-sector-map-clusters.ts): the
// Core, the player's own sectors on their ring, open sectors alone or in
// clusters, and "Fund a new sector". Redrawn on its own when the player zooms
// or pans, so the card beside the map (and the join card's bound buttons)
// stays as it is.
import type { SectorListRow } from "../client-sector-list/client-sector-list.js";
import { projectToBox, SECTOR_MAP_RIM_PERCENT, sectorMapMarks, sectorMapPoint, type SectorMapPoint, type SectorMapView } from "./client-sector-map-clusters.js";
import { FUND_MARKER_KEY, isPinnedSectorRow, placeSectorMarkers } from "./client-sector-map-model.js";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export type SectorMapLayerInput = {
  rows: readonly SectorListRow[];
  selectedKey: string;
  canFund: boolean;
  fundProminent: boolean;
  view: SectorMapView;
};

/** Open sectors drawn alone show their name only while few are in view; more would bury the map in labels. */
export const OPEN_LABELS_MAX = 12;

const markerClass = (row: SectorListRow, selected: boolean): string =>
  ["sector-map-marker", row.key === "public" ? "is-public" : !isPinnedSectorRow(row) ? "is-open" : "is-hosted", row.full ? "is-full" : "", row.here ? "is-here" : "", selected ? "is-selected" : ""]
    .filter(Boolean)
    .join(" ");

const at = (place: { left: number; top: number }): string => `left:${place.left}%;top:${place.top}%`;

const markerHtml = (row: SectorListRow, place: { left: number; top: number }, selected: boolean, labelled: boolean): string => {
  const label = row.full ? `${row.title} (${row.fullReason})` : row.title;
  const sub = row.here ? '<span class="sector-map-sub">You are here</span>' : row.full ? '<span class="sector-map-sub">Full</span>' : "";
  return `<button type="button" class="${markerClass(row, selected)}" style="${at(place)}" data-sector-map-select="${escapeHtml(row.key)}" aria-pressed="${selected}" aria-label="${escapeHtml(label)}">
        <span class="sector-map-world" aria-hidden="true"></span>${row.here ? '<span class="sector-map-ring" aria-hidden="true"></span>' : ""}
        ${labelled ? `<span class="sector-map-label">${escapeHtml(row.title)}${sub}</span>` : ""}
      </button>`;
};

const fundHtml = (place: { left: number; top: number }, prominent: boolean): string =>
  `<button type="button" class="sector-map-marker is-fund${prominent ? " is-prominent" : ""}" style="${at(place)}" data-hosted-sectors-open="host">
        <span class="sector-map-world" aria-hidden="true"></span><span class="sector-map-label">Fund a new sector</span>
      </button>`;

const clusterHtml = (keys: readonly string[], place: { left: number; top: number }, target: SectorMapView, selected: boolean, rowsByKey: ReadonlyMap<string, SectorListRow>): string => {
  const allFull = keys.every((key) => rowsByKey.get(key)?.full);
  const classes = ["sector-map-cluster", allFull ? "is-full" : "", selected ? "is-selected" : ""].filter(Boolean).join(" ");
  return `<button type="button" class="${classes}" style="${at(place)}" data-sector-map-view="${target.zoom},${target.x},${target.y}" aria-label="${keys.length} sectors. Zoom in">${keys.length}</button>`;
};

/** The player's own sectors and Fund keep the ring they always had, scaled into galaxy units so they zoom with the rest. */
const pinnedPoints = (keys: readonly string[]): SectorMapPoint[] =>
  placeSectorMarkers(keys).map((place) => ({ key: place.key, x: (place.left - 50) / SECTOR_MAP_RIM_PERCENT, y: (place.top - 50) / SECTOR_MAP_RIM_PERCENT }));

export const hasOpenSectors = (rows: readonly SectorListRow[]): boolean => rows.some((row) => !isPinnedSectorRow(row));

export const sectorMapLayerHtml = ({ rows, selectedKey, canFund, fundProminent, view }: SectorMapLayerInput): string => {
  const rowsByKey = new Map(rows.map((row) => [row.key, row]));
  const pinnedKeys = [...rows.filter(isPinnedSectorRow).map((row) => row.key), ...(canFund ? [FUND_MARKER_KEY] : [])];
  const points = [...pinnedPoints(pinnedKeys), ...rows.filter((row) => !isPinnedSectorRow(row)).map((row) => sectorMapPoint(row.key))];
  const marks = sectorMapMarks(points, new Set(pinnedKeys), view);
  const openAlone = marks.filter((mark) => mark.kind === "single" && !pinnedKeys.includes(mark.key)).length;
  const html = marks.map((mark) => {
    if (mark.kind === "cluster") return clusterHtml(mark.keys, mark, mark.target, mark.keys.includes(selectedKey), rowsByKey);
    if (mark.key === FUND_MARKER_KEY) return fundHtml(mark, fundProminent);
    const row = rowsByKey.get(mark.key);
    if (!row) return "";
    return markerHtml(row, mark, row.key === selectedKey, isPinnedSectorRow(row) || openAlone <= OPEN_LABELS_MAX);
  });
  const core = projectToBox(view, 0, 0);
  return `<div class="sector-map-core" style="${at(core)}" aria-hidden="true"><span>The Core</span></div>${html.join("")}`;
};
