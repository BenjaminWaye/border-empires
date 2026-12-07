// The Sector Map (docs/sector-map-plan.md §3): the running Sector Contests a
// player can play in, drawn as frontier worlds around the Core. Shown when
// there is a choice to make (two or more sectors, owner decision Q1,
// 2026-11-28); with one, the join card and waiting screen stay as they are.
// The in-game Sectors button also shows it with one sector where funding is
// offered, so the grey stars can be funded (owner, 2026-12-07).
//
// Each world keeps the bearing the strategic map's hash gives its row key
// (client-strategic-map-layout.ts), but the few markers are spread evenly on
// one ring around the Core in that order: raw hashed spots put two or three
// sectors on top of each other and their labels collided (checked 2026-11-29).
// The order, and so each world's place, changes only when the set changes.
// That ring holds the player's own sectors and the Fund marker; open sectors
// from the public listing, up to 1,000, keep their raw hashed spots and group
// into clusters as the map zooms (client-sector-map-clusters.ts).
import { strategicPosition } from "../client-space-view/client-strategic-map/client-strategic-map-layout.js";
import type { SectorListRow } from "../client-sector-list/client-sector-list.js";

export const SECTOR_MAP_MIN_SECTORS = 2;
export const FUND_MARKER_KEY = "fund-new-sector";

/**
 * The map is shown when the player can choose between two or more sectors, one of them this page's own
 * (its board loaded): without it the join card would have no place on the map, so the plain list stays.
 * `canFund` (the in-game Sectors button only) also shows it for this page's sector alone: the grey stars
 * are the choice (owner, 2026-12-07). The join card does not pass it, so a new player's first screen is unchanged.
 */
export const sectorMapShown = (rows: readonly SectorListRow[], canFund = false): boolean =>
  rows.some((row) => row.here) && (rows.length >= SECTOR_MAP_MIN_SECTORS || canFund);

/** The selected row: the one asked for, else the sector this page is on, else the first. */
export const selectedSectorRow = (rows: readonly SectorListRow[], selectedKey: string): SectorListRow | undefined =>
  rows.find((row) => row.key === selectedKey) ?? rows.find((row) => row.here) ?? rows[0];

/** Percent of the map's box, 0–100 on both axes; the Core is at 50, 50. */
export type SectorMapPlacement = { key: string; left: number; top: number };

// The ring's radius in percent of the box: clear of the Core, with room for labels at the edge.
const RING_RADIUS_PERCENT = 33;

const round = (value: number): number => Math.round(value * 10) / 10;
const bearing = (key: string): number => {
  const point = strategicPosition(key);
  return Math.atan2(point.y, point.x);
};

/** Places the keys evenly on a ring around the Core, in the order of their hashed bearings, starting at the first one's. */
export const placeSectorMarkers = (keys: readonly string[]): SectorMapPlacement[] => {
  const ordered = [...keys].map((key) => ({ key, angle: bearing(key) })).sort((a, b) => a.angle - b.angle || a.key.localeCompare(b.key));
  const start = ordered[0]?.angle ?? 0;
  const step = (Math.PI * 2) / Math.max(1, ordered.length);
  const placed = new Map(ordered.map(({ key }, index) => {
    const angle = start + index * step;
    return [key, { key, left: round(50 + Math.cos(angle) * RING_RADIUS_PERCENT), top: round(50 + Math.sin(angle) * RING_RADIUS_PERCENT) }] as const;
  }));
  return keys.map((key) => placed.get(key) as SectorMapPlacement);
};

/**
 * Open sectors from the public listing (the rows with an address, full ones included) are grouped into
 * clusters; the player's own sectors and the Fund marker sit on the ring.
 */
export const isPinnedSectorRow = (row: SectorListRow): boolean => row.wsUrl === undefined || row.here;
