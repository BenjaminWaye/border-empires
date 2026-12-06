// Sector numbers as the main gateway hands them out (docs/game-mechanics.md
// "Sector numbers"). One row per Sector Contest, keyed by its galaxy season
// id (a public contest's seasonId, or `hosted-<sectorId>`), so the table grows
// with contests, never with play. A number is never given twice and never
// changes once given.

export type SectorNumberStore = {
  /** Every stored number, by contest id. */
  list: () => Promise<ReadonlyMap<string, number>>;
  /** Whether the numbers shown before storage have been written (seed). */
  isSeeded: () => Promise<boolean>;
  /** Writes those numbers and marks the store seeded, once; later calls do nothing. */
  seed: (entries: ReadonlyArray<{ contestId: string; sectorNumber: number }>, at: number) => Promise<void>;
  /** The contest's number: its stored one, or the next free number, stored now. */
  assignNext: (contestId: string, at: number) => Promise<number>;
};

export class InMemorySectorNumberStore implements SectorNumberStore {
  private readonly byContest = new Map<string, number>();
  private seeded = false;

  async list(): Promise<ReadonlyMap<string, number>> {
    return new Map(this.byContest);
  }

  async isSeeded(): Promise<boolean> {
    return this.seeded;
  }

  async seed(entries: ReadonlyArray<{ contestId: string; sectorNumber: number }>): Promise<void> {
    if (this.seeded) return;
    for (const { contestId, sectorNumber } of entries) if (!this.byContest.has(contestId)) this.byContest.set(contestId, sectorNumber);
    this.seeded = true;
  }

  async assignNext(contestId: string): Promise<number> {
    const existing = this.byContest.get(contestId);
    if (existing !== undefined) return existing;
    const next = Math.max(0, ...this.byContest.values()) + 1;
    this.byContest.set(contestId, next);
    return next;
  }
}
