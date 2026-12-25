import type { DatabaseSync } from "node:sqlite";
import { MAX_SCORCH_MARKS, SCORCH_MARK_LIFETIME_MS, parseScorchMarkSource, type ScorchMark } from "@border-empires/shared";
import type { ScorchMarkStore, ScorchMarkStoreOptions } from "./scorch-mark-store.js";

// Durable twin of InMemoryScorchMarkStore, so scorch marks survive a gateway
// restart or deploy within their 24 h lifetime. Same bounds: one row per
// tile, burns older than the lifetime deleted on every write, and at most
// MAX_SCORCH_MARKS rows kept (oldest burns first out). Worldbreaker craters
// ('crater' rows) stay for the season: only clear() removes them.

type Row = { x: number; y: number; occurred_at: number; source: string };

export class SqliteScorchMarkStore implements ScorchMarkStore {
  private readonly now: () => number;
  private readonly maxMarks: number;
  private readonly onEvicted: (count: number) => void;

  constructor(private readonly db: DatabaseSync, options: ScorchMarkStoreOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.maxMarks = options.maxMarks ?? MAX_SCORCH_MARKS;
    this.onEvicted = options.onEvicted ?? (() => {});
  }

  async applySchema(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS scorch_marks (
        x INTEGER NOT NULL,
        y INTEGER NOT NULL,
        occurred_at INTEGER NOT NULL,
        source TEXT NOT NULL,
        PRIMARY KEY (x, y)
      );
      CREATE INDEX IF NOT EXISTS scorch_marks_occurred_at_idx ON scorch_marks(occurred_at);
    `);
  }

  async insert(marks: readonly ScorchMark[]): Promise<void> {
    const upsert = this.db.prepare(
      `INSERT INTO scorch_marks (x, y, occurred_at, source) VALUES (?, ?, ?, ?)
       ON CONFLICT(x, y) DO UPDATE SET occurred_at = excluded.occurred_at, source = excluded.source
       WHERE excluded.occurred_at > scorch_marks.occurred_at AND (scorch_marks.source != 'crater' OR excluded.source = 'crater')`
    );
    for (const mark of marks) upsert.run(mark.x, mark.y, mark.occurredAt, mark.source);
    this.prune();
  }

  async listLive(): Promise<ScorchMark[]> {
    const cutoff = this.now() - SCORCH_MARK_LIFETIME_MS;
    const rows = this.db.prepare(`SELECT x, y, occurred_at, source FROM scorch_marks WHERE occurred_at >= ? OR source = 'crater' ORDER BY occurred_at ASC`).all(cutoff) as Row[];
    return rows.map((row) => ({ x: row.x, y: row.y, occurredAt: row.occurred_at, source: parseScorchMarkSource(row.source) }));
  }

  async clear(): Promise<void> {
    this.db.exec(`DELETE FROM scorch_marks`);
  }

  private prune(): void {
    this.db.prepare(`DELETE FROM scorch_marks WHERE occurred_at < ? AND source != 'crater'`).run(this.now() - SCORCH_MARK_LIFETIME_MS);
    const { total } = this.db.prepare(`SELECT COUNT(*) AS total FROM scorch_marks`).get() as { total: number };
    const excess = total - this.maxMarks;
    if (excess <= 0) return;
    const result = this.db
      .prepare(`DELETE FROM scorch_marks WHERE rowid IN (SELECT rowid FROM scorch_marks WHERE source != 'crater' ORDER BY occurred_at ASC LIMIT ?)`)
      .run(excess);
    const evicted = Number(result.changes);
    if (evicted > 0) this.onEvicted(evicted);
  }
}
