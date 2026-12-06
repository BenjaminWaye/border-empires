// Hands out Sector numbers on the main gateway (docs/game-mechanics.md "Sector
// numbers"). A contest gets its number when it starts (the Sector Map shows
// "Sector #043 · Imperial Sector") and keeps it when won, so the Sector a
// Duke holds in Space View carries the number players saw on the map and on
// Discord. A contest that ends without a winner keeps its number too, unused.
//
// The numbers shown before 2026-12-06 were ranks derived from the won
// contests (galaxy-sector-numbering.ts). The first time numbers are needed,
// those ranks are written to the store as they are, so none of them changes;
// every later number comes after the highest.
//
// Only the main gateway numbers Sectors: a hosted sector's server has its own
// archives and must not number from them.
import type { CurrentSeasonSummary, SeasonArchiveRow } from "@border-empires/sim-protocol";

import { buildSectorLabelIndex, byContestOrder, sectorIndexArchives } from "../galaxy-sector-numbering/galaxy-sector-numbering.js";
import type { SectorNumberStore } from "./sector-number-store.js";

export type SectorNumberingDeps = {
  store: SectorNumberStore;
  /** The galaxy's archives without numbers: the public contests' plus credited hosted sectors. */
  listArchives: () => Promise<SeasonArchiveRow[]>;
  getCurrentSeasonSummary: () => Promise<CurrentSeasonSummary>;
  now?: () => number;
  /** A read served without new numbers because numbering failed (the read itself still answers). */
  onNumberFailed?: (error: unknown) => void;
};

export type SectorNumbering = {
  /** Archives with `sectorNumber` set on every won contest (numbering a won one that has none). */
  withArchiveNumbers: (listArchives: () => Promise<SeasonArchiveRow[]>) => () => Promise<SeasonArchiveRow[]>;
  /**
   * The current season with its `sectorNumber`: given when a contest starts, or when it is won without one.
   * Every summary reader goes through this, so a numbering failure serves the summary without a number
   * (onNumberFailed) rather than failing the read.
   */
  withSummaryNumber: (getSummary: () => Promise<CurrentSeasonSummary>) => () => Promise<CurrentSeasonSummary>;
  /** The current season's number, numbering it if it has none yet (see withSummaryNumber). */
  numberForSummary: (summary: CurrentSeasonSummary) => Promise<number | undefined>;
};

type Numbered = { seasonId: string; winner?: unknown; defenseCampaignTargetSeasonId?: string | undefined };

// A Defense Campaign is fought over a Sector that already has a number.
const isFrontierWin = (season: Numbered): boolean => Boolean(season.winner) && !season.defenseCampaignTargetSeasonId;

export const createSectorNumbering = (deps: SectorNumberingDeps): SectorNumbering => {
  const now = deps.now ?? Date.now;
  // One step at a time: two readers must not seed twice or race for a number.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(step: () => Promise<T>): Promise<T> => {
    const run = queue.then(step, step);
    queue = run.catch(() => undefined);
    return run;
  };

  const ensureSeeded = async (): Promise<void> => {
    if (await deps.store.isSeeded()) return;
    const [archives, current] = await Promise.all([deps.listArchives(), deps.getCurrentSeasonSummary()]);
    const labels = buildSectorLabelIndex(sectorIndexArchives(archives, current));
    const entries = [...labels].flatMap(([contestId, label]) => (label.campaign.kind === "FRONTIER" ? [{ contestId, sectorNumber: label.sectorNumber }] : []));
    await deps.store.seed(entries, now());
  };

  const numbersFor = (contests: readonly Numbered[], shouldAssign: (contest: Numbered) => boolean): Promise<ReadonlyMap<string, number>> =>
    serial(async () => {
      await ensureSeeded();
      const stored = await deps.store.list();
      const missing = contests.filter((contest) => !stored.has(contest.seasonId) && shouldAssign(contest));
      if (missing.length === 0) return stored;
      const numbers = new Map(stored);
      for (const contest of missing) numbers.set(contest.seasonId, await deps.store.assignNext(contest.seasonId, now()));
      return numbers;
    });

  const numberForSummary = async (summary: CurrentSeasonSummary): Promise<number | undefined> => {
    const contest = { seasonId: summary.seasonId, winner: summary.seasonWinner, defenseCampaignTargetSeasonId: summary.defenseCampaignTargetSeasonId };
    // A running or upcoming contest is numbered at once; an ended one only if it was won.
    const numbers = await numbersFor([contest], (season) => (summary.status === "ended" ? isFrontierWin(season) : !season.defenseCampaignTargetSeasonId));
    return numbers.get(summary.seasonId);
  };

  return {
    withArchiveNumbers: (listArchives) => async () => {
      const archives = await listArchives();
      let numbers: ReadonlyMap<string, number>;
      try {
        // Contest order, so wins numbered together get their numbers in the order they were fought.
        numbers = await numbersFor(sectorIndexArchives(archives, undefined).sort(byContestOrder), isFrontierWin);
      } catch (error) {
        // Never fail a galaxy read (Holdings, the Cycle tick) over numbering: serve the numbers already stored.
        deps.onNumberFailed?.(error);
        numbers = await deps.store.list().catch(() => new Map<string, number>());
      }
      return archives.map((archive) => {
        const sectorNumber = numbers.get(archive.seasonId);
        return sectorNumber === undefined ? archive : { ...archive, sectorNumber };
      });
    },
    withSummaryNumber: (getSummary) => async () => {
      const summary = await getSummary();
      let sectorNumber: number | undefined;
      try {
        sectorNumber = await numberForSummary(summary);
      } catch (error) {
        deps.onNumberFailed?.(error);
      }
      return sectorNumber === undefined ? summary : { ...summary, sectorNumber };
    },
    numberForSummary
  };
};
