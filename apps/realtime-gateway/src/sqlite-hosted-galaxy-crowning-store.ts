import type { DatabaseSync } from "node:sqlite";

import { parseHostedGalaxyCrowning } from "@border-empires/shared";

import type { HostedGalaxyCrowningStore, StoredHostedCrowning } from "./hosted-galaxy-credit/hosted-galaxy-crowning-store.js";

type Row = { crowning_json: string; after_season_sequence: number; received_at: number };

export class SqliteHostedGalaxyCrowningStore implements HostedGalaxyCrowningStore {
  constructor(private readonly db: DatabaseSync) {}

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
    return Number(result.changes) === 1;
  }

  async list(): Promise<StoredHostedCrowning[]> {
    const rows = this.db.prepare(`SELECT crowning_json, after_season_sequence, received_at FROM hosted_galaxy_crownings ORDER BY received_at`).all() as Row[];
    const entries: StoredHostedCrowning[] = [];
    for (const row of rows) {
      // Only parsed rows were ever written; a row that no longer parses is skipped, never half-credited.
      const crowning = parseHostedGalaxyCrowning(JSON.parse(row.crowning_json));
      if (crowning) entries.push({ crowning, afterSeasonSequence: row.after_season_sequence, receivedAt: row.received_at });
    }
    return entries;
  }
}
