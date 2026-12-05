import { createRequire } from "node:module";
import type { DatabaseSync as Database } from "node:sqlite";

import { describe, expect, it } from "vitest";

import type { SectorRecord } from "../hosting-store/hosting-store.js";
import { SqliteHostingStore } from "../hosting-store/sqlite-hosting-store.js";
import { boardBody, fakeBoardFetch, openSectorRecord, type BoardBody } from "./sector-board-test-support.js";
import { parseSectorListingQuery, SECTOR_LISTING_MAX_LIMIT } from "./sector-listing.js";
import { createSectorListingService } from "./sector-listing-service.js";

// vitest (vite) cannot resolve a static import of the built-in node:sqlite; load it at run time.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: typeof Database };

const setup = async (sectors: Array<{ record: SectorRecord; board?: BoardBody }>) => {
  const store = new SqliteHostingStore(new DatabaseSync(":memory:"));
  store.applySchema();
  const boards = new Map<string, BoardBody>();
  for (const { record, board } of sectors) {
    store.insertSector(record);
    if (board) boards.set(record.hostname as string, board);
  }
  const listing = createSectorListingService({ store, board: { fetchImpl: fakeBoardFetch(boards).fetchImpl } });
  await listing.refresh();
  return { store, listing };
};

const query = (raw: Record<string, string> = {}) => {
  const parsed = parseSectorListingQuery(raw);
  if (!parsed) throw new Error("bad query");
  return parsed;
};

describe("open sector listing", () => {
  it("lists only open sectors whose host chose open, with a board read", async () => {
    const { listing } = await setup([
      { record: openSectorRecord("s-open"), board: boardBody() },
      { record: openSectorRecord("s-private", { visibility: undefined }), board: boardBody() },
      { record: openSectorRecord("s-ended", { state: "ended" }), board: boardBody() },
      { record: openSectorRecord("s-unread") },
      { record: openSectorRecord("s-countdown"), board: boardBody({ status: "countdown" }) }
    ]);
    expect(listing.page(query()).items.map((item) => item.sectorId)).toEqual(["s-open"]);
    expect(listing.one("s-private")).toBeUndefined();
    // Open sectors need no ticket: the address is all a player needs to land.
    expect(listing.page(query()).items[0]?.wsUrl).toBe("wss://s-open.sectors.invalid/ws");
    // The running contest, so the map's Land here note matches the contest it lands in.
    expect(listing.page(query()).items[0]?.seasonId).toBe("season-1");
    expect(listing.one("s-open")).toMatchObject({ sectorId: "s-open", openPlaces: 47, standings: [{ rank: 1, name: "House Vael", score: 900 }] });
  });

  it("keeps a private sector's board for its members without listing it", async () => {
    const { listing } = await setup([{ record: openSectorRecord("s-private", { visibility: undefined }), board: boardBody({ houses: 7 }) }]);
    expect(listing.boardFor("s-private")?.houses).toBe(7);
    expect(listing.page(query()).total).toBe(0);
  });

  it("sorts by open places, by the youngest contest, or by newest", async () => {
    const { listing } = await setup([
      { record: openSectorRecord("s-a", { openedAt: 3 }), board: boardBody({ houses: 40, startedAt: 100 }) },
      { record: openSectorRecord("s-b", { openedAt: 1 }), board: boardBody({ houses: 10, startedAt: 50 }) },
      { record: openSectorRecord("s-c", { openedAt: 2 }), board: boardBody({ houses: 30, startedAt: 300 }) }
    ]);
    const ids = (raw: Record<string, string>) => listing.page(query(raw)).items.map((item) => item.sectorId);
    expect(ids({ sort: "open" })).toEqual(["s-b", "s-c", "s-a"]);
    expect(ids({ sort: "day" })).toEqual(["s-c", "s-a", "s-b"]);
    expect(ids({ sort: "newest" })).toEqual(["s-a", "s-c", "s-b"]);
  });

  it("filters by map size, map type and room left", async () => {
    const { listing } = await setup([
      { record: openSectorRecord("s-small", { options: { mapStyle: "islands", mapSize: "small" } }), board: boardBody() },
      { record: openSectorRecord("s-full"), board: boardBody({ houses: 50, full: true }) },
      { record: openSectorRecord("s-no-site"), board: boardBody({ full: true, noLandingSite: true }) },
      { record: openSectorRecord("s-room"), board: boardBody() }
    ]);
    const ids = (raw: Record<string, string>) => listing.page(query(raw)).items.map((item) => item.sectorId).sort();
    expect(ids({ mapSize: "small" })).toEqual(["s-small"]);
    expect(ids({ mapStyle: "continents" })).toEqual(["s-full", "s-no-site", "s-room"]);
    expect(ids({ hasRoom: "1" })).toEqual(["s-room", "s-small"]);
  });

  it("pages through the list", async () => {
    const { listing } = await setup(Array.from({ length: 5 }, (_, index) => ({ record: openSectorRecord(`s-${index}`, { openedAt: index }), board: boardBody() })));
    expect(listing.page(query({ sort: "newest", limit: "2" }))).toMatchObject({ total: 5, nextOffset: 2, items: [{ sectorId: "s-4" }, { sectorId: "s-3" }] });
    const last = listing.page(query({ sort: "newest", limit: "2", offset: "4" }));
    expect(last.items.map((item) => item.sectorId)).toEqual(["s-0"]);
    expect(last.nextOffset).toBeUndefined();
  });

  it("recovers on the next pass after the store throws", async () => {
    // Regression: a synchronous store error used to leave the rejected pass in place, so every later refresh returned it and read nothing.
    const real = new SqliteHostingStore(new DatabaseSync(":memory:"));
    real.applySchema();
    real.insertSector(openSectorRecord("s-open"));
    let failNext = true;
    const store = {
      listSectorsWithBoards: () => {
        if (failNext) {
          failNext = false;
          throw new Error("SQLITE_BUSY");
        }
        return real.listSectorsWithBoards();
      }
    };
    const boards = new Map<string, BoardBody>([[openSectorRecord("s-open").hostname as string, boardBody()]]);
    const listing = createSectorListingService({ store, board: { fetchImpl: fakeBoardFetch(boards).fetchImpl } });
    await expect(listing.refresh()).rejects.toThrow("SQLITE_BUSY");
    await listing.refresh();
    expect(listing.page(query()).items.map((item) => item.sectorId)).toEqual(["s-open"]);
  });

  it("refuses a query it does not understand", () => {
    expect(parseSectorListingQuery({ sort: "price" })).toBeUndefined();
    expect(parseSectorListingQuery({ mapSize: "huge" })).toBeUndefined();
    expect(parseSectorListingQuery({ limit: String(SECTOR_LISTING_MAX_LIMIT + 1) })).toBeUndefined();
    expect(parseSectorListingQuery({ limit: "0" })).toBeUndefined();
    expect(parseSectorListingQuery({ offset: "-1" })).toBeUndefined();
    expect(parseSectorListingQuery({ hasRoom: "yes" })).toBeUndefined();
    expect(parseSectorListingQuery({})).toEqual({ sort: "open", hasRoom: false, offset: 0, limit: 100 });
  });

  it("stores a sector's visibility and reads it back", async () => {
    const { store } = await setup([{ record: openSectorRecord("s-open") }, { record: openSectorRecord("s-private", { visibility: undefined }) }]);
    expect(store.getSector("s-open")?.visibility).toBe("open");
    expect(store.getSector("s-private")?.visibility).toBeUndefined();
    expect(store.listSectorsWithBoards().map((sector) => sector.sectorId).sort()).toEqual(["s-open", "s-private"]);
  });
});
