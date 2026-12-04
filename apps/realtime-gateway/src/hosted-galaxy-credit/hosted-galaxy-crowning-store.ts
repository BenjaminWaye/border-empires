// Open hosted sectors' crownings, as the hosting service credited them to the
// galaxy (docs/sector-map-plan.md §8). One row per sector (each runs a single
// contest), so the table grows with sectors sold, never with play; a second
// credit for the same sector is ignored, which makes the hosting service's
// retries safe.
import type { HostedGalaxyCrowning } from "@border-empires/shared";

export type StoredHostedCrowning = {
  crowning: HostedGalaxyCrowning;
  /**
   * The last public contest that had ended when this credit arrived. Sector
   * numbers are ranks in contest order (galaxy-sector-numbering.ts); a hosted
   * Sector ranks after this contest and before the next, so its number never
   * changes once given and no public Sector's number moves either.
   */
  afterSeasonSequence: number;
  receivedAt: number;
};

/**
 * The order credits were recorded in. Sector numbers among hosted sectors
 * that follow the same public contest come from this order, so a credit that
 * arrives later never takes a number already shown.
 */
export const byCreditOrder = (a: StoredHostedCrowning, b: StoredHostedCrowning): number => a.receivedAt - b.receivedAt;

export type HostedGalaxyCrowningStore = {
  /** False when the sector was already credited: the first credit stands. */
  record: (entry: StoredHostedCrowning) => Promise<boolean>;
  /** In credit order (byCreditOrder). */
  list: () => Promise<StoredHostedCrowning[]>;
};

export class InMemoryHostedGalaxyCrowningStore implements HostedGalaxyCrowningStore {
  private readonly bySector = new Map<string, StoredHostedCrowning>();

  async record(entry: StoredHostedCrowning): Promise<boolean> {
    if (this.bySector.has(entry.crowning.sectorId)) return false;
    this.bySector.set(entry.crowning.sectorId, entry);
    return true;
  }

  async list(): Promise<StoredHostedCrowning[]> {
    // A stable sort over insertion order: a receivedAt tie stays in the order written.
    return [...this.bySector.values()].sort(byCreditOrder);
  }
}
