import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { SCORCH_MARK_LIFETIME_MS, type ScorchMark } from "@border-empires/shared";
import { InMemoryScorchMarkStore, readScorchMarksAnnouncement, type ScorchMarkStore } from "./scorch-mark-store.js";
import { SqliteScorchMarkStore } from "./sqlite-scorch-mark-store.js";

// Vitest can't resolve `node:sqlite` statically; same createRequire workaround as account-cosmetics-store.test.ts.
type Database = ConstructorParameters<typeof SqliteScorchMarkStore>[0];
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: new (path: string) => Database };

const mark = (x: number, occurredAt: number, source: ScorchMark["source"] = "bombard"): ScorchMark => ({ x, y: 7, occurredAt, source });

type Built = { store: ScorchMarkStore; setNow: (ms: number) => void; evicted: number[] };
const builders: Record<string, (maxMarks?: number) => Promise<Built>> = {
  memory: async (maxMarks) => {
    let now = 0;
    const evicted: number[] = [];
    const store = new InMemoryScorchMarkStore({ now: () => now, onEvicted: (n) => evicted.push(n), ...(maxMarks ? { maxMarks } : {}) });
    return { store, setNow: (ms) => (now = ms), evicted };
  },
  sqlite: async (maxMarks) => {
    let now = 0;
    const evicted: number[] = [];
    const store = new SqliteScorchMarkStore(new DatabaseSync(":memory:"), { now: () => now, onEvicted: (n) => evicted.push(n), ...(maxMarks ? { maxMarks } : {}) });
    await store.applySchema();
    return { store, setNow: (ms) => (now = ms), evicted };
  }
};

for (const [kind, build] of Object.entries(builders)) {
  describe(`${kind} scorch mark store`, () => {
    it("keeps a mark for 24 hours, then forgets it", async () => {
      const { store, setNow } = await build();
      setNow(1_000);
      await store.insert([mark(1, 1_000)]);
      setNow(1_000 + SCORCH_MARK_LIFETIME_MS - 1);
      expect(await store.listLive()).toEqual([mark(1, 1_000)]);
      setNow(1_000 + SCORCH_MARK_LIFETIME_MS + 1);
      expect(await store.listLive()).toEqual([]);
    });

    it("keeps one mark per tile, refreshed by a newer burn", async () => {
      const { store, setNow } = await build();
      setNow(5_000);
      await store.insert([mark(1, 1_000)]);
      await store.insert([mark(1, 3_000, "siege_engine")]);
      await store.insert([mark(1, 2_000)]);
      expect(await store.listLive()).toEqual([mark(1, 3_000, "siege_engine")]);
    });

    it("caps how many marks it keeps, dropping the oldest and reporting the eviction", async () => {
      const { store, setNow, evicted } = await build(3);
      setNow(10_000);
      await store.insert([mark(1, 1_000), mark(2, 2_000), mark(3, 3_000)]);
      await store.insert([mark(4, 4_000)]);
      expect((await store.listLive()).map((m) => m.x).sort()).toEqual([2, 3, 4]);
      expect(evicted).toEqual([1]);
    });

    it("keeps a Worldbreaker crater for the season, long after its burns are gone", async () => {
      const { store, setNow } = await build();
      setNow(1_000);
      await store.insert([mark(1, 1_000, "crater"), mark(2, 1_000)]);
      setNow(1_000 + SCORCH_MARK_LIFETIME_MS * 30);
      await store.insert([mark(3, 1_000 + SCORCH_MARK_LIFETIME_MS * 30)]);
      expect((await store.listLive()).map((m) => [m.x, m.source])).toEqual([
        [1, "crater"],
        [3, "bombard"]
      ]);
    });

    it("keeps a crater when a later burn lands on its tile, but lets a newer crater replace it", async () => {
      const { store, setNow } = await build();
      setNow(10_000);
      await store.insert([mark(1, 1_000, "crater")]);
      await store.insert([mark(1, 2_000), mark(1, 3_000, "siege_engine")]);
      expect(await store.listLive()).toEqual([mark(1, 1_000, "crater")]);
      await store.insert([mark(1, 4_000, "crater")]);
      expect(await store.listLive()).toEqual([mark(1, 4_000, "crater")]);
    });

    it("never evicts a crater to make room: the oldest burns go instead", async () => {
      const { store, setNow, evicted } = await build(3);
      setNow(10_000);
      await store.insert([mark(1, 1_000, "crater"), mark(2, 2_000), mark(3, 3_000)]);
      await store.insert([mark(4, 4_000), mark(5, 5_000)]);
      expect((await store.listLive()).map((m) => m.x).sort()).toEqual([1, 4, 5]);
      expect(evicted.reduce((a, b) => a + b, 0)).toBe(2);
    });

    it("clears everything for a new season", async () => {
      const { store, setNow } = await build();
      setNow(5_000);
      await store.insert([mark(1, 1_000), mark(2, 1_000, "crater")]);
      await store.clear();
      expect(await store.listLive()).toEqual([]);
    });
  });
}

describe("readScorchMarksAnnouncement", () => {
  it("accepts a well-formed broadcast and drops malformed marks", () => {
    expect(readScorchMarksAnnouncement({ type: "SCORCH_MARKS", burnId: "b", marks: [{ x: 1, y: 2, occurredAt: 3, source: "bombard" }, { x: -1, y: 2, occurredAt: 3 }, "junk"] })).toEqual({
      burnId: "b",
      marks: [{ x: 1, y: 2, occurredAt: 3, source: "bombard" }]
    });
  });

  it("ignores other messages and empty announcements", () => {
    expect(readScorchMarksAnnouncement({ type: "OTHER", burnId: "b", marks: [] })).toBeUndefined();
    expect(readScorchMarksAnnouncement({ type: "SCORCH_MARKS", burnId: "b", marks: [] })).toBeUndefined();
  });
});
