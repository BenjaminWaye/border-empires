// Owner decisions 2026-11-27 / 2026-11-29: an offer's liege is recorded when it
// is sent and carried onto the bond, so it never follows later size changes
// (playtest run 5: an offer to a House that shrank changed its wording), and
// every treaty has a liege: none is recorded as between equals. Covers
// recording, carrying, persistence and old rows.
import { createRequire } from "node:module";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";

import { describe, expect, it } from "vitest";

import type { SeasonSizes } from "../ai-diplomacy-stance/ai-alliance-bloc.js";
import { buildGatewaySocialState } from "../gateway-app/build-social-state-sink.js";
import { createSocialState } from "../social-state/social-state.js";
import { SqliteGatewaySocialStore } from "../social-store/social-store-sqlite.js";
import { fealtyLookupFromSizes } from "./alliance-fealty-lookup.js";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: typeof DatabaseSyncType };

const players = [{ id: "small", name: "Small" }, { id: "big", name: "Big" }, { id: "peer", name: "Peer" }];

describe("fealtyLookupFromSizes", () => {
  it("always names one House liege: the larger, however slightly; an unranked House counts as 0 tiles", () => {
    const sizes: SeasonSizes = { tiles: [{ id: "big", tiles: 900 }, { id: "small", tiles: 40 }, { id: "peer", tiles: 60 }] };
    const lookup = fealtyLookupFromSizes(() => sizes);
    expect(lookup("small", "big")).toEqual({ liegePlayerId: "big" });
    expect(lookup("big", "small")).toEqual({ liegePlayerId: "big" });
    expect(lookup("small", "peer")).toEqual({ liegePlayerId: "peer" });
    expect(lookup("small", "unranked")).toEqual({ liegePlayerId: "small" });
  });

  it("breaks a tie, or no board at all, on the id that sorts first, whichever way round it is asked", () => {
    const tied: SeasonSizes = { tiles: [{ id: "b", tiles: 50 }, { id: "a", tiles: 50 }] };
    expect(fealtyLookupFromSizes(() => tied)("b", "a")).toEqual({ liegePlayerId: "a" });
    expect(fealtyLookupFromSizes(() => tied)("a", "b")).toEqual({ liegePlayerId: "a" });
    expect(fealtyLookupFromSizes(() => undefined)("small", "big")).toEqual({ liegePlayerId: "big" });
  });
});

describe("recorded alliance fealty", () => {
  it("records the liege at send time and keeps it on the bond when sizes swap", () => {
    let sizes: SeasonSizes = { tiles: [{ id: "small", tiles: 50 }, { id: "peer", tiles: 60 }] };
    const social = createSocialState({ now: () => 1_000, players });
    social.setFealtyLookup(fealtyLookupFromSizes(() => sizes));
    expect(social.requestAlliance("small", "Peer").ok).toBe(true);
    // Peer shrinks after the offer went out: the offer still names Peer liege.
    sizes = { tiles: [{ id: "small", tiles: 60 }, { id: "peer", tiles: 5 }] };
    expect(social.snapshotForPlayer("small").outgoingAllianceRequests[0]?.fealty).toEqual({ liegePlayerId: "peer" });
    const requestId = social.snapshotForPlayer("peer").incomingAllianceRequests[0]!.id;
    expect(social.acceptAlliance("peer", requestId).ok).toBe(true);
    expect(social.snapshotForPlayer("small").allianceFealty).toEqual({ peer: { liegePlayerId: "peer" } });
  });

  it("an accepted offer stored with no liege is given one then, never left between equals", () => {
    const social = createSocialState({
      now: () => 1_000,
      players,
      initial: { allianceRequests: [{ id: "old", fromPlayerId: "small", toPlayerId: "big", createdAt: 1, fealty: { liegePlayerId: null } }] }
    });
    social.setFealtyLookup(fealtyLookupFromSizes(() => ({ tiles: [{ id: "big", tiles: 900 }, { id: "small", tiles: 40 }] })));
    expect(social.acceptAlliance("big", "old").ok).toBe(true);
    expect(social.snapshotForPlayer("small").allianceFealty).toEqual({ big: { liegePlayerId: "big" } });
  });

  it("carries the offer's fealty onto the alliance and into the Chronicle rows, and drops it when the alliance ends", () => {
    let now = 1_000;
    const social = createSocialState({ now: () => now, players });
    social.setFealtyLookup(() => ({ liegePlayerId: "big" }));
    expect(social.requestAlliance("small", "Big").ok).toBe(true);
    const requestId = social.snapshotForPlayer("big").incomingAllianceRequests[0]!.id;
    expect(social.acceptAlliance("big", requestId).ok).toBe(true);
    expect(social.snapshotForPlayer("small").allianceFealty).toEqual({ big: { liegePlayerId: "big" } });
    expect(social.snapshotForPlayer("big").allianceFealty).toEqual({ small: { liegePlayerId: "big" } });
    const cards = social.diplomacyActivityCards("small", 0, now);
    expect(cards.find((card) => card.event === "ALLIANCE_OFFERED")?.fealty).toEqual({ liegePlayerId: "big" });
    expect(cards.find((card) => card.event === "ALLIANCE_FORMED")?.fealty).toEqual({ liegePlayerId: "big" });

    expect(social.breakAlliance("small", "big").ok).toBe(true);
    now += 25 * 60 * 60_000;
    social.finalizeExpiredAllianceBreaks();
    expect(social.snapshotForPlayer("small").allianceFealty).toEqual({});
  });

  it("sends each ally's fealty in ALLIANCE_UPDATE", () => {
    const social = createSocialState({ now: () => 1_000, players });
    social.setFealtyLookup(() => ({ liegePlayerId: "big" }));
    social.requestAlliance("small", "Big");
    const requestId = social.snapshotForPlayer("big").incomingAllianceRequests[0]!.id;
    const accepted = social.acceptAlliance("big", requestId);
    if (!accepted.ok) throw new Error("accept failed");
    const update = (accepted.payloadsByPlayerId.get("small") ?? []).find((payload) => (payload as { type?: string }).type === "ALLIANCE_UPDATE");
    expect(update).toMatchObject({ allies: ["big"], allianceFealty: { big: { liegePlayerId: "big" } } });
  });

  it("persists offers, alliances and Chronicle rows across a restart", () => {
    const db = new DatabaseSync(":memory:");
    const store = new SqliteGatewaySocialStore(db, () => 1_000);
    store.applySchema();
    for (const player of players) store.upsertPlayer(player.id, player.name);
    const before = buildGatewaySocialState(store, store.loadSnapshot(), players, () => 1_000);
    before.setFealtyLookup((_fromId, toId) => ({ liegePlayerId: toId }));
    before.requestAlliance("small", "Big");
    before.requestAlliance("small", "Peer");
    const requestId = before.snapshotForPlayer("big").incomingAllianceRequests[0]!.id;
    expect(before.acceptAlliance("big", requestId).ok).toBe(true);

    store.applySchema();
    const after = buildGatewaySocialState(store, store.loadSnapshot(), players, () => 1_000);
    expect(after.snapshotForPlayer("small").allianceFealty).toEqual({ big: { liegePlayerId: "big" } });
    expect(after.snapshotForPlayer("small").outgoingAllianceRequests[0]?.fealty).toEqual({ liegePlayerId: "peer" });
    expect(after.diplomacyActivityCards("small", 0, 1_000).find((card) => card.event === "ALLIANCE_FORMED")?.fealty).toEqual({ liegePlayerId: "big" });
  });

  it("loads offers and alliances from before the field existed with no record, for the boot settle to fill", () => {
    const db = new DatabaseSync(":memory:");
    // The tables as they shipped before fealty_json.
    db.exec(`CREATE TABLE social_alliances (player_a_id TEXT NOT NULL, player_b_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (player_a_id, player_b_id));
      CREATE TABLE social_alliance_requests (id TEXT PRIMARY KEY, from_player_id TEXT NOT NULL, to_player_id TEXT NOT NULL, created_at INTEGER NOT NULL, from_name TEXT, to_name TEXT);
      INSERT INTO social_alliances VALUES ('big', 'small', 1);
      INSERT INTO social_alliance_requests VALUES ('old', 'small', 'peer', 1, 'Small', 'Peer');`);
    const store = new SqliteGatewaySocialStore(db, () => 1_000);
    store.applySchema();
    store.upsertPlayer("small", "Small");
    const social = buildGatewaySocialState(store, store.loadSnapshot(), players, () => 1_000);
    expect(social.snapshotForPlayer("small").allies).toEqual(["big"]);
    expect(social.snapshotForPlayer("small").allianceFealty).toEqual({});
    expect(social.snapshotForPlayer("small").outgoingAllianceRequests[0]).not.toHaveProperty("fealty");
  });
});

describe("legacy bonds stored with no liege (before 2026-11-29)", () => {
  const legacyStore = () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE social_alliances (player_a_id TEXT NOT NULL, player_b_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (player_a_id, player_b_id));
      CREATE TABLE social_alliance_requests (id TEXT PRIMARY KEY, from_player_id TEXT NOT NULL, to_player_id TEXT NOT NULL, created_at INTEGER NOT NULL, from_name TEXT, to_name TEXT);
      INSERT INTO social_alliances VALUES ('big', 'small', 1);
      INSERT INTO social_alliance_requests VALUES ('old', 'small', 'peer', 1, 'Small', 'Peer');`);
    const store = new SqliteGatewaySocialStore(db, () => 1_000);
    store.applySchema();
    for (const player of players) store.upsertPlayer(player.id, player.name);
    // A bond already recorded as equals (liegePlayerId null) by the 2026-11-27 code.
    store.addAlliance("big", "peer", 2, { liegePlayerId: null });
    return store;
  };

  it("gives each a liege once, by size, persists it, and reports how many", () => {
    const store = legacyStore();
    const social = buildGatewaySocialState(store, store.loadSnapshot(), players, () => 1_000);
    const sizes: SeasonSizes = { tiles: [{ id: "big", tiles: 900 }, { id: "small", tiles: 40 }, { id: "peer", tiles: 60 }] };
    expect(social.settleLegacyLieges(fealtyLookupFromSizes(() => sizes))).toEqual({ alliances: 2, requests: 1 });
    expect(social.snapshotForPlayer("small").allianceFealty).toEqual({ big: { liegePlayerId: "big" } });
    expect(social.snapshotForPlayer("peer").allianceFealty).toEqual({ big: { liegePlayerId: "big" } });
    expect(social.snapshotForPlayer("small").outgoingAllianceRequests[0]?.fealty).toEqual({ liegePlayerId: "peer" });
    // Persisted: a restart reads the stored liege, and a second settle finds nothing to do.
    const restarted = buildGatewaySocialState(store, store.loadSnapshot(), players, () => 1_000);
    expect(restarted.snapshotForPlayer("small").allianceFealty).toEqual({ big: { liegePlayerId: "big" } });
    expect(restarted.snapshotForPlayer("small").outgoingAllianceRequests[0]?.fealty).toEqual({ liegePlayerId: "peer" });
    expect(restarted.settleLegacyLieges(fealtyLookupFromSizes(() => sizes))).toEqual({ alliances: 0, requests: 0 });
  });

  it("never moves the liege when sizes swap after it was settled", () => {
    const store = legacyStore();
    const social = buildGatewaySocialState(store, store.loadSnapshot(), players, () => 1_000);
    social.settleLegacyLieges(fealtyLookupFromSizes(() => ({ tiles: [{ id: "big", tiles: 900 }, { id: "small", tiles: 40 }] })));
    // Small outgrows Big. Nothing re-derives the liege: not a second settle, not a restart, not the snapshot.
    const swapped: SeasonSizes = { tiles: [{ id: "big", tiles: 10 }, { id: "small", tiles: 5_000 }] };
    social.setFealtyLookup(fealtyLookupFromSizes(() => swapped));
    social.settleLegacyLieges(fealtyLookupFromSizes(() => swapped));
    expect(social.snapshotForPlayer("small").allianceFealty).toEqual({ big: { liegePlayerId: "big" } });
    const restarted = buildGatewaySocialState(store, store.loadSnapshot(), players, () => 1_000);
    restarted.setFealtyLookup(fealtyLookupFromSizes(() => swapped));
    restarted.settleLegacyLieges(fealtyLookupFromSizes(() => swapped));
    expect(restarted.snapshotForPlayer("small").allianceFealty).toEqual({ big: { liegePlayerId: "big" } });
  });
});

describe("allianceLiege and alliancePairs", () => {
  it("read a bond's recorded liege and list each bond once", () => {
    const social = createSocialState({ now: () => 1_000, players });
    social.requestAlliance("small", "Big", { fealtyStanding: "SWEAR" });
    social.acceptAlliance("big", social.snapshotForPlayer("big").incomingAllianceRequests[0]!.id);
    expect(social.allianceLiege("small", "big")).toBe("big");
    expect(social.allianceLiege("big", "small")).toBe("big");
    expect(social.allianceLiege("small", "peer")).toBeUndefined();
    expect(social.alliancePairs()).toEqual([["big", "small"]]);
  });
});
