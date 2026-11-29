// The Sector Map (docs/sector-map-plan.md §3): the running Sector Contests a
// player can play in, drawn as frontier worlds around the Core. Shown only
// when there is a choice to make (two or more sectors, owner decision Q1,
// 2026-11-28); with one, the join card and waiting screen stay as they are.
//
// Positions reuse the strategic map's hash (client-strategic-map-layout.ts),
// keyed by the sector list row, so a world never moves when others appear.
// The map then zooms to fit its few markers.
import { strategicPosition, type MapPoint } from "../client-space-view/client-strategic-map/client-strategic-map-layout.js";
import type { SectorListRow } from "../client-sector-list/client-sector-list.js";

export const SECTOR_MAP_MIN_SECTORS = 2;
export const FUND_MARKER_KEY = "fund-new-sector";

/**
 * The map is shown only when the player can choose between two or more sectors, one of them this page's own
 * (its board loaded): without it the join card would have no place on the map, so the plain list stays.
 */
export const sectorMapShown = (rows: readonly SectorListRow[]): boolean =>
  rows.length >= SECTOR_MAP_MIN_SECTORS && rows.some((row) => row.here);

/** The selected row: the one asked for, else the sector this page is on, else the first. */
export const selectedSectorRow = (rows: readonly SectorListRow[], selectedKey: string): SectorListRow | undefined =>
  rows.find((row) => row.key === selectedKey) ?? rows.find((row) => row.here) ?? rows[0];

/** Percent of the map's box, 0–100 on both axes; the Core is at 50, 50. */
export type SectorMapPlacement = { key: string; left: number; top: number };

// The farthest marker sits this far from the centre (percent), leaving room for its label.
const FIT_RADIUS_PERCENT = 40;
// Markers that all hash close to the Core are not blown up past this.
const MIN_FIT_RADIUS = 0.5;

const round = (value: number): number => Math.round(value * 10) / 10;

/** Places each key at its hashed spot, scaled so the farthest one fits the box. */
export const placeSectorMarkers = (keys: readonly string[]): SectorMapPlacement[] => {
  const points: Array<[string, MapPoint]> = keys.map((key) => [key, strategicPosition(key)]);
  const farthest = Math.max(MIN_FIT_RADIUS, ...points.map(([, point]) => Math.hypot(point.x, point.y)));
  const scale = FIT_RADIUS_PERCENT / farthest;
  return points.map(([key, point]) => ({ key, left: round(50 + point.x * scale), top: round(50 + point.y * scale) }));
};
