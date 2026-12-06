// A Sector Contest server's public `GET /sector/board`, as the Sector Map and
// the hosting service's sector listing read it (docs/sector-map-plan.md §4.1).
// One parser for both: the client reads the public sector's board directly,
// and the hosting service reads every open hosted sector's board and serves
// them together, so the client does not fetch thousands of boards itself.
import { isSectorNumber } from "./sector-identity.js";

export type SectorBoardStanding = { rank: number; name: string; score: number };

/** `houses` and `maxHouses` count player Houses (the join cap); `aiHouses` the AI Houses beside them, when the server reports it.
 * `seasonId`, `startedAt` (running contests only) and the top-5 `standings` feed the Sector Map's card (docs/sector-map-plan.md §4.1). */
export type SectorBoard = {
  status: string;
  houses: number;
  maxHouses: number;
  full: boolean;
  noLandingSite: boolean;
  aiHouses?: number;
  seasonId?: string;
  startedAt?: number;
  /** Tiles the largest House holds (running contests), for the card's difficulty line. */
  leaderTiles?: number;
  standings?: SectorBoardStanding[];
  /** The contest's Sector number (sector-identity.ts), when the server knows it. */
  sectorNumber?: number;
};

export const SECTOR_BOARD_STANDINGS = 5;
const MAX_HOUSE_NAME_LENGTH = 64;
const MAX_STATUS_LENGTH = 32;
const MAX_SEASON_ID_LENGTH = 100;

const finiteCount = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;

const parseStandings = (value: unknown): SectorBoardStanding[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const rows = value.flatMap((entry): SectorBoardStanding[] => {
    if (!entry || typeof entry !== "object") return [];
    const { rank, name, score } = entry as Record<string, unknown>;
    if (typeof rank !== "number" || !Number.isFinite(rank) || typeof name !== "string" || typeof score !== "number" || !Number.isFinite(score)) return [];
    return [{ rank, name: name.slice(0, MAX_HOUSE_NAME_LENGTH), score }];
  });
  return rows.sort((a, b) => a.rank - b.rank).slice(0, SECTOR_BOARD_STANDINGS);
};

export const parseSectorBoard = (body: unknown): SectorBoard | undefined => {
  if (!body || typeof body !== "object") return undefined;
  const { ok, status, houses, maxHouses, full, noLandingSite, aiHouses, seasonId, startedAt, leaderTiles, standings, sectorNumber } = body as Record<string, unknown>;
  const houseCount = finiteCount(houses);
  const houseCap = finiteCount(maxHouses);
  if (ok !== true || typeof status !== "string" || houseCount === undefined || houseCap === undefined || typeof full !== "boolean") return undefined;
  const parsedStandings = parseStandings(standings);
  const ai = finiteCount(aiHouses);
  const tiles = finiteCount(leaderTiles);
  return {
    status: status.slice(0, MAX_STATUS_LENGTH),
    houses: houseCount,
    maxHouses: houseCap,
    full,
    noLandingSite: noLandingSite === true,
    ...(ai !== undefined ? { aiHouses: ai } : {}),
    ...(typeof seasonId === "string" && seasonId ? { seasonId: seasonId.slice(0, MAX_SEASON_ID_LENGTH) } : {}),
    ...(typeof startedAt === "number" && Number.isFinite(startedAt) && startedAt > 0 ? { startedAt } : {}),
    ...(tiles !== undefined ? { leaderTiles: tiles } : {}),
    ...(parsedStandings ? { standings: parsedStandings } : {}),
    ...(isSectorNumber(sectorNumber) ? { sectorNumber } : {})
  };
};

/** Player House places still free: what "most open places" sorts by. Zero when the board says it is full. */
export const sectorBoardOpenPlaces = (board: SectorBoard): number =>
  board.full ? 0 : Math.max(0, board.maxHouses - board.houses);
