import { createRequire } from "node:module";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";
import { describe, expect, it } from "vitest";

import { HOUSE_BLOCKS_MAX_PER_HOUSE } from "@border-empires/shared";
import { InMemoryGatewaySocialStore, SqliteGatewaySocialStore } from "../social-store/social-store.js";
import { InMemoryHouseSafetyStore, houseSafetyDiagnostics, type HouseSafetyStore } from "./house-safety-store.js";
import { SqliteHouseSafetyStore } from "./house-safety-store-sqlite.js";

// Vitest can't resolve `node:sqlite` statically; load it at runtime (as house-thread-store.test.ts does).
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: new (path: string) => DatabaseSyncType };

const stores: Array<[string, (reportCap?: number) => HouseSafetyStore]> = [
  ["in-memory", (reportCap) => new InMemoryHouseSafetyStore(reportCap)],
  ["sqlite", (reportCap) => new SqliteHouseSafetyStore(new DatabaseSync(":memory:"), reportCap)]
];

describe.each(stores)("house safety store (%s)", (_name, create) => {
  it("blocks one way only, and unblocks", () => {
    const store = create();
    expect(store.setBlocked("p1", "p2", true, 1)).toBe("blocked");
    expect(store.setBlocked("p1", "p2", true, 2)).toBe("unchanged");
    expect(store.hasBlocked("p1", "p2")).toBe(true);
    expect(store.hasBlocked("p2", "p1")).toBe(false);
    expect([...store.blockedBy("p1")]).toEqual(["p2"]);
    expect(store.blockCount()).toBe(1);
    expect(store.setBlocked("p1", "p2", false, 3)).toBe("unblocked");
    expect(store.setBlocked("p1", "p2", false, 4)).toBe("unchanged");
    expect(store.hasBlocked("p1", "p2")).toBe(false);
    expect(store.blockCount()).toBe(0);
  });

  it("refuses a block past the per-House cap and counts it", () => {
    const store = create();
    for (let i = 0; i < HOUSE_BLOCKS_MAX_PER_HOUSE; i += 1) store.setBlocked("p1", `x${i}`, true, i);
    const before = houseSafetyDiagnostics.blocksRefusedAtCap;
    expect(store.setBlocked("p1", "one-more", true, 1)).toBe("at_cap");
    expect(houseSafetyDiagnostics.blocksRefusedAtCap).toBe(before + 1);
    expect(store.hasBlocked("p1", "one-more")).toBe(false);
  });

  it("files reports newest first, dedupes the same reporter and entry, and evicts the oldest past the cap", () => {
    const store = create(2);
    const first = store.addReport({ reporterId: "p1", reportedPlayerId: "p2", reason: "abuse", at: 10, entryId: 7, entryText: "rude", reporterName: "Lena", reportedName: "Linnea" });
    expect(first.duplicate).toBe(false);
    expect(store.addReport({ reporterId: "p1", reportedPlayerId: "p2", reason: "spam", at: 11, entryId: 7 })).toEqual({ id: first.id, duplicate: true });
    store.addReport({ reporterId: "p1", reportedPlayerId: "p2", reason: "other", at: 12, note: "whole House" });
    expect(store.listReports(10).map((report) => report.at)).toEqual([12, 10]);
    expect(store.listReports(10)[1]).toMatchObject({ reporterId: "p1", reportedPlayerId: "p2", reason: "abuse", entryId: 7, entryText: "rude", reporterName: "Lena", reportedName: "Linnea" });
    const evictions = houseSafetyDiagnostics.reportEvictions;
    store.addReport({ reporterId: "p3", reportedPlayerId: "p2", reason: "abuse", at: 13 });
    expect(houseSafetyDiagnostics.reportEvictions).toBe(evictions + 1);
    expect(store.reportCount()).toBe(2);
    expect(store.listReports(1).map((report) => report.at)).toEqual([13]);
  });
});

describe("house safety in the social store", () => {
  it("keeps blocks and reports when the contest's social data is cleared", () => {
    const memory = new InMemoryGatewaySocialStore();
    const sqlite = new SqliteGatewaySocialStore(new DatabaseSync(":memory:"));
    sqlite.applySchema();
    for (const store of [memory, sqlite]) {
      store.houseSafety.setBlocked("p1", "p2", true, 1);
      store.houseSafety.addReport({ reporterId: "p1", reportedPlayerId: "p2", reason: "abuse", at: 1 });
      store.clearSeasonData();
      expect(store.houseSafety.hasBlocked("p1", "p2")).toBe(true);
      expect(store.houseSafety.reportCount()).toBe(1);
    }
  });
});
