import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { IDENTITY_FREE_TABLES, PERSONAL_TABLES, SHARED_TABLES, anonymizeJson, eraseAccountData } from "./erase-account-data.mjs";
import { restoreDeletedAccounts, saveDeletionLedger } from "./deletion-ledger.mjs";

const fixture = () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE account_deletion_requests(uid_hash TEXT PRIMARY KEY, request_id TEXT, auth_uid TEXT, player_id TEXT, requested_at INTEGER, status TEXT, completed_at INTEGER);
    INSERT INTO account_deletion_requests VALUES('hash', 'receipt', 'auth-user-1', 'p1', 1, 'pending', NULL);
    CREATE TABLE auth_identity_bindings(auth_uid TEXT PRIMARY KEY, player_id TEXT, auth_email TEXT);
    INSERT INTO auth_identity_bindings VALUES('auth-user-1', 'p1', 'removed@example.invalid'), ('auth-linked-1', 'p1', NULL), ('auth-user-2', 'p10', 'kept@example.invalid');
    CREATE TABLE player_profiles(player_id TEXT PRIMARY KEY, display_name TEXT, country_flag TEXT);
    INSERT INTO player_profiles VALUES('p1', 'Private name', 'SE'), ('p10', 'Other player', 'FI');
    CREATE TABLE social_players(player_id TEXT PRIMARY KEY, name TEXT);
    INSERT INTO social_players VALUES('p1', 'Private name'), ('p10', 'Other player');
    CREATE TABLE commands(command_id TEXT PRIMARY KEY, player_id TEXT, payload_json TEXT);
    INSERT INTO commands VALUES('c1', 'p1', '{}'), ('c2', 'p10', '{}');
    CREATE TABLE command_results(command_id TEXT PRIMARY KEY REFERENCES commands(command_id) ON DELETE CASCADE, status TEXT);
    INSERT INTO command_results VALUES('c1', 'QUEUED'), ('c2', 'QUEUED');
    CREATE TABLE world_snapshots(snapshot_payload TEXT);
    CREATE TABLE world_events(player_id TEXT, event_payload TEXT);
    CREATE TABLE social_alliances(player_a_id TEXT, player_b_id TEXT);
    INSERT INTO social_alliances VALUES('p1', 'p10');
    CREATE TABLE galaxy_planets(owner_auth_uid TEXT, planet_name TEXT);
    INSERT INTO galaxy_planets VALUES('auth-user-1', 'Private home'), ('auth-user-2', 'Other home');`);
  const snapshot = { initialState: {
    players: [{ id: "p1", name: "Private name", gold: 12 }, { id: "p10", name: "Other player", gold: 22 }],
    tiles: [{ ownerId: "p1", x: 1, y: 2 }, { ownerId: "p10", x: 2, y: 2 }]
  }, frontier: [["p1", { playerName: "Private name", targetId: "p10" }]] };
  db.prepare("INSERT INTO world_snapshots VALUES(?)").run(JSON.stringify(snapshot));
  db.prepare("UPDATE account_deletion_requests SET uid_hash = ?").run(createHash("sha256").update("auth-user-1").digest("hex"));
  db.prepare("INSERT INTO world_events VALUES(?, ?)").run("p1", JSON.stringify({ playerId: "p1", payloadJson: JSON.stringify({ displayName: "Private name" }) }));
  return { db, snapshot };
};

test("erases identity/profile/queued commands, anonymises recovery data consistently and preserves neighbours", () => {
  const { db } = fixture();
  try {
    const result = eraseAccountData(db, "receipt", { apply: true, now: 50 });
    assert.equal(result.completed, true);
    assert.deepEqual(db.prepare("SELECT * FROM player_profiles").all().map((row) => ({ ...row })), [{ player_id: "p10", display_name: "Other player", country_flag: "FI" }]);
    assert.equal(db.prepare("SELECT count(*) AS n FROM auth_identity_bindings").get().n, 1);
    assert.equal(db.prepare("SELECT count(*) AS n FROM command_results WHERE command_id = 'c1'").get().n, 0);
    assert.equal(db.prepare("SELECT count(*) AS n FROM command_results WHERE command_id = 'c2'").get().n, 1);
    const raw = db.prepare("SELECT snapshot_payload FROM world_snapshots").get().snapshot_payload;
    const snapshot = JSON.parse(raw);
    const anon = snapshot.initialState.players[0].id;
    assert.match(anon, /^deleted-/);
    assert.equal(snapshot.initialState.players[0].name, "Deleted empire");
    assert.equal(snapshot.initialState.tiles[0].ownerId, anon);
    assert.equal(snapshot.frontier[0][0], anon);
    assert.equal(snapshot.frontier[0][1].playerName, "Deleted empire");
    assert.equal(snapshot.initialState.players[1].id, "p10");
    assert.equal(snapshot.initialState.players[1].name, "Other player");
    assert.equal(snapshot.initialState.tiles[1].ownerId, "p10");
    const event = db.prepare("SELECT * FROM world_events").get();
    assert.equal(event.player_id, anon);
    assert.equal(JSON.parse(JSON.parse(event.event_payload).payloadJson).displayName, "Deleted empire");
    assert.equal(db.prepare("SELECT player_a_id FROM social_alliances").get().player_a_id, anon);
    assert.equal(db.prepare("SELECT planet_name FROM galaxy_planets WHERE owner_auth_uid != 'auth-user-2'").get().planet_name, "Unnamed planet");
    const request = db.prepare("SELECT * FROM account_deletion_requests").get();
    assert.equal(request.auth_uid, null);
    assert.equal(request.player_id, null);
    assert.equal(request.status, "completed");
    assert.equal(request.completed_at, 50);
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
    assert.equal(eraseAccountData(db, "receipt", { apply: true }).changedRows, 0);
  } finally { db.close(); }
});

test("dry run makes no changes", () => {
  const { db, snapshot } = fixture();
  try {
    const result = eraseAccountData(db, "receipt");
    assert.equal(result.completed, false);
    assert.ok(result.changedRows > 0);
    assert.deepEqual(JSON.parse(db.prepare("SELECT snapshot_payload FROM world_snapshots").get().snapshot_payload), snapshot);
    assert.equal(db.prepare("SELECT status FROM account_deletion_requests").get().status, "pending");
    assert.equal(db.prepare("SELECT count(*) AS n FROM player_profiles").get().n, 2);
  } finally { db.close(); }
});

test("unknown identity-bearing stores stop the entire transaction rather than silently omit data", () => {
  const { db } = fixture();
  try {
    db.exec("CREATE TABLE z_new_personal_store(auth_uid TEXT); INSERT INTO z_new_personal_store VALUES('auth-user-1');");
    assert.throws(() => eraseAccountData(db, "receipt", { apply: true }), /Unclassified/);
    assert.equal(db.prepare("SELECT count(*) AS n FROM player_profiles").get().n, 2);
    assert.equal(db.prepare("SELECT count(*) AS n FROM auth_identity_bindings").get().n, 3);
    assert.equal(db.prepare("SELECT status FROM account_deletion_requests").get().status, "pending");
  } finally { db.close(); }
});

test("does not change similarly prefixed identities and handles nested JSON/composite keys", () => {
  const replacements = new Map([["p1", "deleted-one"]]);
  assert.equal(anonymizeJson("p10", replacements), "p10");
  assert.equal(anonymizeJson("p1|p10", replacements), "deleted-one|p10");
  assert.deepEqual(anonymizeJson({ p1: { name: "Private name" }, p10: { name: "Other player" } }, replacements),
    { "deleted-one": { name: "Deleted empire" }, p10: { name: "Other player" } });
  assert.deepEqual(anonymizeJson({ uid: "p1", email: "private@example.invalid", ipAddress: "192.0.2.1", name: "Private name" }, replacements),
    { uid: "deleted-one", name: "Deleted empire" });
});

test("never processes an unconfirmed Firebase identity deletion", () => {
  const { db } = fixture();
  try {
    db.exec("UPDATE account_deletion_requests SET status = 'awaiting_identity'");
    assert.throws(() => eraseAccountData(db, "receipt", { apply: true }), /Firebase/);
  } finally { db.close(); }
});

test("operator can recover an interrupted identity deletion only with an explicit assertion", () => {
  const { db } = fixture();
  try {
    db.exec("UPDATE account_deletion_requests SET status = 'awaiting_identity'");
    const result = eraseAccountData(db, "receipt", { apply: true, identityDeletionConfirmed: true });
    assert.equal(result.completed, true);
    assert.equal(db.prepare("SELECT count(*) AS n FROM player_profiles WHERE player_id = 'p1'").get().n, 0);
  } finally { db.close(); }
});

test("restoration retains replay markers for accounts absent from the old backup", () => {
  const { db } = fixture();
  try {
    const hash = createHash("sha256").update("account-not-in-backup").digest("hex");
    const ledger = { version: 1, deletions: [{ uid_hash: hash, request_id: "other-receipt", completed_at: 50 }] };
    assert.equal(restoreDeletedAccounts(db, ledger, { apply: true, now: 60 }).matchedAccounts, 0);
    const marker = db.prepare("SELECT status, auth_uid, player_id FROM account_deletion_requests WHERE uid_hash = ?").get(hash);
    assert.deepEqual({ ...marker }, { status: "completed", auth_uid: null, player_id: null });
    assert.equal(db.prepare("SELECT count(*) AS n FROM player_profiles").get().n, 2);
  } finally { db.close(); }
});

test("restoring an older backup reapplies deletion using every linked UID, without retaining identity mappings", () => {
  const { db } = fixture();
  const { db: backup } = fixture();
  const directory = mkdtempSync(join(tmpdir(), "be-erasure-ledger-"));
  const path = join(directory, "ledger.json");
  try {
    eraseAccountData(db, "receipt", { apply: true, now: 50, beforeCommit: () => saveDeletionLedger(db, path, 50) });
    const text = readFileSync(path, "utf8");
    assert.equal(text.includes("auth-user-1"), false);
    assert.equal(text.includes("auth-linked-1"), false);
    assert.equal(text.includes("Private name"), false);
    // The backup predates the latest login: only its older alias survives.
    backup.exec("DELETE FROM auth_identity_bindings WHERE auth_uid = 'auth-user-1'; DROP TABLE account_deletion_requests;");
    const ledger = JSON.parse(text);
    assert.equal(restoreDeletedAccounts(backup, ledger).matchedAccounts, 1);
    assert.equal(backup.prepare("SELECT count(*) AS n FROM player_profiles").get().n, 2);
    const applied = restoreDeletedAccounts(backup, ledger, { apply: true, now: 60 });
    assert.equal(applied.applied, true);
    assert.equal(backup.prepare("SELECT count(*) AS n FROM player_profiles WHERE player_id = 'p1'").get().n, 0);
    assert.equal(backup.prepare("SELECT count(*) AS n FROM auth_identity_bindings WHERE player_id = 'p1'").get().n, 0);
    assert.equal(backup.prepare("SELECT count(*) AS n FROM player_profiles WHERE player_id = 'p10'").get().n, 1);
    assert.equal(restoreDeletedAccounts(backup, ledger).matchedAccounts, 0);
  } finally { db.close(); backup.close(); rmSync(directory, { recursive: true, force: true }); }
});

test("does not commit erasure when the restoration ledger could not be saved", () => {
  const { db } = fixture();
  try {
    assert.throws(() => eraseAccountData(db, "receipt", { apply: true, beforeCommit: () => { throw new Error("disk full"); } }), /disk full/);
    assert.equal(db.prepare("SELECT count(*) AS n FROM player_profiles").get().n, 2);
    assert.equal(db.prepare("SELECT status FROM account_deletion_requests").get().status, "pending");
  } finally { db.close(); }
});

test("erases the account's next-Sector waitlist entries and keeps other players'", () => {
  const { db } = fixture();
  try {
    db.exec(`CREATE TABLE sector_waitlist(season_id TEXT NOT NULL, player_id TEXT NOT NULL, joined_at INTEGER NOT NULL, PRIMARY KEY (season_id, player_id));
      INSERT INTO sector_waitlist VALUES('season-7', 'p1', 1), ('season-7', 'p10', 2), ('season-6', 'p1', 0);`);
    eraseAccountData(db, "receipt", { apply: true, now: 50 });
    assert.deepEqual(db.prepare("SELECT season_id, player_id FROM sector_waitlist").all().map((row) => ({ ...row })), [{ season_id: "season-7", player_id: "p10" }]);
  } finally { db.close(); }
});

test("erases the deleted player's rows from the AI diplomacy memory", () => {
  const { db } = fixture();
  try {
    db.exec(`CREATE TABLE social_ai_diplomacy_memory(ai_player_id TEXT, player_id TEXT, battles REAL);
      INSERT INTO social_ai_diplomacy_memory VALUES('ai-1', 'p1', 3), ('ai-1', 'p10', 2);`);
    eraseAccountData(db, "receipt", { apply: true });
    assert.deepEqual(db.prepare("SELECT player_id FROM social_ai_diplomacy_memory").all().map((row) => row.player_id), ["p10"]);
  } finally { db.close(); }
});

test("erases the account's owned and selected cosmetics and keeps other players'", () => {
  const { db } = fixture();
  try {
    db.exec(`CREATE TABLE account_cosmetics_owned(player_id TEXT NOT NULL, cosmetic_id TEXT NOT NULL, granted_at INTEGER NOT NULL, grant_ref TEXT NOT NULL, PRIMARY KEY(player_id, cosmetic_id));
      INSERT INTO account_cosmetics_owned VALUES('p1', 'flag-high-noble', 1, 'admin'), ('p10', 'flag-high-noble', 2, 'admin');
      CREATE TABLE account_cosmetics_selected(player_id TEXT NOT NULL, slot TEXT NOT NULL, cosmetic_id TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(player_id, slot));
      INSERT INTO account_cosmetics_selected VALUES('p1', 'musterFlag', 'flag-high-noble', 1), ('p10', 'musterFlag', 'flag-high-noble', 2);`);
    assert.equal(eraseAccountData(db, "receipt", { apply: true, now: 50 }).completed, true);
    assert.deepEqual(db.prepare("SELECT player_id FROM account_cosmetics_owned").all().map((row) => row.player_id), ["p10"]);
    assert.deepEqual(db.prepare("SELECT player_id FROM account_cosmetics_selected").all().map((row) => row.player_id), ["p10"]);
  } finally { db.close(); }
});

test("deletes the erased account's public profile link so its public page is gone, keeping other Houses' links", () => {
  const { db } = fixture();
  try {
    db.exec(`CREATE TABLE public_profile_links(public_id TEXT PRIMARY KEY, player_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
      INSERT INTO public_profile_links VALUES('AAAAAAAAAAAAAAAA', 'p1', 1), ('BBBBBBBBBBBBBBBB', 'p10', 2);`);
    assert.equal(eraseAccountData(db, "receipt", { apply: true, now: 50 }).completed, true);
    assert.deepEqual(db.prepare("SELECT public_id, player_id FROM public_profile_links").all().map((row) => ({ ...row })), [{ public_id: "BBBBBBBBBBBBBBBB", player_id: "p10" }]);
  } finally { db.close(); }
});

// Production schemas from apps/realtime-gateway/src/social-store/social-store-diplomacy-history.ts
// (with its later columns) and apps/realtime-gateway/src/resource-trade/resource-trade-store.ts.
const addDiplomacyAndTradeTables = (db) => {
  db.exec(`CREATE TABLE social_diplomacy_history(player_id TEXT NOT NULL, event TEXT NOT NULL, occurred_at INTEGER NOT NULL,
      counterparty_player_id TEXT NOT NULL, counterparty_name TEXT NOT NULL, duration_hours INTEGER, by_player_id TEXT,
      court INTEGER, ends_at INTEGER, fealty_json TEXT, note TEXT);
    INSERT INTO social_diplomacy_history VALUES
      ('p1', 'TRUCE_OFFERED', 1, 'p10', 'Other player', 8, 'p1', NULL, NULL, NULL, 'Private note from p1'),
      ('p10', 'TRUCE_OFFERED', 1, 'p1', 'Private name', 8, 'p1', NULL, NULL, NULL, 'Private note from p1'),
      ('p10', 'ALLIANCE_OFFERED', 2, 'p1', 'Private name', NULL, 'p10', NULL, NULL, NULL, 'Note p10 wrote'),
      ('p10', 'TRUCE_STARTED', 3, 'p20', 'Third player', 8, NULL, NULL, 9, NULL, NULL);
    CREATE TABLE social_resource_trade_offers(id TEXT PRIMARY KEY, from_id TEXT NOT NULL, to_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL, status TEXT NOT NULL, payload_json TEXT NOT NULL);`);
  const offer = (id, from, fromName, to, toName, status) => db.prepare("INSERT INTO social_resource_trade_offers VALUES(?, ?, ?, 99, ?, ?)")
    .run(id, from, to, status, JSON.stringify({ id, fromPlayerId: from, toPlayerId: to, fromPlayerName: fromName, toPlayerName: toName, status, note: "hello" }));
  offer("offer-sent", "p1", "Private name", "p10", "Other player", "pending");
  offer("offer-received", "p10", "Other player", "p1", "Private name", "settling");
  offer("offer-unrelated", "p10", "Other player", "p20", "Third player", "pending");
};

test("erases an account that has sent truce, alliance and trade offers (social_diplomacy_history / social_resource_trade_offers)", () => {
  const { db } = fixture();
  try {
    addDiplomacyAndTradeTables(db);
    assert.equal(eraseAccountData(db, "receipt", { apply: true, now: 50 }).completed, true);
    const anon = db.prepare("SELECT player_a_id FROM social_alliances").get().player_a_id;
    assert.match(anon, /^deleted-/);
    // Shared history: the other Houses' Chronicles keep the event against the same
    // replacement identifier, without the deleted name or the deleted player's note.
    const history = db.prepare("SELECT player_id, event, counterparty_player_id, counterparty_name, by_player_id, note FROM social_diplomacy_history ORDER BY rowid").all().map((row) => ({ ...row }));
    assert.deepEqual(history, [
      { player_id: anon, event: "TRUCE_OFFERED", counterparty_player_id: "p10", counterparty_name: "Other player", by_player_id: anon, note: "" },
      { player_id: "p10", event: "TRUCE_OFFERED", counterparty_player_id: anon, counterparty_name: "Deleted empire", by_player_id: anon, note: "" },
      { player_id: "p10", event: "ALLIANCE_OFFERED", counterparty_player_id: anon, counterparty_name: "Deleted empire", by_player_id: "p10", note: "Note p10 wrote" },
      { player_id: "p10", event: "TRUCE_STARTED", counterparty_player_id: "p20", counterparty_name: "Third player", by_player_id: null, note: null }
    ]);
    // Open offers are requests, like social_alliance_requests: both directions go.
    assert.deepEqual(db.prepare("SELECT id FROM social_resource_trade_offers").all().map((row) => row.id), ["offer-unrelated"]);
    assert.equal(db.prepare("SELECT payload_json FROM social_resource_trade_offers").get().payload_json.includes("Private"), false);
  } finally { db.close(); }
});

test("erases the account's Galaxy stipend payout ledger and keeps other accounts'", () => {
  const { db } = fixture();
  try {
    db.exec(`CREATE TABLE galaxy_stipend_payouts(auth_uid TEXT NOT NULL, season_id TEXT NOT NULL, influence INTEGER NOT NULL, paid_at INTEGER NOT NULL, PRIMARY KEY (auth_uid, season_id));
      INSERT INTO galaxy_stipend_payouts VALUES('auth-user-1', 's1', 5, 1), ('auth-linked-1', 's0', 5, 1), ('auth-user-2', 's1', 5, 1);`);
    assert.equal(eraseAccountData(db, "receipt", { apply: true, now: 50 }).completed, true);
    assert.deepEqual(db.prepare("SELECT auth_uid FROM galaxy_stipend_payouts").all().map((row) => row.auth_uid), ["auth-user-2"]);
  } finally { db.close(); }
});

test("keeps an open hosted sector's crowning but severs the account from it, other Houses untouched", () => {
  const { db } = fixture();
  try {
    // Same columns as apps/realtime-gateway/src/sqlite-hosted-galaxy-crowning-store.ts.
    const crowning = {
      sectorId: "s-open", seasonId: "hosted-s-open", crownedAt: 10, endedAt: 11,
      winner: { authUid: "auth-user-1", playerId: "sector-player-7", playerName: "Private name", objectiveId: "o", objectiveName: "Objective" },
      galaxyTiers: [{ authUid: "auth-user-2", playerId: "sector-player-8", playerName: "Other player", tier: "OUTPOST" }]
    };
    db.exec("CREATE TABLE hosted_galaxy_crownings(sector_id TEXT PRIMARY KEY, crowning_json TEXT NOT NULL, after_season_sequence INTEGER NOT NULL, received_at INTEGER NOT NULL)");
    db.prepare("INSERT INTO hosted_galaxy_crownings VALUES('s-open', ?, 3, 12)").run(JSON.stringify(crowning));
    assert.equal(eraseAccountData(db, "receipt", { apply: true, now: 50 }).completed, true);
    const stored = JSON.parse(db.prepare("SELECT crowning_json FROM hosted_galaxy_crownings").get().crowning_json);
    assert.match(stored.winner.authUid, /^deleted-/);
    assert.equal(stored.winner.playerName, "Deleted empire");
    assert.equal(JSON.stringify(stored).includes("auth-user-1") || JSON.stringify(stored).includes("Private name"), false);
    assert.deepEqual(stored.galaxyTiers[0], crowning.galaxyTiers[0]);
  } finally { db.close(); }
});

test("every table the gateway and simulation create has exactly one erasure policy", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory()
    ? sources(join(dir, entry.name))
    : entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [join(dir, entry.name)] : []);
  const tables = new Set();
  for (const file of ["apps/realtime-gateway/src", "apps/simulation/src"].flatMap((dir) => sources(join(root, dir)))) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/CREATE TABLE (?:IF NOT EXISTS\s+)?([a-z_][a-z_0-9]*)/g)) tables.add(match[1]);
    for (const match of text.matchAll(/\bTABLE = "([a-z_0-9]+)"/g)) tables.add(match[1]);
  }
  assert.ok(tables.has("social_diplomacy_history") && tables.has("social_ai_diplomacy_memory"), "schema scan found the social tables");
  const policies = (table) => [PERSONAL_TABLES, SHARED_TABLES, IDENTITY_FREE_TABLES].filter((set) => set.has(table)).length;
  const missing = [...tables].filter((table) => table !== "account_deletion_requests" && policies(table) !== 1).sort();
  assert.deepEqual(missing, []);
});

test("erases only the account's own House messages; the other House keeps theirs, now addressed to a departed House", () => {
  const { db } = fixture();
  try {
    // Same columns as apps/realtime-gateway/src/house-threads/house-thread-store-sqlite.ts.
    db.exec(`CREATE TABLE social_house_thread_entries(id INTEGER PRIMARY KEY AUTOINCREMENT, player_a_id TEXT NOT NULL, player_b_id TEXT NOT NULL,
        from_player_id TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, offer TEXT, text TEXT);
      INSERT INTO social_house_thread_entries(player_a_id, player_b_id, from_player_id, at, kind, offer, text) VALUES
        ('p1', 'p10', 'p1', 1, 'message', NULL, 'Private words'), ('p1', 'p10', 'p10', 2, 'message', NULL, 'A reply'),
        ('p1', 'p10', 'p1', 3, 'offer', 'truce', 'My note'), ('p1', 'p10', 'p10', 4, 'offer', 'alliance', 'Their note'),
        ('p10', 'p11', 'p10', 5, 'message', NULL, 'Neighbours');
      CREATE TABLE social_house_thread_reads(player_id TEXT NOT NULL, other_player_id TEXT NOT NULL, last_read_id INTEGER NOT NULL, PRIMARY KEY(player_id, other_player_id));
      INSERT INTO social_house_thread_reads VALUES('p1', 'p10', 2), ('p10', 'p1', 3), ('p10', 'p11', 4);`);
    assert.equal(eraseAccountData(db, "receipt", { apply: true, now: 50 }).completed, true);
    const rows = db.prepare("SELECT player_a_id, player_b_id, from_player_id, text FROM social_house_thread_entries ORDER BY id").all().map((row) => ({ ...row }));
    assert.deepEqual(rows.map((row) => row.text), ["A reply", "Their note", "Neighbours"]);
    const departed = rows[0].player_a_id;
    assert.match(departed, /^deleted-/);
    assert.equal(departed, db.prepare("SELECT player_a_id FROM social_alliances").get().player_a_id);
    assert.deepEqual(rows.slice(0, 2).map((row) => [row.player_a_id, row.player_b_id, row.from_player_id]), [[departed, "p10", "p10"], [departed, "p10", "p10"]]);
    assert.deepEqual(db.prepare("SELECT player_id, other_player_id FROM social_house_thread_reads").all().map((row) => ({ ...row })), [{ player_id: "p10", other_player_id: "p11" }]);
  } finally { db.close(); }
});

test("erases every House block and report that names the account, as blocker, blocked, reporter or reported", () => {
  const { db } = fixture();
  try {
    // Same columns as apps/realtime-gateway/src/house-safety/house-safety-store-sqlite.ts.
    db.exec(`CREATE TABLE social_house_blocks(player_id TEXT NOT NULL, blocked_player_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(player_id, blocked_player_id));
      INSERT INTO social_house_blocks VALUES('p1', 'p10', 1), ('p10', 'p1', 2), ('p10', 'p11', 3);
      CREATE TABLE social_house_reports(id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id TEXT NOT NULL, reported_player_id TEXT NOT NULL, reason TEXT NOT NULL,
        at INTEGER NOT NULL, entry_id INTEGER, entry_text TEXT, note TEXT, reporter_name TEXT, reported_name TEXT);
      INSERT INTO social_house_reports(reporter_id, reported_player_id, reason, at, entry_text) VALUES
        ('p1', 'p10', 'abuse', 1, 'rude'), ('p10', 'p1', 'spam', 2, 'buy now'), ('p10', 'p11', 'abuse', 3, 'mean');`);
    assert.equal(eraseAccountData(db, "receipt", { apply: true, now: 50 }).completed, true);
    assert.deepEqual(db.prepare("SELECT player_id, blocked_player_id FROM social_house_blocks").all().map((row) => ({ ...row })), [{ player_id: "p10", blocked_player_id: "p11" }]);
    assert.deepEqual(db.prepare("SELECT reporter_id, reported_player_id FROM social_house_reports").all().map((row) => ({ ...row })), [{ reporter_id: "p10", reported_player_id: "p11" }]);
  } finally { db.close(); }
});
