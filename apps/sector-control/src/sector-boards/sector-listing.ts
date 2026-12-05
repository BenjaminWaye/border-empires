// The public listing of open hosted sectors for the Sector Map
// (docs/sector-map-plan.md §8; owner decisions 2026-11-30): every open sector
// with its board summary in one paged response, sorted and filtered here so a
// phone never fetches or sorts thousands of boards. Only sectors whose host
// chose "open" are listed; private ones never appear, and a sector whose board
// has not been read yet is left out until it has one.
import { HOSTED_SECTOR_MAP_SIZES, isHostedSectorMapSize, isHostedSectorMapStyle, sectorBoardOpenPlaces, type HostedSectorMapSize, type HostedSectorMapStyle, type SectorBoard, type SectorBoardStanding } from "@border-empires/shared";

import type { SectorRecord } from "../hosting-store/hosting-store.js";
import { sectorWsUrl } from "../sector-address/sector-address.js";
import type { SectorBoardCache } from "./sector-board-cache.js";

export const SECTOR_LISTING_SORTS = ["open", "day", "newest"] as const;
export type SectorListingSort = (typeof SECTOR_LISTING_SORTS)[number];

export type SectorListingQuery = {
  sort: SectorListingSort;
  mapSize?: HostedSectorMapSize;
  mapStyle?: HostedSectorMapStyle;
  /** Only sectors with a House place and a landing site left. */
  hasRoom: boolean;
  offset: number;
  limit: number;
};

/** One open sector as the map draws its marker; the card's standings come from the single-sector route. */
export type SectorListingItem = {
  sectorId: string;
  mapSize: HostedSectorMapSize;
  mapStyle: HostedSectorMapStyle;
  humanPlaces: number;
  openedAt?: number;
  status: string;
  /** The running contest, so a Land here note made from this listing matches the contest it lands in. */
  seasonId?: string;
  houses: number;
  maxHouses: number;
  aiHouses?: number;
  full: boolean;
  noLandingSite: boolean;
  openPlaces: number;
  startedAt?: number;
  leaderTiles?: number;
  /** When the board was read (Unix ms), so the client can tell how fresh "3 places left" is. */
  readAt: number;
  /** The sector's game socket. An open sector needs no ticket, so this is all a player needs to land. */
  wsUrl?: string;
  /** The galaxy star its world sits on (galaxyStarPoint), where the Sector Map draws it. */
  starIndex?: number;
};

/** `nextOffset`: where the next page starts, when there is one. */
export type SectorListingPage = { items: SectorListingItem[]; total: number; nextOffset?: number };

/** One request draws the whole map at the target count (owner decision 2026-11-30: 1,000 sectors). */
export const SECTOR_LISTING_MAX_LIMIT = 1_000;
export const SECTOR_LISTING_DEFAULT_LIMIT = 100;

const item = (sector: SectorRecord, board: SectorBoard, readAt: number): SectorListingItem => ({
  sectorId: sector.sectorId,
  mapSize: sector.options.mapSize,
  mapStyle: sector.options.mapStyle,
  humanPlaces: HOSTED_SECTOR_MAP_SIZES[sector.options.mapSize].humanPlaces,
  ...(sector.openedAt !== undefined ? { openedAt: sector.openedAt } : {}),
  status: board.status,
  ...(board.seasonId !== undefined ? { seasonId: board.seasonId } : {}),
  houses: board.houses,
  maxHouses: board.maxHouses,
  ...(board.aiHouses !== undefined ? { aiHouses: board.aiHouses } : {}),
  full: board.full,
  noLandingSite: board.noLandingSite,
  openPlaces: sectorBoardOpenPlaces(board),
  ...(board.startedAt !== undefined ? { startedAt: board.startedAt } : {}),
  ...(board.leaderTiles !== undefined ? { leaderTiles: board.leaderTiles } : {}),
  readAt,
  ...(sector.hostname ? { wsUrl: sectorWsUrl(sector.hostname) } : {}),
  ...(sector.starIndex !== undefined ? { starIndex: sector.starIndex } : {})
});

const byNewest = (a: SectorListingItem, b: SectorListingItem): number => (b.openedAt ?? 0) - (a.openedAt ?? 0) || a.sectorId.localeCompare(b.sectorId);
const COMPARE: Record<SectorListingSort, (a: SectorListingItem, b: SectorListingItem) => number> = {
  open: (a, b) => b.openPlaces - a.openPlaces || byNewest(a, b),
  // The youngest contest first: the earliest day is the easiest one to land in.
  day: (a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0) || byNewest(a, b),
  newest: byNewest
};

/** Every listed sector with a board, sorted; the listing service pages it. */
export const listOpenSectors = (sectors: readonly SectorRecord[], boards: SectorBoardCache, query: Omit<SectorListingQuery, "offset" | "limit">): SectorListingItem[] => {
  const items: SectorListingItem[] = [];
  for (const sector of sectors) {
    if (sector.visibility !== "open" || sector.state !== "open") continue;
    if (query.mapSize && sector.options.mapSize !== query.mapSize) continue;
    if (query.mapStyle && sector.options.mapStyle !== query.mapStyle) continue;
    const cached = boards.get(sector.sectorId);
    if (!cached || cached.board.status !== "active") continue;
    const listed = item(sector, cached.board, cached.readAt);
    if (query.hasRoom && (listed.full || listed.noLandingSite || listed.openPlaces === 0)) continue;
    items.push(listed);
  }
  return items.sort(COMPARE[query.sort]);
};

/** One listed sector with its top-5 standings, for the card. Undefined when it is not listed (private, closed, no board yet). */
export const listedSector = (sector: SectorRecord | undefined, boards: SectorBoardCache): (SectorListingItem & { standings: SectorBoardStanding[] }) | undefined => {
  if (!sector || sector.visibility !== "open" || sector.state !== "open") return undefined;
  const cached = boards.get(sector.sectorId);
  if (!cached) return undefined;
  return { ...item(sector, cached.board, cached.readAt), standings: cached.board.standings ?? [] };
};

const integer = (value: unknown, fallback: number, min: number, max: number): number | undefined => {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d{1,7}$/.test(value)) return undefined;
  const parsed = Number(value);
  return parsed < min || parsed > max ? undefined : parsed;
};

/** Reads the query string; undefined when any part of it is not valid. */
export const parseSectorListingQuery = (raw: Record<string, unknown>): SectorListingQuery | undefined => {
  const sort = raw.sort === undefined ? "open" : raw.sort;
  if (typeof sort !== "string" || !(SECTOR_LISTING_SORTS as readonly string[]).includes(sort)) return undefined;
  if (raw.mapSize !== undefined && !isHostedSectorMapSize(raw.mapSize)) return undefined;
  if (raw.mapStyle !== undefined && !isHostedSectorMapStyle(raw.mapStyle)) return undefined;
  if (raw.hasRoom !== undefined && raw.hasRoom !== "1" && raw.hasRoom !== "0") return undefined;
  const offset = integer(raw.offset, 0, 0, 10_000_000);
  const limit = integer(raw.limit, SECTOR_LISTING_DEFAULT_LIMIT, 1, SECTOR_LISTING_MAX_LIMIT);
  if (offset === undefined || limit === undefined) return undefined;
  return {
    sort: sort as SectorListingSort,
    ...(raw.mapSize !== undefined ? { mapSize: raw.mapSize as HostedSectorMapSize } : {}),
    ...(raw.mapStyle !== undefined ? { mapStyle: raw.mapStyle as HostedSectorMapStyle } : {}),
    hasRoom: raw.hasRoom === "1",
    offset,
    limit
  };
};
