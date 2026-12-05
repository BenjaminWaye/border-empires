import type { DatabaseSync } from "node:sqlite";

import { parseHostedGalaxyCrowning } from "@border-empires/shared";

import { hostedGalaxyCreditCounters } from "./hosted-galaxy-credit/hosted-galaxy-credit-counters.js";
import { byCreditOrder, type HostedGalaxyCrowningStore, type StoredHostedCrowning } from "./hosted-galaxy-credit/hosted-galaxy-crowning-store.js";

type Row = { sector_id: string; crowning_json: string; after_season_sequence: number; received_at: number };

/** A row that is not valid JSON, or no longer a crowning: it is skipped, never half-credited. */
export type HostedCrowningRowSkipped = (sectorId: string) => void;

const parseRow = (row: Row): StoredHostedCrowning | undefined => {
  let raw: unknown;
  try {
    raw = JSON.parse(row.crowning_json);
  } catch {
    return undefined;
  }
  const crowning = parseHostedGalaxyCrowning(raw);
  return crowning ? { crowning, afterSeasonSequence: row.after_season_sequence, receivedAt: row.received_at } : undefined;
};

/**
 * Every galaxy read (each login's Duke check, every galaxy tick) lists these
 * rows, so they are read and validated once and then served from memory.
 * This store is the table's only writer and drops the copy on every insert.
 * The copy holds one entry per credited sector: it grows with sectors sold,
 * never with play, and is bounded by the table itself.
 */
export class SqliteHostedGalaxyCrowningStore implements HostedGalaxyCrowningStore {
  private cached: StoredHostedCrowning[] | undefined;

  constructor(
    private readonly db: DatabaseSync,
    private readonly onRowSkipped: HostedCrowningRowSkipped = () => {}
  ) {}

  async applySchema(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS hosted_galaxy_crownings (
        sector_id TEXT PRIMARY KEY,
        crowning_json TEXT NOT NULL,
        after_season_sequence INTEGER NOT NULL,
        received_at INTEGER NOT NULL
      );
    `);
  }

  async record(entry: StoredHostedCrowning): Promise<boolean> {
    const result = this.db
      .prepare(`INSERT INTO hosted_galaxy_crownings (sector_id, crowning_json, after_season_sequence, received_at) VALUES (?, ?, ?, ?) ON CONFLICT(sector_id) DO NOTHING`)
      .run(entry.crowning.sectorId, JSON.stringify(entry.crowning), entry.afterSeasonSequence, entry.receivedAt);
    const inserted = Number(result.changes) === 1;
    if (inserted) this.cached = undefined;
    return inserted;
  }

  /** A copy each time: a caller sorting or filtering it must not change what the next caller reads. */
  async list(): Promise<StoredHostedCrowning[]> {
    if (!this.cached) this.cached = this.readAll();
    return [...this.cached];
  }

  private readAll(): StoredHostedCrowning[] {
    // rowid breaks a receivedAt tie in the order the credits were written.
    const rows = this.db.prepare(`SELECT sector_id, crowning_json, after_season_sequence, received_at FROM hosted_galaxy_crownings ORDER BY received_at, rowid`).all() as Row[];
    const entries: StoredHostedCrowning[] = [];
    for (const row of rows) {
      const entry = parseRow(row);
      if (entry) {
        entries.push(entry);
        continue;
      }
      // Counted here, at the guard, so every skip shows on /metrics whoever wired the store.
      hostedGalaxyCreditCounters.increment("row_skipped");
      this.onRowSkipped(row.sector_id);
    }
    return entries.sort(byCreditOrder);
  }
}
