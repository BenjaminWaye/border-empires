import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  LAND_INTENT_STORAGE_KEY,
  LAND_INTENT_TTL_MS,
  landFromIntent,
  readLandIntent,
  resetPageLandIntent,
  takePageLandIntent,
  sectorTargetOf,
  writeLandIntent
} from "./client-sector-land-intent.js";

const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    items
  };
};

const here = { target: "public", seasonId: "season-9" };

beforeEach(() => resetPageLandIntent());

// docs/sector-map-plan.md §4.2: Land here on another sector reloads onto it and lands without a second click.
describe("land intent", () => {
  it("names this page's server: its hosted sector, else the public one", () => {
    expect(sectorTargetOf(undefined)).toBe("public");
    expect(sectorTargetOf("s1")).toBe("hosted:s1");
  });

  it("lands once on the matching server and contest, then forgets the note", () => {
    const storage = memoryStorage();
    writeLandIntent(storage, { target: "public", seasonId: "season-9", createdAt: 1_000 });
    const joinSeason = vi.fn(() => true);
    expect(landFromIntent({ storage, here, nowMs: 2_000, joinSeason })).toBe(true);
    expect(joinSeason).toHaveBeenCalledTimes(1);
    expect(storage.items.has(LAND_INTENT_STORAGE_KEY)).toBe(false);
    expect(landFromIntent({ storage, here, nowMs: 2_000, joinSeason })).toBe(false);
    // A note written later on the same page (an Enter that failed) is not this page's.
    writeLandIntent(storage, { target: "public", seasonId: "season-9", createdAt: 1_000 });
    expect(landFromIntent({ storage, here, nowMs: 2_000, joinSeason })).toBe(false);
    expect(joinSeason).toHaveBeenCalledTimes(1);
  });

  it("falls back to the join card for an old note, another server or another contest", () => {
    for (const [intent, nowMs] of [
      [{ target: "public", seasonId: "season-9", createdAt: 0 }, LAND_INTENT_TTL_MS + 1],
      [{ target: "hosted:s1", seasonId: "season-9", createdAt: 0 }, 10],
      [{ target: "public", seasonId: "season-8", createdAt: 0 }, 10],
      [{ target: "public", seasonId: "season-9", createdAt: 100 }, 10]
    ] as const) {
      resetPageLandIntent();
      const storage = memoryStorage();
      writeLandIntent(storage, intent);
      const joinSeason = vi.fn(() => true);
      expect(landFromIntent({ storage, here, nowMs, joinSeason })).toBe(false);
      expect(joinSeason).not.toHaveBeenCalled();
      expect(readLandIntent(storage)).toBeUndefined();
    }
  });

  it("keeps the note for this page while JoinSeason cannot be sent yet (not signed in)", () => {
    const storage = memoryStorage();
    writeLandIntent(storage, { target: "public", seasonId: "season-9", createdAt: 1_000 });
    expect(landFromIntent({ storage, here, nowMs: 1_500, joinSeason: () => false })).toBe(false);
    expect(landFromIntent({ storage, here, nowMs: 1_600, joinSeason: () => true })).toBe(true);
  });

  it("takes the note off storage once per page, even when the join card never shows", () => {
    // Regression: a note left behind (House already here, or a failed Enter) landed a later visit with no join card.
    const storage = memoryStorage();
    writeLandIntent(storage, { target: "hosted:s1", seasonId: "h1", createdAt: 1_000 });
    expect(takePageLandIntent(storage)?.target).toBe("hosted:s1");
    expect(readLandIntent(storage)).toBeUndefined();
  });

  it("ignores a damaged note and survives blocked storage", () => {
    const storage = memoryStorage();
    storage.setItem(LAND_INTENT_STORAGE_KEY, "{not json");
    expect(readLandIntent(storage)).toBeUndefined();
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    expect(() => writeLandIntent(blocked, { target: "public", seasonId: "", createdAt: 0 })).not.toThrow();
    expect(landFromIntent({ storage: blocked, here, nowMs: 0, joinSeason: () => true })).toBe(false);
  });
});
