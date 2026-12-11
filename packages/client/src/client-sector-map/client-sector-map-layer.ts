// The Sector Map's markers in one view (client-sector-map-clusters.ts): the
// Core (the Court, with every Planet, when Space View opened it), the player's
// own sectors on their ring, open sectors alone or in clusters, and "Fund a new
// sector" where the join card offers it. Redrawn on its own when the player zooms
// or pans, so the card beside the map (and the join card's bound buttons)
// stays as it is.
//
// A sector placed on a galaxy star (row.starIndex, from the hosting service)
// is drawn on that star, so its marker sits on the star the sky draws under
// it. One without a star keeps its old place: a hashed spot for an open
// sector, the ring for the player's own.
import { galaxyStarPoint } from "@border-empires/shared";
import type { SectorListRow } from "../client-sector-list/client-sector-list.js";
import { clampView, clusterCellPercent, FIT_VIEW, SECTOR_MAP_RIM_PERCENT, sectorMapMarks, sectorMapPoint, type SectorMapPoint, type SectorMapView } from "./client-sector-map-clusters.js";
import { FUND_MARKER_KEY, isPinnedSectorRow, placeSectorMarkers } from "./client-sector-map-model.js";
import { galaxyStarsNow, galaxyStarStates, starKey, starOfKey, starPlace } from "./client-sector-map-stars.js";
import { sectorMapCoreHtml, sectorMapPlanetsHtml, type SectorMapPlanet } from "./client-sector-map-court.js";
import { NO_COURT_STATUS, sectorMapCourtMarksHtml, sectorMapCourtSvg, type SectorMapCourtStatus } from "./client-sector-map-court-layer.js";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export type SectorMapLayerInput = {
  rows: readonly SectorListRow[];
  selectedKey: string;
  canFund: boolean;
  fundProminent: boolean;
  /**
   * Whether "Fund a new sector" is drawn as its own marker (default: when funding is offered). The map opened in
   * game leaves it out (owner, 2026-12-11: it looked like a spot already picked); the grey stars are the choice.
   */
  fundMarker?: boolean;
  /** Opened from Space View: the Core is the Court, a button, and the Planets are drawn (client-sector-map-court.ts). */
  court?: boolean;
  planets?: readonly SectorMapPlanet[];
  /** With the Planets: Space View's Probes, raids and marks, drawn as the Court map drew them. */
  courtStatus?: SectorMapCourtStatus;
  view: SectorMapView;
  /** The map's width in pixels (it is square), once measured: sets the cluster cell (clusterCellPercent). */
  boxPx?: number;
  /**
   * How far past the box (percent of it) markers are still drawn: the box is a centred square, and on a
   * wide screen the space beside it is map too. Default: just enough for a label at the box's edge.
   */
  marginPercent?: number;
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

/** The selected unclaimed star, marked so the player sees which one the card is about. */
const starMarkerHtml = (key: string, place: Place): string =>
  `<button type="button" class="sector-map-marker is-star is-selected ${edgeClass(place)}" ${markAttrs(place, false)} data-sector-map-select="${escapeHtml(key)}" aria-pressed="true" aria-label="Unclaimed star">
        <span class="sector-map-world" aria-hidden="true"></span><span class="sector-map-label">Unclaimed star</span>
      </button>`;

/** Unclaimed stars the arrow keys reach: drawn only zoomed in this far, and at most this many, nearest the centre. */
export const STAR_PICK_MIN_ZOOM = 2;
export const STAR_PICK_COUNT = 6;
/**
 * A star inside this box (pixels) round another marker is left to the pointer: its button would cover that
 * marker or the label hanging below it (seen on a phone 2026-12-05, a star on "You are here").
 */
const STAR_PICK_CLEAR = { side: 96, above: 44, below: 84 };

/**
 * An unclaimed star as a button (UI review 2026-12-05): stars are dots on the sky canvas, so without these a
 * keyboard or screen-reader player could not pick one. The sky draws the ring; the button adds focus.
 */
const starPickHtml = (star: number, place: Place): string =>
  `<button type="button" class="sector-map-marker is-star is-pick ${edgeClass(place)}" ${markAttrs(place, false)} data-sector-map-select="${starKey(star)}" aria-pressed="false" aria-label="Unclaimed star ${star + 1}">
        <span class="sector-map-world" aria-hidden="true"></span>
      </button>`;

/** The unclaimed stars nearest the centre of the view that are clear of every other marker. */
export const starPicks = (free: readonly number[], view: SectorMapView, boxPx: number, taken: readonly Place[], selectedStar: number | undefined): Array<{ star: number; place: Place }> => {
  if (view.zoom < STAR_PICK_MIN_ZOOM || boxPx <= 0) return [];
  const px = (place: Place, other: Place): { dx: number; dy: number } => ({ dx: ((place.left - other.left) * boxPx) / 100, dy: ((place.top - other.top) * boxPx) / 100 });
  const covers = (other: Place, place: Place): boolean => {
    const { dx, dy } = px(place, other);
    return Math.abs(dx) < STAR_PICK_CLEAR.side && dy > -STAR_PICK_CLEAR.above && dy < STAR_PICK_CLEAR.below;
  };
  return free
    .filter((star) => star !== selectedStar)
    .map((star) => ({ star, place: starPlace(view, star) }))
    .filter(({ place }) => place.left >= 0 && place.left <= 100 && place.top >= 0 && place.top <= 100)
    .filter(({ place }) => !taken.some((other) => covers(other, place)))
    .sort((a, b) => Math.hypot(a.place.left - 50, a.place.top - 50) - Math.hypot(b.place.left - 50, b.place.top - 50))
    .slice(0, STAR_PICK_COUNT);
};

/** The player's own sectors and Fund keep the ring they always had, scaled into galaxy units so they zoom with the rest. */
const pinnedPoints = (keys: readonly string[]): SectorMapPoint[] =>
  placeSectorMarkers(keys).map((place) => ({ key: place.key, x: (place.left - 50) / SECTOR_MAP_RIM_PERCENT, y: (place.top - 50) / SECTOR_MAP_RIM_PERCENT }));

export const hasOpenSectors = (rows: readonly SectorListRow[]): boolean => rows.some((row) => !isPinnedSectorRow(row));

const starPoint = (row: SectorListRow): SectorMapPoint | undefined => {
  if (row.starIndex === undefined) return undefined;
  const point = galaxyStarPoint(row.starIndex);
  return { key: row.key, x: point.x, y: point.y };
};

/** Every row's and Fund's point in galaxy units: its star when it has one, else its old place. */
export const sectorPoints = (rows: readonly SectorListRow[], canFund = false): SectorMapPoint[] => {
  const pinnedRows = rows.filter(isPinnedSectorRow);
  const ringKeys = [...pinnedRows.filter((row) => row.starIndex === undefined).map((row) => row.key), ...(canFund ? [FUND_MARKER_KEY] : [])];
  return [
    ...pinnedPoints(ringKeys),
    ...pinnedRows.flatMap((row) => starPoint(row) ?? []),
    ...rows.filter((row) => !isPinnedSectorRow(row)).map((row) => starPoint(row) ?? sectorMapPoint(row.key))
  ];
};

/** How far in the map opens at most: among the stars, with the neighbourhood in view. */
export const SECTOR_MAP_START_ZOOM = 4;
/** The player's own sectors are kept this far from the box's centre (percent) in the start view. */
const START_FIT_PERCENT = 36;

/**
 * Where the map opens: centred on the player's own sectors and the nearest open sector with room, zoomed in as
 * far as SECTOR_MAP_START_ZOOM while all of them stay in view, so the choice the map offers is never off
 * screen. With none of their own, the whole galaxy. Where funding is offered, the Fund marker is kept in view
 * too: with only this page's sector it is the choice (review of PR 3217: it opened off screen).
 */
/** `centreOnHere`: the map opened in game starts on this page's sector, to switch or jump back in (owner, 2026-12-08). */
export const sectorMapStartView = (rows: readonly SectorListRow[], canFund = false, centreOnHere = false): SectorMapView => {
  const own = new Set([...rows.filter(isPinnedSectorRow).map((row) => row.key), ...(canFund ? [FUND_MARKER_KEY] : [])]);
  const withRoom = new Set(rows.filter((row) => !isPinnedSectorRow(row) && !row.full).map((row) => row.key));
  const all = sectorPoints(rows, canFund);
  const points = all.filter((point) => own.has(point.key));
  if (points.length === 0) return FIT_VIEW;
  // And the nearest open sector with room, so a player with one sector of their own still sees a choice.
  const ox = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const oy = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  const nearest = all
    .filter((point) => withRoom.has(point.key))
    .reduce<SectorMapPoint | undefined>((best, point) => (!best || Math.hypot(point.x - ox, point.y - oy) < Math.hypot(best.x - ox, best.y - oy) ? point : best), undefined);
  if (nearest) points.push(nearest);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  // Centred on this page's sector when asked, still zoomed out far enough for the rest to stay in view.
  const herePoint = centreOnHere ? points.find((point) => rows.some((row) => row.here && row.key === point.key)) : undefined;
  const cx = herePoint?.x ?? (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = herePoint?.y ?? (Math.min(...ys) + Math.max(...ys)) / 2;
  const reach = Math.max(...points.map((point) => Math.max(Math.abs(point.x - cx), Math.abs(point.y - cy))));
  const zoom = reach > 0 ? Math.min(SECTOR_MAP_START_ZOOM, START_FIT_PERCENT / (reach * SECTOR_MAP_RIM_PERCENT)) : SECTOR_MAP_START_ZOOM;
  return clampView({ zoom, x: cx, y: cy });
};

export const sectorMapLayerHtml = ({ rows, selectedKey, canFund, fundProminent, fundMarker = canFund, court = false, planets = [], courtStatus = NO_COURT_STATUS, view, boxPx = 0, marginPercent }: SectorMapLayerInput): string => {
  const fund = canFund && fundMarker;
  const rowsByKey = new Map(rows.map((row) => [row.key, row]));
  const pinned = new Set([...rows.filter(isPinnedSectorRow).map((row) => row.key), ...(fund ? [FUND_MARKER_KEY] : [])]);
  const marks = sectorMapMarks(sectorPoints(rows, fund), pinned, view, clusterCellPercent(boxPx), boxPx, marginPercent);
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
    return markerHtml(row, mark, row.key === selectedKey, isPinnedSectorRow(row) || openAlone <= OPEN_LABELS_MAX || row.key === selectedKey, focusable);
  });
  const star = starOfKey(selectedKey);
  const starHtml = star === undefined ? "" : starMarkerHtml(selectedKey, starPlace(view, star));
  const taken = [...marks, ...(star === undefined ? [] : [starPlace(view, star)])];
  const picks = canFund ? starPicks(galaxyStarStates(galaxyStarsNow(), rows).free, view, boxPx, taken, star) : [];
  // Planets first, so the running contests a player can land in sit above them.
  const under = court ? sectorMapCourtSvg(planets, courtStatus, view, boxPx) : "";
  const over = court ? sectorMapCourtMarksHtml(planets, courtStatus, view, Date.now()) : "";
  return `${under}${sectorMapCoreHtml(view, court)}${court ? sectorMapPlanetsHtml(planets, view, marginPercent) : ""}${over}${html.join("")}${starHtml}${picks.map((pick) => starPickHtml(pick.star, pick.place)).join("")}`;
};
