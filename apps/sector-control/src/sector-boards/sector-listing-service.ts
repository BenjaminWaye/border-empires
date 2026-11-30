// Keeps the board cache fresh and answers listing requests from memory: one
// pass a minute reads the open sectors from the store and every board, and
// each request is served from that pass's snapshot, with each sorted and
// filtered list computed once per pass. A busy listing therefore costs no
// database reads and no sorting per request.
import type { SectorBoard } from "@border-empires/shared";

import type { HostingStore, SectorRecord } from "../hosting-store/hosting-store.js";
import { createSectorBoardCache, type SectorBoardCacheOptions, type SectorBoardCacheStats } from "./sector-board-cache.js";
import { listedSector, listOpenSectors, type SectorListingItem, type SectorListingPage, type SectorListingQuery } from "./sector-listing.js";

export type SectorListingStats = SectorBoardCacheStats & { listed: number; memoizedLists: number };

export const createSectorListingService = (deps: { store: Pick<HostingStore, "listSectorsWithBoards">; board?: SectorBoardCacheOptions }) => {
  const boards = createSectorBoardCache(deps.board);
  let sectors: SectorRecord[] = [];
  let byId = new Map<string, SectorRecord>();
  // Keyed by sort and filters only (3 sorts × map sizes × map styles × room): bounded, and cleared every pass.
  let lists = new Map<string, SectorListingItem[]>();
  let refreshing: Promise<void> | undefined;

  const sortedList = (query: Omit<SectorListingQuery, "offset" | "limit">): SectorListingItem[] => {
    const key = `${query.sort}|${query.mapSize ?? ""}|${query.mapStyle ?? ""}|${query.hasRoom ? 1 : 0}`;
    let list = lists.get(key);
    if (!list) {
      list = listOpenSectors(sectors, boards, query);
      lists.set(key, list);
    }
    return list;
  };

  return {
    /** One pass: the open sectors from the store, then every board. A pass already running is joined, not doubled. */
    refresh(): Promise<void> {
      if (refreshing) return refreshing;
      const pass = (async () => {
        const latest = deps.store.listSectorsWithBoards();
        await boards.refresh(latest.flatMap((sector) => (sector.hostname ? [{ sectorId: sector.sectorId, hostname: sector.hostname }] : [])));
        sectors = latest;
        byId = new Map(latest.map((sector) => [sector.sectorId, sector]));
        lists = new Map();
      })();
      // Cleared after assignment: a store error thrown before the first await would
      // otherwise run a `finally` before `refreshing` is set and leave the rejected pass in place for good.
      refreshing = pass;
      pass.then(
        () => (refreshing = undefined),
        () => (refreshing = undefined)
      );
      return pass;
    },
    page(query: SectorListingQuery): SectorListingPage {
      const all = sortedList(query);
      const items = all.slice(query.offset, query.offset + query.limit);
      const nextOffset = query.offset + items.length;
      return { items, total: all.length, ...(nextOffset < all.length ? { nextOffset } : {}) };
    },
    one(sectorId: string) {
      return listedSector(byId.get(sectorId), boards);
    },
    /** Any open sector's latest board, listed or private: "My sectors" sends it with each sector. */
    boardFor(sectorId: string): SectorBoard | undefined {
      return boards.get(sectorId)?.board;
    },
    stats(): SectorListingStats {
      return { ...boards.stats(), listed: sectorsListedCount(sectors), memoizedLists: lists.size };
    }
  };
};

const sectorsListedCount = (sectors: readonly SectorRecord[]): number => sectors.filter((sector) => sector.visibility === "open").length;

export type SectorListingService = ReturnType<typeof createSectorListingService>;
