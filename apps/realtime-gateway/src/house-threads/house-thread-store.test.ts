import { createRequire } from "node:module";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";
import { describe, expect, it } from "vitest";

import { HOUSE_THREAD_MAX_ENTRIES } from "@border-empires/shared";
import { InMemoryGatewaySocialStore, SqliteGatewaySocialStore } from "../social-store/social-store.js";
import { InMemoryHouseThreadStore, houseThreadDiagnostics, type HouseThreadStore } from "./house-thread-store.js";
import { SqliteHouseThreadStore } from "./house-thread-store-sqlite.js";

// Vitest can't resolve `node:sqlite` statically; load it at runtime (as sqlite-player-growth-baseline-store.test.ts does).
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: new (path: string) => DatabaseSyncType };

const stores: Array<[string, (totalCap?: number) => HouseThreadStore]> = [
  ["in-memory", (totalCap) => new InMemoryHouseThreadStore(totalCap)],
  ["sqlite", (totalCap) => new SqliteHouseThreadStore(new DatabaseSync(":memory:"), totalCap)]
];

const message = (fromPlayerId: string, toPlayerId: string, at: number, text = `m${at}`) => ({ fromPlayerId, toPlayerId, at, kind: "message" as const, text });

describe.each(stores)("house thread store (%s)", (_name, create) => {
  it("keeps one thread per pair, oldest first, whichever side sent", () => {
    const store = create();
    store.append(message("p1", "p2", 1));
    store.append(message("p2", "p1", 2));
    store.append(message("p1", "p3", 3));
    store.append({ fromPlayerId: "p2", toPlayerId: "p1", at: 4, kind: "offer", offer: "truce", text: "Peace?" });
    expect(store.list("p2", "p1").map((entry) => [entry.fromPlayerId, entry.at, entry.kind])).toEqual([["p1", 1, "message"], ["p2", 2, "message"], ["p2", 4, "offer"]]);
    expect(store.list("p1", "p2")[2]).toMatchObject({ offer: "truce", text: "Peace?" });
    expect(store.list("p3", "p1")).toHaveLength(1);
  });

  it("keeps the last 50 entries per pair and counts what it drops", () => {
    const store = create();
    const before = houseThreadDiagnostics.pairEvictions;
    for (let at = 1; at <= HOUSE_THREAD_MAX_ENTRIES + 5; at += 1) store.append(message("p1", "p2", at));
    const thread = store.list("p1", "p2");
    expect(thread).toHaveLength(HOUSE_THREAD_MAX_ENTRIES);
    expect(thread[0]?.at).toBe(6);
    expect(houseThreadDiagnostics.pairEvictions - before).toBe(5);
    expect(store.entryCount()).toBe(HOUSE_THREAD_MAX_ENTRIES);
  });

  it("caps all threads together, dropping the oldest entries first", () => {
    const store = create(3);
    const before = houseThreadDiagnostics.totalEvictions;
    store.append(message("p1", "p2", 1));
    store.append(message("p3", "p4", 2));
    store.append(message("p1", "p2", 3));
    store.append(message("p5", "p6", 4));
    expect(store.entryCount()).toBe(3);
    expect(store.list("p1", "p2").map((entry) => entry.at)).toEqual([3]);
    expect(houseThreadDiagnostics.totalEvictions - before).toBe(1);
  });

  it("counts unread messages from the other House until the thread is read; offers and own messages don't count", () => {
    const store = create();
    store.append(message("p2", "p1", 1));
    store.append(message("p2", "p1", 2));
    store.append(message("p1", "p2", 3));
    store.append({ fromPlayerId: "p3", toPlayerId: "p1", at: 4, kind: "offer", offer: "alliance" });
    store.append(message("p3", "p1", 5));
    expect(Object.fromEntries(store.unreadCounts("p1"))).toEqual({ p2: 2, p3: 1 });
    store.markRead("p1", "p2");
    expect(Object.fromEntries(store.unreadCounts("p1"))).toEqual({ p3: 1 });
    store.append(message("p2", "p1", 6));
    expect(store.unreadCounts("p1").get("p2")).toBe(1);
    expect(store.unreadCounts("p2").size).toBe(1);
  });

  it("prunes read markers once their thread is gone, and clears everything for a new contest", () => {
    const store = create(1);
    store.append(message("p2", "p1", 1));
    store.markRead("p1", "p2");
    store.append(message("p3", "p4", 2));
    expect(store.pruneReadMarkers()).toBe(1);
    store.clear();
    expect(store.entryCount()).toBe(0);
    expect(store.list("p3", "p4")).toEqual([]);
  });

  it("tells its listener about every entry with the recipient", () => {
    const store = create();
    const seen: string[] = [];
    store.onAppended = (entry, toPlayerId) => seen.push(`${entry.fromPlayerId}>${toPlayerId}:${entry.text}`);
    store.append(message("p1", "p2", 1, "hi"));
    expect(seen).toEqual(["p1>p2:hi"]);
  });
});

describe("social store season reset", () => {
  it("clears the house threads with the rest of the contest's social data", () => {
    const memory = new InMemoryGatewaySocialStore();
    const sqlite = new SqliteGatewaySocialStore(new DatabaseSync(":memory:"));
    sqlite.applySchema();
    for (const store of [memory, sqlite]) {
      store.houseThreads.append(message("p1", "p2", 1));
      store.clearSeasonData();
      expect(store.houseThreads.entryCount()).toBe(0);
    }
  });
});
