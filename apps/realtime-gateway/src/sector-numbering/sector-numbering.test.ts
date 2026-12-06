import { createRequire } from "node:module";

import type { CurrentSeasonSummary, SeasonArchiveRow } from "@border-empires/sim-protocol";
import { describe, expect, it } from "vitest";

import { buildSectorLabelIndex, sectorIndexArchives } from "../galaxy-sector-numbering/galaxy-sector-numbering.js";
import { InMemorySectorNumberStore, type SectorNumberStore } from "./sector-number-store.js";
import { createSectorNumbering } from "./sector-numbering.js";
import { SqliteSectorNumberStore } from "./sqlite-sector-number-store.js";

// Vitest's bundler can't resolve `node:sqlite` statically; load it at runtime.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

const winner = { playerId: "player-1", playerName: "Player One", objectiveId: "DIPLOMATIC_DOMINANCE", objectiveName: "Diplomatic Dominance", crownedAt: 1 };

const archive = (overrides: Partial<SeasonArchiveRow>): SeasonArchiveRow => ({
  seasonId: "season-default",
  seasonSequence: 1,
  endedAt: 1_000,
  updatedAt: 1_000,
  mostTerritory: [],
  mostPoints: [],
  longestSurvivalMs: [],
  replayEvents: [],
  ...overrides
});

const summary = (overrides: Partial<CurrentSeasonSummary>): CurrentSeasonSummary =>
  ({ seasonId: "season-3", seasonSequence: 3, status: "active", ...overrides }) as CurrentSeasonSummary;

// A galaxy whose archives and current season the test changes as contests are fought.
const galaxy = (store: SectorNumberStore, initial: { archives: SeasonArchiveRow[]; current: CurrentSeasonSummary }) => {
  const state = { ...initial };
  const numbering = createSectorNumbering({
    store,
    listArchives: async () => state.archives,
    getCurrentSeasonSummary: async () => state.current,
    now: () => 1
  });
  const listArchives = numbering.withArchiveNumbers(async () => state.archives);
  const getSummary = numbering.withSummaryNumber(async () => state.current);
  // What every galaxy reader shows: the same index galaxy-holdings.ts builds.
  const shownNumber = async (seasonId: string): Promise<number | undefined> =>
    buildSectorLabelIndex(sectorIndexArchives(await listArchives(), await getSummary())).get(seasonId)?.sectorNumber;
  return { state, numbering, getSummary, shownNumber };
};

const twoWonPublicContests = () => [
  archive({ seasonId: "season-1", seasonSequence: 1, winner }),
  archive({ seasonId: "season-2", seasonSequence: 2 }),
  archive({ seasonId: "hosted-s-a", seasonSequence: 2, updatedAt: 50, winner })
];

describe("createSectorNumbering", () => {
  it("keeps every number shown before storage, and numbers the running contest next", async () => {
    const { shownNumber, getSummary } = galaxy(new InMemorySectorNumberStore(), { archives: twoWonPublicContests(), current: summary({}) });
    expect(await shownNumber("season-1")).toBe(1);
    expect(await shownNumber("hosted-s-a")).toBe(2);
    expect((await getSummary()).sectorNumber).toBe(3);
  });

  // The bug this fixes: a running contest was unnumbered, and a derived number
  // would move if a hosted Sector were credited before it ended.
  it("crowns a contest under the number it showed while running, whatever is credited meanwhile", async () => {
    const { state, getSummary, shownNumber } = galaxy(new InMemorySectorNumberStore(), { archives: twoWonPublicContests(), current: summary({}) });
    expect((await getSummary()).sectorNumber).toBe(3);
    state.archives = [...state.archives, archive({ seasonId: "hosted-s-b", seasonSequence: 2, updatedAt: 60, winner })];
    expect(await shownNumber("hosted-s-b")).toBe(4);
    state.current = summary({ status: "ended", seasonWinner: winner });
    expect(await shownNumber("season-3")).toBe(3);
    expect(await shownNumber("hosted-s-b")).toBe(4);
  });

  it("never gives a number twice, even to a contest that ended without a winner", async () => {
    const { state, getSummary } = galaxy(new InMemorySectorNumberStore(), { archives: twoWonPublicContests(), current: summary({}) });
    expect((await getSummary()).sectorNumber).toBe(3);
    state.archives = [...state.archives, archive({ seasonId: "season-3", seasonSequence: 3 })];
    state.current = summary({ seasonId: "season-4", seasonSequence: 4, status: "pending" });
    expect((await getSummary()).sectorNumber).toBe(4);
  });

  it("numbers a contest once when readers ask at the same time", async () => {
    const { getSummary } = galaxy(new InMemorySectorNumberStore(), { archives: twoWonPublicContests(), current: summary({}) });
    const numbers = await Promise.all([getSummary(), getSummary(), getSummary()]);
    expect(numbers.map((s) => s.sectorNumber)).toEqual([3, 3, 3]);
  });

  it("gives an ended contest nobody won no number", async () => {
    const { getSummary } = galaxy(new InMemorySectorNumberStore(), { archives: [], current: summary({ status: "ended" }) });
    expect((await getSummary()).sectorNumber).toBeUndefined();
  });

  it("serves the current season without a number when numbering fails", async () => {
    const failures: unknown[] = [];
    const numbering = createSectorNumbering({
      store: new InMemorySectorNumberStore(),
      listArchives: async () => {
        throw new Error("simulation unavailable");
      },
      getCurrentSeasonSummary: async () => summary({}),
      onNumberFailed: (error) => failures.push(error)
    });
    const current = await numbering.withSummaryNumber(async () => summary({}))();
    expect(current.sectorNumber).toBeUndefined();
    expect(failures).toHaveLength(1);
  });
});

describe("numbering failures and fallbacks", () => {
  // Review of #3193: a failed assignment used to fail every galaxy read (Holdings, the Cycle tick).
  it("still serves the galaxy's archives, with the numbers already stored, when a new number can't be written", async () => {
    const store = new InMemorySectorNumberStore();
    await store.seed([{ contestId: "season-1", sectorNumber: 1 }], 1);
    store.assignNext = async () => {
      throw new Error("database is locked");
    };
    const failures: unknown[] = [];
    const numbering = createSectorNumbering({ store, listArchives: async () => [], getCurrentSeasonSummary: async () => summary({}), onNumberFailed: (error) => failures.push(error) });
    const rows = await numbering.withArchiveNumbers(async () => [...twoWonPublicContests()])();
    expect(rows.find((row) => row.seasonId === "season-1")?.sectorNumber).toBe(1);
    expect(rows.find((row) => row.seasonId === "hosted-s-a")?.sectorNumber).toBeUndefined();
    expect(failures).toHaveLength(1);
  });

  it("never falls back to a number a contest that ended unwon still holds", () => {
    const labels = buildSectorLabelIndex([
      { seasonId: "season-1", seasonSequence: 1, winner, sectorNumber: 1 },
      { seasonId: "season-2", seasonSequence: 2, sectorNumber: 2 },
      { seasonId: "season-3", seasonSequence: 3, winner }
    ]);
    expect(labels.get("season-3")?.sectorNumber).toBe(3);
  });
});

describe("SqliteSectorNumberStore", () => {
  const open = async () => {
    const store = new SqliteSectorNumberStore(new DatabaseSync(":memory:"));
    await store.applySchema();
    return store;
  };

  it("seeds once, then numbers after the highest seeded number", async () => {
    const store = await open();
    expect(await store.isSeeded()).toBe(false);
    await store.seed([{ contestId: "season-1", sectorNumber: 1 }, { contestId: "hosted-s-a", sectorNumber: 2 }], 1);
    await store.seed([{ contestId: "season-9", sectorNumber: 9 }], 2);
    expect(await store.isSeeded()).toBe(true);
    expect(await store.assignNext("season-3", 3)).toBe(3);
    expect(await store.assignNext("season-3", 4)).toBe(3);
    expect(await store.assignNext("season-4", 5)).toBe(4);
    expect([...(await store.list())]).toEqual(expect.arrayContaining([["season-1", 1], ["hosted-s-a", 2], ["season-3", 3], ["season-4", 4]]));
    expect((await store.list()).has("season-9")).toBe(false);
  });

  it("starts at Sector #001 in a galaxy with no won Sector", async () => {
    const store = await open();
    await store.seed([], 1);
    expect(await store.assignNext("season-1", 1)).toBe(1);
  });
});
