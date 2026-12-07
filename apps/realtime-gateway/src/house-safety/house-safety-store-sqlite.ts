import type { DatabaseSync } from "node:sqlite";

import { HOUSE_BLOCKS_MAX_PER_HOUSE, HOUSE_REPORT_REASONS, type HouseReportReason } from "@border-empires/shared";
import {
  MAX_HOUSE_REPORTS_TOTAL,
  houseSafetyDiagnostics,
  type BlockResult,
  type HouseReport,
  type HouseReportInput,
  type HouseSafetyStore
} from "./house-safety-store.js";

// The SQLite house safety store, sharing the gateway database with the social store (created by
// SqliteGatewaySocialStore, but NOT cleared with it at a new contest: blocks and reports outlive a contest). Both
// tables are classified as personal in scripts/account-deletion/erase-account-data.mjs: every row naming an erased
// account is deleted, the reports against it included.

type ReportRow = {
  id: number; reporter_id: string; reported_player_id: string; reason: string; at: number;
  entry_id: number | null; entry_text: string | null; note: string | null; reporter_name: string | null; reported_name: string | null;
};

const REASONS: ReadonlySet<string> = new Set(HOUSE_REPORT_REASONS);

const reportFromRow = (row: ReportRow): HouseReport => ({
  id: Number(row.id),
  reporterId: row.reporter_id,
  reportedPlayerId: row.reported_player_id,
  reason: REASONS.has(row.reason) ? (row.reason as HouseReportReason) : "other",
  at: Number(row.at),
  ...(row.entry_id === null ? {} : { entryId: Number(row.entry_id) }),
  ...(row.entry_text ? { entryText: row.entry_text } : {}),
  ...(row.note ? { note: row.note } : {}),
  ...(row.reporter_name ? { reporterName: row.reporter_name } : {}),
  ...(row.reported_name ? { reportedName: row.reported_name } : {})
});

export class SqliteHouseSafetyStore implements HouseSafetyStore {
  constructor(private readonly db: DatabaseSync, private readonly reportCap = MAX_HOUSE_REPORTS_TOTAL) {
    db.exec(`CREATE TABLE IF NOT EXISTS social_house_blocks (
        player_id TEXT NOT NULL,
        blocked_player_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (player_id, blocked_player_id)
      );
      CREATE INDEX IF NOT EXISTS social_house_blocks_blocked_idx ON social_house_blocks (blocked_player_id);
      CREATE TABLE IF NOT EXISTS social_house_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reporter_id TEXT NOT NULL,
        reported_player_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        at INTEGER NOT NULL,
        entry_id INTEGER,
        entry_text TEXT,
        note TEXT,
        reporter_name TEXT,
        reported_name TEXT
      );
      CREATE INDEX IF NOT EXISTS social_house_reports_reporter_idx ON social_house_reports (reporter_id, reported_player_id);
      CREATE INDEX IF NOT EXISTS social_house_reports_reported_idx ON social_house_reports (reported_player_id);`);
  }

  setBlocked(playerId: string, otherId: string, blocked: boolean, at: number): BlockResult {
    if (!blocked) {
      const lifted = Number(this.db.prepare("DELETE FROM social_house_blocks WHERE player_id = ? AND blocked_player_id = ?").run(playerId, otherId).changes);
      if (lifted === 0) return "unchanged";
      houseSafetyDiagnostics.blocksLifted += 1;
      return "unblocked";
    }
    if (this.hasBlocked(playerId, otherId)) return "unchanged";
    const count = Number((this.db.prepare("SELECT COUNT(*) AS n FROM social_house_blocks WHERE player_id = ?").get(playerId) as { n: number }).n);
    if (count >= HOUSE_BLOCKS_MAX_PER_HOUSE) {
      houseSafetyDiagnostics.blocksRefusedAtCap += 1;
      return "at_cap";
    }
    this.db.prepare("INSERT INTO social_house_blocks (player_id, blocked_player_id, created_at) VALUES (?, ?, ?)").run(playerId, otherId, at);
    houseSafetyDiagnostics.blocksAdded += 1;
    return "blocked";
  }

  hasBlocked(playerId: string, otherId: string): boolean {
    return this.db.prepare("SELECT 1 FROM social_house_blocks WHERE player_id = ? AND blocked_player_id = ?").get(playerId, otherId) !== undefined;
  }

  blockedBy(playerId: string): Set<string> {
    const rows = this.db.prepare("SELECT blocked_player_id FROM social_house_blocks WHERE player_id = ?").all(playerId) as Array<{ blocked_player_id: string }>;
    return new Set(rows.map((row) => row.blocked_player_id));
  }

  addReport(report: HouseReportInput): { id: number; duplicate: boolean } {
    const existing = this.db
      .prepare("SELECT id FROM social_house_reports WHERE reporter_id = ? AND reported_player_id = ? AND entry_id IS ?")
      .get(report.reporterId, report.reportedPlayerId, report.entryId ?? null) as { id: number } | undefined;
    if (existing) {
      houseSafetyDiagnostics.reportsDuplicate += 1;
      return { id: Number(existing.id), duplicate: true };
    }
    const { lastInsertRowid } = this.db
      .prepare(`INSERT INTO social_house_reports (reporter_id, reported_player_id, reason, at, entry_id, entry_text, note, reporter_name, reported_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(report.reporterId, report.reportedPlayerId, report.reason, report.at, report.entryId ?? null, report.entryText ?? null,
        report.note ?? null, report.reporterName ?? null, report.reportedName ?? null);
    houseSafetyDiagnostics.reportsFiled += 1;
    houseSafetyDiagnostics.reportEvictions += Number(this.db
      .prepare("DELETE FROM social_house_reports WHERE id <= (SELECT id FROM social_house_reports ORDER BY id DESC LIMIT 1 OFFSET ?)")
      .run(this.reportCap).changes);
    return { id: Number(lastInsertRowid), duplicate: false };
  }

  listReports(limit: number): HouseReport[] {
    const rows = this.db
      .prepare(`SELECT id, reporter_id, reported_player_id, reason, at, entry_id, entry_text, note, reporter_name, reported_name
         FROM social_house_reports ORDER BY id DESC LIMIT ?`)
      .all(Math.max(0, limit)) as ReportRow[];
    return rows.map(reportFromRow);
  }

  blockCount(): number {
    return Number((this.db.prepare("SELECT COUNT(*) AS n FROM social_house_blocks").get() as { n: number }).n);
  }

  reportCount(): number {
    return Number((this.db.prepare("SELECT COUNT(*) AS n FROM social_house_reports").get() as { n: number }).n);
  }
}
