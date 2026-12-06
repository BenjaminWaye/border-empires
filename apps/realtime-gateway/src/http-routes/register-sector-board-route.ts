// GET /sector/board: what the join screen's Sector board shows before a
// player commits to the current Sector Contest -- how many Houses hold it,
// the cap, whether it is full, and how many are waiting for the next one,
// plus the contest's start time and top-5 standings for the Sector Map's
// sector card (docs/sector-map-plan.md §4.1). Public and unauthenticated like /hq/summary: every value here is already
// visible to anyone on the leaderboard or the full-Sector screen.
import type { FastifyInstance } from "fastify";

import type { SectorWaitlistStore } from "../sector-waitlist-store/sector-waitlist-store.js";

/** One row of a sector's Current Standings, as the Sector Map card shows it: no player ids. */
export type SectorBoardStanding = { rank: number; name: string; score: number };

export type SectorOccupancy = {
  seasonId: string;
  status: string;
  playerIds: readonly string[];
  /** From the simulation's landing-site probe (active seasons only). false = no viable landing
   * site, so the sector is full even with House places left (GDD §6, owner decision 2026-11-27). */
  landingSiteAvailable?: boolean;
  /** When the contest started; the client derives its day and the landing manpower from it. */
  startedAt?: number;
  /** Tiles the largest House holds: the Sector Map card's difficulty uses it, as the join card does. */
  leaderTiles?: number;
  /** The overall leaderboard, best first or not; the route keeps the top SECTOR_BOARD_STANDINGS. */
  standings?: readonly SectorBoardStanding[];
  /** The contest's Sector number (main gateway only, sector-numbering/). */
  sectorNumber?: number;
};

/** How many Current Standings rows the board carries (docs/sector-map-plan.md §4.1). */
export const SECTOR_BOARD_STANDINGS = 5;

export type SectorBoardRouteDeps = {
  store: Pick<SectorWaitlistStore, "count">;
  getOccupancy: () => Promise<SectorOccupancy>;
  /** SIMULATION_MAX_SEASON_PLAYERS as the simulation enforces it; 0 = no cap. */
  maxHouses: () => number;
};

export type SectorBoardReply =
  | {
      ok: true;
      seasonId: string;
      status: string;
      houses: number;
      maxHouses: number;
      aiHouses: number;
      full: boolean;
      noLandingSite: boolean;
      waitingCount: number;
      startedAt?: number;
      leaderTiles?: number;
      standings: SectorBoardStanding[];
      sectorNumber?: number;
    }
  | { ok: false; error: string };

// The join cap counts human players only (season-join-capacity.ts), so AI
// empires ("ai-<n>", as worldgen names them) and the barbarian faction
// ("barbarian", "barbarian-<n>") are left out here too. This is an estimate:
// the leaderboard lists only empires that hold land, while the cap also
// counts landless or eliminated humans still on record, so the board reads
// low -- more so late in a contest -- and never high. The join itself stays
// authoritative: a refused join opens the next-Sector waitlist.
const AI_ID = /^ai-\d+$/;
const BARBARIAN_ID = /^barbarian(-\d+)?$/;
const isHumanHouse = (playerId: string): boolean => !AI_ID.test(playerId) && !BARBARIAN_ID.test(playerId);

export const topStandings = (standings: readonly SectorBoardStanding[] | undefined): SectorBoardStanding[] =>
  [...(standings ?? [])]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, SECTOR_BOARD_STANDINGS)
    .map(({ rank, name, score }) => ({ rank, name, score }));

export const countHumanHouses = (playerIds: readonly string[]): number => playerIds.filter(isHumanHouse).length;

// AI Houses hold land beside the humans and Diplomacy lists them, so the board
// reports them too: the join card said "3 of 50 Houses" while Diplomacy listed
// 23 not met (first-15 playtest 2026-11-28). They take no House place.
export const countAiHouses = (playerIds: readonly string[]): number => playerIds.filter((id) => AI_ID.test(id)).length;

export const registerSectorBoardRoute = (app: FastifyInstance, deps: SectorBoardRouteDeps): void => {
  app.get("/sector/board", async (_request, reply): Promise<SectorBoardReply> => {
    let occupancy: SectorOccupancy;
    let waitingCount: number;
    try {
      occupancy = await deps.getOccupancy();
      waitingCount = await deps.store.count(occupancy.seasonId);
    } catch {
      reply.code(503);
      return { ok: false, error: "season unavailable" };
    }
    const houses = countHumanHouses(occupancy.playerIds);
    const maxHouses = Math.max(0, deps.maxHouses());
    const noLandingSite = occupancy.landingSiteAvailable === false;
    return {
      ok: true,
      seasonId: occupancy.seasonId,
      status: occupancy.status,
      houses,
      maxHouses,
      aiHouses: countAiHouses(occupancy.playerIds),
      full: (maxHouses > 0 && houses >= maxHouses) || noLandingSite,
      noLandingSite,
      waitingCount,
      ...(occupancy.status === "active" && typeof occupancy.startedAt === "number" && occupancy.startedAt > 0 ? { startedAt: occupancy.startedAt } : {}),
      ...(occupancy.status === "active" && typeof occupancy.leaderTiles === "number" && Number.isFinite(occupancy.leaderTiles) ? { leaderTiles: occupancy.leaderTiles } : {}),
      standings: topStandings(occupancy.standings),
      ...(occupancy.sectorNumber !== undefined ? { sectorNumber: occupancy.sectorNumber } : {})
    };
  });
};
