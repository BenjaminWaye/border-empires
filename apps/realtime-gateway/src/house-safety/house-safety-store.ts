import { HOUSE_BLOCKS_MAX_PER_HOUSE, type HouseReportReason } from "@border-empires/shared";

// Blocks and reports for House threads (house-safety.ts in shared). Unlike the threads themselves these are not
// scoped to a Sector Contest: a block holds until it is lifted, and a report stays until it is reviewed off the
// list or evicted by the cap. Account erasure deletes every row naming the account (scripts/account-deletion).
//
// Bounded directly (docs/agents/state-and-persistence-discipline.md): HOUSE_BLOCKS_MAX_PER_HOUSE blocks per House
// (refused past it) and MAX_HOUSE_REPORTS_TOTAL reports (oldest evicted). Every refusal and eviction is counted in
// houseSafetyDiagnostics, which the house thread service logs with its stats.

/** Reports kept for review; the oldest go first. Far above what a launch-sized player base files between reviews. */
export const MAX_HOUSE_REPORTS_TOTAL = 10_000;

export const houseSafetyDiagnostics = { blocksAdded: 0, blocksLifted: 0, blocksRefusedAtCap: 0, reportsFiled: 0, reportsDuplicate: 0, reportEvictions: 0 };

export type HouseReportInput = {
  reporterId: string;
  reportedPlayerId: string;
  reason: HouseReportReason;
  at: number;
  /** The reported thread entry, when one message was reported, and its text as it read then. */
  entryId?: number | undefined;
  entryText?: string | undefined;
  note?: string | undefined;
  reporterName?: string | undefined;
  reportedName?: string | undefined;
};

export type HouseReport = HouseReportInput & { id: number };

export type BlockResult = "blocked" | "unblocked" | "unchanged" | "at_cap";

export interface HouseSafetyStore {
  /** Blocks (or, with `blocked: false`, unblocks) `otherId` for `playerId`. */
  setBlocked(playerId: string, otherId: string, blocked: boolean, at: number): BlockResult;
  /** Whether `playerId` has blocked `otherId`. */
  hasBlocked(playerId: string, otherId: string): boolean;
  /** Every House `playerId` has blocked. */
  blockedBy(playerId: string): Set<string>;
  /** Files a report; `duplicate` when this reporter already reported the same entry (or House, with no entry). */
  addReport(report: HouseReportInput): { id: number; duplicate: boolean };
  /** Newest first. */
  listReports(limit: number): HouseReport[];
  blockCount(): number;
  reportCount(): number;
}

export class InMemoryHouseSafetyStore implements HouseSafetyStore {
  private readonly blocks = new Map<string, Map<string, number>>();
  private readonly reports: HouseReport[] = [];
  private nextReportId = 1;

  constructor(private readonly reportCap = MAX_HOUSE_REPORTS_TOTAL) {}

  setBlocked(playerId: string, otherId: string, blocked: boolean, at: number): BlockResult {
    const mine = this.blocks.get(playerId) ?? new Map<string, number>();
    if (!blocked) {
      if (!mine.delete(otherId)) return "unchanged";
      if (mine.size === 0) this.blocks.delete(playerId);
      houseSafetyDiagnostics.blocksLifted += 1;
      return "unblocked";
    }
    if (mine.has(otherId)) return "unchanged";
    if (mine.size >= HOUSE_BLOCKS_MAX_PER_HOUSE) {
      houseSafetyDiagnostics.blocksRefusedAtCap += 1;
      return "at_cap";
    }
    mine.set(otherId, at);
    this.blocks.set(playerId, mine);
    houseSafetyDiagnostics.blocksAdded += 1;
    return "blocked";
  }

  hasBlocked(playerId: string, otherId: string): boolean {
    return this.blocks.get(playerId)?.has(otherId) === true;
  }

  blockedBy(playerId: string): Set<string> {
    return new Set(this.blocks.get(playerId)?.keys() ?? []);
  }

  addReport(report: HouseReportInput): { id: number; duplicate: boolean } {
    const existing = this.reports.find((r) => r.reporterId === report.reporterId && r.reportedPlayerId === report.reportedPlayerId && r.entryId === report.entryId);
    if (existing) {
      houseSafetyDiagnostics.reportsDuplicate += 1;
      return { id: existing.id, duplicate: true };
    }
    const stored: HouseReport = { ...report, id: this.nextReportId++ };
    this.reports.push(stored);
    houseSafetyDiagnostics.reportsFiled += 1;
    while (this.reports.length > this.reportCap) {
      this.reports.shift();
      houseSafetyDiagnostics.reportEvictions += 1;
    }
    return { id: stored.id, duplicate: false };
  }

  listReports(limit: number): HouseReport[] {
    return this.reports.slice(-Math.max(0, limit)).reverse().map((report) => ({ ...report }));
  }

  blockCount(): number {
    let total = 0;
    for (const mine of this.blocks.values()) total += mine.size;
    return total;
  }

  reportCount(): number {
    return this.reports.length;
  }
}
