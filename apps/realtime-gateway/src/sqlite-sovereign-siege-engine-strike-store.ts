import type { DatabaseSync } from "node:sqlite";

import {
  SOVEREIGN_SIEGE_ENGINE_STRIKE_RETENTION_MS,
  type SovereignSiegeEngineStrikeRecord,
  type SovereignSiegeEngineStrikeStore
} from "./sovereign-siege-engine-strike-store/sovereign-siege-engine-strike-store.js";

type Row = {
  strike_id: string;
  occurred_at: number;
  caster_name: string;
  target_x: number;
  target_y: number;
  town_name: string;
  population_tier: string;
  population_lost: number;
  target_owner_name: string;
  town_destroyed: number | null;
  towns_hit: number | null;
  towns_destroyed: number | null;
  structures_destroyed: number | null;
  caster_id: string | null;
  target_owner_id: string | null;
};

// Columns added after the table shipped (blast outcome, player ids): nullable, so strikes
// logged before them read back without the fields.
const ADDED_COLUMNS: ReadonlyArray<readonly [name: string, type: "INTEGER" | "TEXT"]> = [
  ["town_destroyed", "INTEGER"],
  ["towns_hit", "INTEGER"],
  ["towns_destroyed", "INTEGER"],
  ["structures_destroyed", "INTEGER"],
  ["caster_id", "TEXT"],
  ["target_owner_id", "TEXT"]
];

const toRecord = (row: Row): SovereignSiegeEngineStrikeRecord => ({
  strikeId: row.strike_id,
  occurredAt: row.occurred_at,
  casterName: row.caster_name,
  targetX: row.target_x,
  targetY: row.target_y,
  townName: row.town_name,
  populationTier: row.population_tier,
  populationLost: row.population_lost,
  targetOwnerName: row.target_owner_name,
  ...(row.town_destroyed === null ? {} : { townDestroyed: row.town_destroyed === 1 }),
  ...(row.towns_hit === null ? {} : { townsHit: row.towns_hit }),
  ...(row.towns_destroyed === null ? {} : { townsDestroyed: row.towns_destroyed }),
  ...(row.structures_destroyed === null ? {} : { structuresDestroyed: row.structures_destroyed }),
  ...(row.caster_id === null ? {} : { casterId: row.caster_id }),
  ...(row.target_owner_id === null ? {} : { targetOwnerId: row.target_owner_id })
});

const SELECT_COLUMNS =
  "strike_id, occurred_at, caster_name, target_x, target_y, town_name, population_tier, population_lost, target_owner_name, town_destroyed, towns_hit, towns_destroyed, structures_destroyed, caster_id, target_owner_id";

export class SqliteSovereignSiegeEngineStrikeStore implements SovereignSiegeEngineStrikeStore {
  constructor(private readonly db: DatabaseSync, private readonly now: () => number = () => Date.now()) {}

  async applySchema(): Promise<void> {
    this.renameLegacyTable();
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sovereign_siege_engine_strikes (
        strike_id TEXT PRIMARY KEY,
        occurred_at INTEGER NOT NULL,
        caster_name TEXT NOT NULL,
        target_x INTEGER NOT NULL,
        target_y INTEGER NOT NULL,
        town_name TEXT NOT NULL,
        population_tier TEXT NOT NULL,
        population_lost INTEGER NOT NULL,
        target_owner_name TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sovereign_siege_engine_strikes_occurred_at_idx ON sovereign_siege_engine_strikes(occurred_at);
    `);
    this.addOutcomeColumns();
  }

  private addOutcomeColumns(): void {
    const existing = new Set(
      (this.db.prepare("PRAGMA table_info(sovereign_siege_engine_strikes)").all() as Array<{ name: string }>).map((column) => column.name)
    );
    for (const [column, type] of ADDED_COLUMNS) {
      if (!existing.has(column)) this.db.exec(`ALTER TABLE sovereign_siege_engine_strikes ADD COLUMN ${column} ${type}`);
    }
  }

  // The table was created as world_engine_strikes before the structure id
  // rename; move existing history over instead of starting an empty table.
  private renameLegacyTable(): void {
    const tableExists = (name: string): boolean =>
      this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
    if (!tableExists("world_engine_strikes") || tableExists("sovereign_siege_engine_strikes")) return;
    this.db.exec(`
      ALTER TABLE world_engine_strikes RENAME TO sovereign_siege_engine_strikes;
      DROP INDEX IF EXISTS world_engine_strikes_occurred_at_idx;
    `);
  }

  async insert(record: SovereignSiegeEngineStrikeRecord): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO sovereign_siege_engine_strikes
           (strike_id, occurred_at, caster_name, target_x, target_y, town_name, population_tier, population_lost, target_owner_name,
            town_destroyed, towns_hit, towns_destroyed, structures_destroyed, caster_id, target_owner_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(strike_id) DO NOTHING`
      )
      .run(
        record.strikeId,
        record.occurredAt,
        record.casterName,
        record.targetX,
        record.targetY,
        record.townName,
        record.populationTier,
        record.populationLost,
        record.targetOwnerName,
        record.townDestroyed === undefined ? null : Number(record.townDestroyed),
        record.townsHit ?? null,
        record.townsDestroyed ?? null,
        record.structuresDestroyed ?? null,
        record.casterId ?? null,
        record.targetOwnerId ?? null
      );
    const cutoff = this.now() - SOVEREIGN_SIEGE_ENGINE_STRIKE_RETENTION_MS;
    this.db.prepare(`DELETE FROM sovereign_siege_engine_strikes WHERE occurred_at < ?`).run(cutoff);
  }

  async listSince(sinceMs: number): Promise<SovereignSiegeEngineStrikeRecord[]> {
    const rows = this.db
      .prepare(`SELECT ${SELECT_COLUMNS} FROM sovereign_siege_engine_strikes WHERE occurred_at >= ? ORDER BY occurred_at DESC`)
      .all(sinceMs) as Row[];
    return rows.map(toRecord);
  }
}
