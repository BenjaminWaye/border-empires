import { createRequire } from "node:module";

import type { HostedGalaxyCrowning } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { hostedGalaxyCreditCounters } from "./hosted-galaxy-credit/hosted-galaxy-credit-counters.js";
import { SqliteHostedGalaxyCrowningStore } from "./sqlite-hosted-galaxy-crowning-store.js";

// Vitest's bundler can't resolve `node:sqlite` statically; load it at runtime.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (path: string) => ConstructorParameters<typeof SqliteHostedGalaxyCrowningStore>[0];
};

const crowning = (sectorId: string): HostedGalaxyCrowning => ({
  sectorId,
  seasonId: "season-1",
  crownedAt: 5_000,
  endedAt: 5_000,
  winner: { authUid: "uid-winner", playerId: "p-7", playerName: "House Vael", objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" },
  galaxyTiers: [{ authUid: "uid-second", playerId: "p-8", playerName: "House Orr", tier: "OUTPOST", specialization: "TRADE" }]
});

const setup = async () => {
  const db = new DatabaseSync(":memory:");
  const skipped: string[] = [];
  const store = new SqliteHostedGalaxyCrowningStore(db, (sectorId) => { skipped.push(sectorId); });
  await store.applySchema();
  const insertRaw = (sectorId: string, json: string, receivedAt: number) =>
    db.prepare("INSERT INTO hosted_galaxy_crownings (sector_id, crowning_json, after_season_sequence, received_at) VALUES (?, ?, 1, ?)").run(sectorId, json, receivedAt);
  return { store, skipped, insertRaw };
};

describe("SqliteHostedGalaxyCrowningStore", () => {
  it("records a sector once and lists credits in the order they were recorded", async () => {
    const { store } = await setup();
    expect(await store.record({ crowning: crowning("s-b"), afterSeasonSequence: 2, receivedAt: 200 })).toBe(true);
    expect(await store.record({ crowning: crowning("s-a"), afterSeasonSequence: 2, receivedAt: 100 })).toBe(true);
    expect(await store.record({ crowning: crowning("s-tie"), afterSeasonSequence: 2, receivedAt: 200 })).toBe(true);
    expect(await store.record({ crowning: { ...crowning("s-a"), crownedAt: 1 }, afterSeasonSequence: 3, receivedAt: 300 })).toBe(false);
    expect((await store.list()).map((entry) => entry.crowning.sectorId)).toEqual(["s-a", "s-b", "s-tie"]);
    expect((await store.list())[0]).toEqual({ crowning: crowning("s-a"), afterSeasonSequence: 2, receivedAt: 100 });
  });

  // Regression (PR #3149 review): JSON.parse threw before the skip, so one corrupt row failed every galaxy read.
  it("skips a row that is not JSON or no longer a crowning, and reports it", async () => {
    const { store, skipped, insertRaw } = await setup();
    await store.record({ crowning: crowning("s-good"), afterSeasonSequence: 1, receivedAt: 100 });
    insertRaw("s-torn", "{\"sectorId\":", 150);
    insertRaw("s-stale", JSON.stringify({ sectorId: "s-stale" }), 160);
    const before = hostedGalaxyCreditCounters.snapshot().row_skipped;
    expect((await store.list()).map((entry) => entry.crowning.sectorId)).toEqual(["s-good"]);
    expect(skipped).toEqual(["s-torn", "s-stale"]);
    // Regression (PR #3149 second review): a skip was only logged; it is a /metrics counter now.
    expect(hostedGalaxyCreditCounters.snapshot().row_skipped).toBe(before + 2);
  });

  it("reads the table once and again only after a new credit", async () => {
    const { store, insertRaw } = await setup();
    await store.record({ crowning: crowning("s-one"), afterSeasonSequence: 1, receivedAt: 100 });
    await store.list();
    // Written behind the store's back: not seen, since the store is the table's only writer.
    insertRaw("s-outside", JSON.stringify(crowning("s-outside")), 150);
    expect((await store.list()).map((entry) => entry.crowning.sectorId)).toEqual(["s-one"]);
    await store.record({ crowning: crowning("s-two"), afterSeasonSequence: 1, receivedAt: 200 });
    expect((await store.list()).map((entry) => entry.crowning.sectorId)).toEqual(["s-one", "s-outside", "s-two"]);
    // A duplicate changes nothing.
    insertRaw("s-late", JSON.stringify(crowning("s-late")), 250);
    await store.record({ crowning: crowning("s-two"), afterSeasonSequence: 1, receivedAt: 300 });
    expect((await store.list()).map((entry) => entry.crowning.sectorId)).toEqual(["s-one", "s-outside", "s-two"]);
  });

  // Regression (PR #3149 second review): list() handed out the cached array itself.
  it("hands out a copy, so a caller changing it changes nothing for the next", async () => {
    const { store } = await setup();
    await store.record({ crowning: crowning("s-one"), afterSeasonSequence: 1, receivedAt: 100 });
    const handed = await store.list();
    handed.length = 0;
    handed.push({ crowning: crowning("s-forged"), afterSeasonSequence: 1, receivedAt: 1 });
    expect((await store.list()).map((entry) => entry.crowning.sectorId)).toEqual(["s-one"]);
  });
});
