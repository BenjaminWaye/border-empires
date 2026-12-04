// Reads the public `/sector/board` of every open hosted sector once a pass and
// keeps the latest answer, so players get every board in one response from
// the hosting service instead of fetching thousands of sector servers
// themselves (docs/sector-map-plan.md §8, scale).
//
// Derived state only: nothing here is persisted. After a restart the first
// pass fills it again, and until then a sector is listed without its board.
// Bounded by the sectors passed to the latest refresh: an entry for a sector
// no longer passed (ended, deleted) is dropped on the next pass.
import { parseSectorBoard, type SectorBoard } from "@border-empires/shared";

import { sectorBoardUrl } from "../sector-address/sector-address.js";

export type SectorBoardTarget = { sectorId: string; hostname: string };

export type CachedSectorBoard = { board: SectorBoard; readAt: number };

export type SectorBoardCacheStats = {
  entries: number;
  /** Wall time of the latest full pass. */
  lastPassMs: number;
  lastPassAt: number;
  /** Boards not read in the latest pass (unreachable, timed out, not a board, too large). */
  lastPassFailures: number;
  /** Since start: every board that could not be read. */
  failuresTotal: number;
  /** Since start: entries dropped because their board had not been read for longer than the stale limit. */
  staleDroppedTotal: number;
};

export type SectorBoardCacheOptions = {
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** Boards read at once. */
  concurrency?: number;
  timeoutMs?: number;
  /** A board not read again for this long is dropped rather than shown out of date. */
  staleAfterMs?: number;
  /** For tests and the load test: where a sector's board is read. */
  boardUrl?: (target: SectorBoardTarget) => string;
};

export const SECTOR_BOARD_CONCURRENCY = 32;
export const SECTOR_BOARD_FETCH_TIMEOUT_MS = 5_000;
export const SECTOR_BOARD_STALE_AFTER_MS = 5 * 60_000;
/** A board is a few hundred bytes; anything far larger is not one. */
export const SECTOR_BOARD_MAX_BYTES = 16 * 1024;

/** The body as text, or undefined once it passes `maxBytes`: stops reading there instead of buffering an oversized answer. */
const readCapped = async (response: Response, maxBytes: number): Promise<string | undefined> => {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    return undefined;
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
};

const defaultBoardUrl = (target: SectorBoardTarget): string => sectorBoardUrl(target.hostname);

export const createSectorBoardCache = (options: SectorBoardCacheOptions = {}) => {
  const fetchImpl = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const now = options.now ?? (() => Date.now());
  const concurrency = Math.max(1, options.concurrency ?? SECTOR_BOARD_CONCURRENCY);
  const timeoutMs = options.timeoutMs ?? SECTOR_BOARD_FETCH_TIMEOUT_MS;
  const staleAfterMs = options.staleAfterMs ?? SECTOR_BOARD_STALE_AFTER_MS;
  const boardUrl = options.boardUrl ?? defaultBoardUrl;
  const entries = new Map<string, CachedSectorBoard>();
  const stats: SectorBoardCacheStats = { entries: 0, lastPassMs: 0, lastPassAt: 0, lastPassFailures: 0, failuresTotal: 0, staleDroppedTotal: 0 };

  const readBoard = async (target: SectorBoardTarget): Promise<SectorBoard | undefined> => {
    try {
      const response = await fetchImpl(boardUrl(target), { signal: AbortSignal.timeout(timeoutMs), redirect: "error" });
      if (!response.ok) return undefined;
      const text = await readCapped(response, SECTOR_BOARD_MAX_BYTES);
      if (text === undefined) return undefined;
      return parseSectorBoard(JSON.parse(text));
    } catch {
      return undefined;
    }
  };

  return {
    /** Reads every target's board; drops entries for sectors not in `targets`. Resolves when the pass is done. */
    async refresh(targets: readonly SectorBoardTarget[]): Promise<void> {
      const startedAt = now();
      const wanted = new Set(targets.map((target) => target.sectorId));
      for (const sectorId of [...entries.keys()]) if (!wanted.has(sectorId)) entries.delete(sectorId);
      let failures = 0;
      let next = 0;
      const worker = async (): Promise<void> => {
        while (next < targets.length) {
          const target = targets[next++] as SectorBoardTarget;
          const board = await readBoard(target);
          if (board) {
            entries.set(target.sectorId, { board, readAt: now() });
            continue;
          }
          failures++;
          const kept = entries.get(target.sectorId);
          if (kept && now() - kept.readAt > staleAfterMs) {
            entries.delete(target.sectorId);
            stats.staleDroppedTotal++;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, worker));
      stats.entries = entries.size;
      stats.lastPassMs = now() - startedAt;
      stats.lastPassAt = now();
      stats.lastPassFailures = failures;
      stats.failuresTotal += failures;
    },
    get(sectorId: string): CachedSectorBoard | undefined {
      return entries.get(sectorId);
    },
    stats(): SectorBoardCacheStats {
      return { ...stats, entries: entries.size };
    }
  };
};

export type SectorBoardCache = ReturnType<typeof createSectorBoardCache>;
