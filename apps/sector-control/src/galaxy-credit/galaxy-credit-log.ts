// Which open sectors' crownings the main gateway has accepted, since when a
// credit has been failing (so the owner is told once and not every pass), and
// which were given up because the sector's server can never answer.
// One row per open sector that ended: it grows with sectors sold, not with play.
import type { DatabaseSync } from "node:sqlite";

export type GalaxyCreditLog = {
  isCredited(sectorId: string): boolean;
  markCredited(sectorId: string, at: number): void;
  /** True when this failure starts a run (the owner is told then, not on every pass). */
  noteFailure(sectorId: string, at: number): boolean;
  /** The server has no crowning route: no credit will ever come, so nothing waits for it. */
  isGivenUp(sectorId: string): boolean;
  giveUp(sectorId: string, at: number): void;
};

export class SqliteGalaxyCreditLog implements GalaxyCreditLog {
  constructor(private readonly db: DatabaseSync) {}

  applySchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS hosted_galaxy_credits (
        sector_id TEXT PRIMARY KEY,
        credited_at INTEGER,
        failing_since INTEGER,
        given_up_at INTEGER
      );
    `);
  }

  isCredited(sectorId: string): boolean {
    const row = this.db.prepare("SELECT credited_at FROM hosted_galaxy_credits WHERE sector_id = ?").get(sectorId) as { credited_at: number | null } | undefined;
    return row?.credited_at !== undefined && row.credited_at !== null;
  }

  markCredited(sectorId: string, at: number): void {
    this.db.prepare(`INSERT INTO hosted_galaxy_credits (sector_id, credited_at, failing_since) VALUES (?, ?, NULL)
      ON CONFLICT(sector_id) DO UPDATE SET credited_at = excluded.credited_at, failing_since = NULL`).run(sectorId, at);
  }

  noteFailure(sectorId: string, at: number): boolean {
    const before = this.db.prepare("SELECT failing_since FROM hosted_galaxy_credits WHERE sector_id = ?").get(sectorId) as { failing_since: number | null } | undefined;
    if (before?.failing_since !== undefined && before.failing_since !== null) return false;
    this.db.prepare(`INSERT INTO hosted_galaxy_credits (sector_id, credited_at, failing_since) VALUES (?, NULL, ?)
      ON CONFLICT(sector_id) DO UPDATE SET failing_since = excluded.failing_since`).run(sectorId, at);
    return true;
  }

  isGivenUp(sectorId: string): boolean {
    const row = this.db.prepare("SELECT given_up_at FROM hosted_galaxy_credits WHERE sector_id = ?").get(sectorId) as { given_up_at: number | null } | undefined;
    return row?.given_up_at !== undefined && row.given_up_at !== null;
  }

  giveUp(sectorId: string, at: number): void {
    this.db.prepare(`INSERT INTO hosted_galaxy_credits (sector_id, credited_at, failing_since, given_up_at) VALUES (?, NULL, NULL, ?)
      ON CONFLICT(sector_id) DO UPDATE SET given_up_at = excluded.given_up_at`).run(sectorId, at);
  }
}
