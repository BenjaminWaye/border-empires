import type { DatabaseSync } from "node:sqlite";

import { HOUSE_THREAD_ENTRY_KINDS, HOUSE_THREAD_MAX_ENTRIES, HOUSE_THREAD_OFFER_KINDS, type HouseThreadEntry, type HouseThreadEntryKind, type HouseThreadOfferKind } from "@border-empires/shared";
import {
  MAX_HOUSE_THREAD_ENTRIES_TOTAL,
  houseThreadDiagnostics,
  orderedHousePair,
  type HouseThreadAppend,
  type HouseThreadStore
} from "./house-thread-store.js";

// The SQLite house thread store, sharing the gateway database with the social store (it is created by and
// cleared with SqliteGatewaySocialStore). Both tables are classified as personal in
// scripts/account-deletion/erase-account-data.mjs: every row naming an erased account is deleted.

type EntryRow = { id: number; from_player_id: string; at: number; kind: string; offer: string | null; text: string | null };

const OFFER_KINDS: ReadonlySet<string> = new Set(HOUSE_THREAD_OFFER_KINDS);
const ENTRY_KINDS: ReadonlySet<string> = new Set(HOUSE_THREAD_ENTRY_KINDS);

const entryFromRow = (row: EntryRow): HouseThreadEntry => ({
  id: Number(row.id),
  fromPlayerId: row.from_player_id,
  at: Number(row.at),
  kind: ENTRY_KINDS.has(row.kind) ? (row.kind as HouseThreadEntryKind) : "message",
  ...(row.text ? { text: row.text } : {}),
  ...(row.offer && OFFER_KINDS.has(row.offer) ? { offer: row.offer as HouseThreadOfferKind } : {})
});

export class SqliteHouseThreadStore implements HouseThreadStore {
  onAppended?: ((entry: HouseThreadEntry, toPlayerId: string) => void) | undefined;

  constructor(private readonly db: DatabaseSync, private readonly totalCap = MAX_HOUSE_THREAD_ENTRIES_TOTAL) {
    db.exec(`CREATE TABLE IF NOT EXISTS social_house_thread_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_a_id TEXT NOT NULL,
        player_b_id TEXT NOT NULL,
        from_player_id TEXT NOT NULL,
        at INTEGER NOT NULL,
        kind TEXT NOT NULL,
        offer TEXT,
        text TEXT
      );
      CREATE INDEX IF NOT EXISTS social_house_thread_entries_pair_idx ON social_house_thread_entries (player_a_id, player_b_id, id);
      CREATE INDEX IF NOT EXISTS social_house_thread_entries_b_idx ON social_house_thread_entries (player_b_id);
      CREATE TABLE IF NOT EXISTS social_house_thread_reads (
        player_id TEXT NOT NULL,
        other_player_id TEXT NOT NULL,
        last_read_id INTEGER NOT NULL,
        PRIMARY KEY (player_id, other_player_id)
      );`);
  }

  append(append: HouseThreadAppend): HouseThreadEntry {
    const [a, b] = orderedHousePair(append.fromPlayerId, append.toPlayerId);
    const { lastInsertRowid } = this.db
      .prepare("INSERT INTO social_house_thread_entries (player_a_id, player_b_id, from_player_id, at, kind, offer, text) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(a, b, append.fromPlayerId, append.at, append.kind, append.offer ?? null, append.text ?? null);
    houseThreadDiagnostics.pairEvictions += Number(this.db
      .prepare(`DELETE FROM social_house_thread_entries WHERE player_a_id = ? AND player_b_id = ? AND id <= (
          SELECT id FROM social_house_thread_entries WHERE player_a_id = ? AND player_b_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?)`)
      .run(a, b, a, b, HOUSE_THREAD_MAX_ENTRIES).changes);
    houseThreadDiagnostics.totalEvictions += Number(this.db
      .prepare("DELETE FROM social_house_thread_entries WHERE id <= (SELECT id FROM social_house_thread_entries ORDER BY id DESC LIMIT 1 OFFSET ?)")
      .run(this.totalCap).changes);
    const entry: HouseThreadEntry = {
      id: Number(lastInsertRowid),
      fromPlayerId: append.fromPlayerId,
      at: append.at,
      kind: append.kind,
      ...(append.text ? { text: append.text } : {}),
      ...(append.offer ? { offer: append.offer } : {})
    };
    this.onAppended?.(entry, append.toPlayerId);
    return entry;
  }

  list(playerId: string, otherPlayerId: string): HouseThreadEntry[] {
    const [a, b] = orderedHousePair(playerId, otherPlayerId);
    const rows = this.db
      .prepare("SELECT id, from_player_id, at, kind, offer, text FROM social_house_thread_entries WHERE player_a_id = ? AND player_b_id = ? ORDER BY id DESC LIMIT ?")
      .all(a, b, HOUSE_THREAD_MAX_ENTRIES) as EntryRow[];
    return rows.reverse().map(entryFromRow);
  }

  markRead(playerId: string, otherPlayerId: string): void {
    const [a, b] = orderedHousePair(playerId, otherPlayerId);
    const last = this.db
      .prepare("SELECT MAX(id) AS id FROM social_house_thread_entries WHERE player_a_id = ? AND player_b_id = ?")
      .get(a, b) as { id: number | null } | undefined;
    if (last?.id === null || last?.id === undefined) return;
    this.db
      .prepare(`INSERT INTO social_house_thread_reads (player_id, other_player_id, last_read_id) VALUES (?, ?, ?)
         ON CONFLICT(player_id, other_player_id) DO UPDATE SET last_read_id = excluded.last_read_id`)
      .run(playerId, otherPlayerId, last.id);
  }

  unreadCounts(playerId: string): Map<string, number> {
    const rows = this.db
      .prepare(`SELECT e.other AS other, COUNT(*) AS n FROM (
          SELECT id, kind, from_player_id, CASE WHEN player_a_id = ? THEN player_b_id ELSE player_a_id END AS other
          FROM social_house_thread_entries WHERE player_a_id = ? OR player_b_id = ?) e
        LEFT JOIN social_house_thread_reads r ON r.player_id = ? AND r.other_player_id = e.other
        WHERE e.kind = 'message' AND e.from_player_id <> ? AND e.id > COALESCE(r.last_read_id, 0)
        GROUP BY e.other`)
      .all(playerId, playerId, playerId, playerId, playerId) as Array<{ other: string; n: number }>;
    return new Map(rows.map((row) => [row.other, Number(row.n)]));
  }

  pruneReadMarkers(): number {
    const pruned = Number(this.db
      .prepare(`DELETE FROM social_house_thread_reads WHERE NOT EXISTS (
          SELECT 1 FROM social_house_thread_entries e
          WHERE (e.player_a_id = social_house_thread_reads.player_id AND e.player_b_id = social_house_thread_reads.other_player_id)
             OR (e.player_b_id = social_house_thread_reads.player_id AND e.player_a_id = social_house_thread_reads.other_player_id))`)
      .run().changes);
    houseThreadDiagnostics.readMarkersPruned += pruned;
    return pruned;
  }

  entryCount(): number {
    return Number((this.db.prepare("SELECT COUNT(*) AS n FROM social_house_thread_entries").get() as { n: number }).n);
  }

  clear(): void {
    this.db.exec("DELETE FROM social_house_thread_entries; DELETE FROM social_house_thread_reads;");
  }
}
