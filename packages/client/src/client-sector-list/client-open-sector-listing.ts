// Open sectors for the Sector Map (docs/sector-map-plan.md §8): the hosting
// service's public listing, GET /hosting/listing, read in one request of up to
// 1,000 sectors. No sign-in, so guests see it too. Every field comes from
// another server and is checked here: a sector's address must be its own host
// (isAllowedHostedSectorWsUrl), and a sector of a map size this build cannot
// draw is left out, as in "My sectors".
import { HOSTED_SECTOR_MAP_SIZES, isGalaxyStarIndex, isHostedSectorMapSize, isHostedSectorMapStyle, WORLD_HEIGHT, WORLD_WIDTH, type SectorBoard } from "@border-empires/shared";

import { isAllowedHostedSectorWsUrl } from "../client-hosted-sectors/client-hosted-sector-session.js";
import type { OpenSectorListItem } from "./client-sector-list.js";

/** The listing route's own cap: one request draws the whole map (owner decision 2026-11-30: 1,000 sectors). */
export const OPEN_SECTOR_LISTING_LIMIT = 1_000;
export const OPEN_SECTOR_LISTING_TIMEOUT_MS = 8_000;

const SECTOR_ID = /^[a-z0-9-]{1,64}$/;
const SEASON_ID_MAX = 100;
const STATUS_MAX = 32;

const count = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;

const fitsThisBuild = (mapSize: keyof typeof HOSTED_SECTOR_MAP_SIZES): boolean =>
  HOSTED_SECTOR_MAP_SIZES[mapSize].worldWidth === WORLD_WIDTH && HOSTED_SECTOR_MAP_SIZES[mapSize].worldHeight === WORLD_HEIGHT;

/** Same wording as "My sectors" (hostedSectorTitle): open sectors carry no host-written name. */
const openSectorTitle = (mapStyle: string, mapSize: string): string => `${mapStyle === "islands" ? "Islands" : "Continents"}, ${mapSize} map`;

const parseItem = (value: unknown, pageIsLocal: boolean): OpenSectorListItem | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const item = value as Record<string, unknown>;
  const { sectorId, wsUrl, mapSize, mapStyle, status, seasonId } = item;
  if (typeof sectorId !== "string" || !SECTOR_ID.test(sectorId)) return undefined;
  if (typeof wsUrl !== "string" || !isAllowedHostedSectorWsUrl(wsUrl, pageIsLocal, sectorId)) return undefined;
  if (!isHostedSectorMapSize(mapSize) || !isHostedSectorMapStyle(mapStyle) || !fitsThisBuild(mapSize)) return undefined;
  if (typeof status !== "string" || status.length > STATUS_MAX) return undefined;
  const houses = count(item.houses);
  const maxHouses = count(item.maxHouses);
  if (houses === undefined || maxHouses === undefined || typeof item.full !== "boolean" || typeof item.noLandingSite !== "boolean") return undefined;
  const aiHouses = count(item.aiHouses);
  const startedAt = count(item.startedAt);
  const leaderTiles = count(item.leaderTiles);
  const board: SectorBoard = {
    status,
    houses,
    maxHouses,
    full: item.full,
    noLandingSite: item.noLandingSite,
    ...(aiHouses !== undefined ? { aiHouses } : {}),
    ...(typeof seasonId === "string" && seasonId.length > 0 && seasonId.length <= SEASON_ID_MAX ? { seasonId } : {}),
    ...(startedAt !== undefined ? { startedAt } : {}),
    ...(leaderTiles !== undefined ? { leaderTiles } : {})
  };
  return { sectorId, title: openSectorTitle(mapStyle, mapSize), wsUrl, board, ...(isGalaxyStarIndex(item.starIndex) ? { starIndex: item.starIndex } : {}) };
};

/** The listing's open sectors this page can enter; anything malformed is dropped, never the whole list. */
export const parseOpenSectorListing = (body: unknown, pageIsLocal: boolean): OpenSectorListItem[] => {
  if (!body || typeof body !== "object") return [];
  const items = (body as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const parsed: OpenSectorListItem[] = [];
  for (const raw of items.slice(0, OPEN_SECTOR_LISTING_LIMIT)) {
    const item = parseItem(raw, pageIsLocal);
    if (!item || seen.has(item.sectorId)) continue;
    seen.add(item.sectorId);
    parsed.push(item);
  }
  return parsed;
};

export type OpenSectorListingDeps = {
  /** The main API origin (rallyApiOrigin of the gateway's socket), where /hosting/* is routed. */
  apiOrigin: string;
  pageIsLocal: boolean;
  fetchImpl?: typeof fetch;
};

/** Reads the listing; an unreachable or failing hosting service gives an empty list, so the rest of the map still shows. */
export const fetchOpenSectorListing = async (deps: OpenSectorListingDeps): Promise<OpenSectorListItem[]> => {
  const fetchImpl = deps.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  try {
    const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(OPEN_SECTOR_LISTING_TIMEOUT_MS) : undefined;
    const response = await fetchImpl(`${deps.apiOrigin}/hosting/listing?limit=${OPEN_SECTOR_LISTING_LIMIT}`, signal ? { signal } : undefined);
    if (!response.ok) return [];
    return parseOpenSectorListing(await response.json(), deps.pageIsLocal);
  } catch {
    return [];
  }
};
