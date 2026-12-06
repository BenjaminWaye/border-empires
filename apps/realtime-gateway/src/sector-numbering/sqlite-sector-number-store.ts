import type { DatabaseSync } from "node:sqlite";

import { withGatewaySqliteRetry } from "../sqlite-busy-retry.js";
import type { SectorNumberStore } from "./sector-number-store.js";

type Row = { contest_id: string; sector_number: number };

const SEEDED_KEY = "seeded";

/**
 * Every Sector Map read and galaxy read looks numbers up, so the table is read
 * once and then served from memory. This store is the table's only writer and
 * updates the copy on every insert. The copy holds one entry per contest and
 * is bounded by the table itself.
 */
export class SqliteSectorNumberStore implements SectorNumberStore {
  private cached: Map<string, number> | undefined;
  // Seeding happens once and is never undone, so once seen it is not read again.
  private seeded = false;

  constructor(private readonly db: DatabaseSync) {}

  async applySchema(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sector_numbers (
        contest_id TEXT PRIMARY KEY,
        sector_number INTEGER NOT NULL UNIQUE,
        assigned_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sector_numbering_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  async list(): Promise<ReadonlyMap<string, number>> {
    return new Map(this.all());
  }

  async isSeeded(): Promise<boolean> {
    if (!this.seeded) this.seeded = this.db.prepare(`SELECT 1 FROM sector_numbering_meta WHERE key = ?`).get(SEEDED_KEY) !== undefined;
    return this.seeded;
  }

  // Writes retry lock contention (the simulation shares the file) instead of failing a galaxy read.
  async seed(entries: ReadonlyArray<{ contestId: string; sectorNumber: number }>, at: number): Promise<void> {
    await withGatewaySqliteRetry(() => this.seedNow(entries, at));
  }

  private seedNow(entries: ReadonlyArray<{ contestId: string; sectorNumber: number }>, at: number): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (this.db.prepare(`SELECT 1 FROM sector_numbering_meta WHERE key = ?`).get(SEEDED_KEY) === undefined) {
        const insert = this.db.prepare(`INSERT INTO sector_numbers (contest_id, sector_number, assigned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`);
        for (const { contestId, sectorNumber } of entries) insert.run(contestId, sectorNumber, at);
        this.db.prepare(`INSERT INTO sector_numbering_meta (key, value) VALUES (?, ?)`).run(SEEDED_KEY, String(at));
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    } finally {
      this.cached = undefined;
    }
  }

  async assignNext(contestId: string, at: number): Promise<number> {
    const existing = this.all().get(contestId);
    if (existing !== undefined) return existing;
    // One statement: the next number is read and written together, so it can never be given twice.
    await withGatewaySqliteRetry(() => this.db
      .prepare(
        `INSERT INTO sector_numbers (contest_id, sector_number, assigned_at)
         SELECT ?, COALESCE(MAX(sector_number), 0) + 1, ? FROM sector_numbers WHERE true
         ON CONFLICT(contest_id) DO NOTHING`
      )
      .run(contestId, at));
    this.cached = undefined;
    const stored = this.all().get(contestId);
    if (stored === undefined) throw new Error(`sector number for ${contestId} was not stored`);
    return stored;
  }

  private all(): Map<string, number> {
    if (!this.cached) {
      const rows = this.db.prepare(`SELECT contest_id, sector_number FROM sector_numbers`).all() as Row[];
      this.cached = new Map(rows.map((row) => [row.contest_id, Number(row.sector_number)]));
    }
    return this.cached;
  }
}
