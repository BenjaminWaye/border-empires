import { describe, expect, it } from "vitest";

import { createSectorBoardCache, SECTOR_BOARD_MAX_BYTES } from "./sector-board-cache.js";
import { boardBody, fakeBoardFetch } from "./sector-board-test-support.js";

const target = (sectorId: string) => ({ sectorId, hostname: `${sectorId}.sectors.invalid` });

describe("sector board cache", () => {
  it("reads every sector's board and keeps it by sector", async () => {
    const boards = new Map([["s-a.sectors.invalid", boardBody({ houses: 4 })], ["s-b.sectors.invalid", boardBody({ houses: 9 })]]);
    const { fetchImpl } = fakeBoardFetch(boards);
    const cache = createSectorBoardCache({ fetchImpl, now: () => 10 });
    await cache.refresh([target("s-a"), target("s-b")]);
    expect(cache.get("s-a")?.board.houses).toBe(4);
    expect(cache.get("s-b")).toMatchObject({ board: { houses: 9, standings: [{ rank: 1, name: "House Vael", score: 900 }] }, readAt: 10 });
    expect(cache.stats()).toMatchObject({ entries: 2, lastPassFailures: 0 });
  });

  it("drops a sector that is no longer open on the next pass", async () => {
    const { fetchImpl } = fakeBoardFetch(new Map([["s-a.sectors.invalid", boardBody()], ["s-b.sectors.invalid", boardBody()]]));
    const cache = createSectorBoardCache({ fetchImpl });
    await cache.refresh([target("s-a"), target("s-b")]);
    await cache.refresh([target("s-b")]);
    expect(cache.get("s-a")).toBeUndefined();
    expect(cache.stats().entries).toBe(1);
  });

  it("keeps the last board through a failed read, and drops it once it is stale", async () => {
    const boards = new Map<string, Record<string, unknown> | string>([["s-a.sectors.invalid", boardBody({ houses: 4 })]]);
    const { fetchImpl } = fakeBoardFetch(boards);
    let clock = 0;
    const cache = createSectorBoardCache({ fetchImpl, now: () => clock, staleAfterMs: 1_000 });
    await cache.refresh([target("s-a")]);
    boards.delete("s-a.sectors.invalid");
    clock = 500;
    await cache.refresh([target("s-a")]);
    expect(cache.get("s-a")?.board.houses).toBe(4);
    clock = 2_000;
    await cache.refresh([target("s-a")]);
    expect(cache.get("s-a")).toBeUndefined();
    expect(cache.stats()).toMatchObject({ lastPassFailures: 1, failuresTotal: 2, staleDroppedTotal: 1 });
  });

  it("refuses an answer that is not a board, or far too large to be one", async () => {
    const boards = new Map<string, Record<string, unknown> | string>([
      ["s-a.sectors.invalid", { ok: true, status: "active" }],
      ["s-b.sectors.invalid", "not json"],
      ["s-c.sectors.invalid", JSON.stringify(boardBody({ padding: "x".repeat(SECTOR_BOARD_MAX_BYTES) }))]
    ]);
    const cache = createSectorBoardCache({ fetchImpl: fakeBoardFetch(boards).fetchImpl });
    await cache.refresh([target("s-a"), target("s-b"), target("s-c")]);
    expect(cache.stats()).toMatchObject({ entries: 0, lastPassFailures: 3 });
  });

  it("stops reading a board answer once it passes the size cap", async () => {
    // No content-length and an answer far larger than a board: the read must stop at the cap, not buffer it all.
    let sent = 0;
    const chunk = new Uint8Array(1024).fill(32);
    const fetchImpl = (async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (sent >= 1024 * 1024) return controller.close();
            sent += chunk.byteLength;
            controller.enqueue(chunk);
          }
        }),
        { status: 200 }
      )) as typeof fetch;
    const cache = createSectorBoardCache({ fetchImpl });
    await cache.refresh([target("s-a")]);
    expect(cache.stats()).toMatchObject({ entries: 0, lastPassFailures: 1 });
    expect(sent).toBeLessThan(SECTOR_BOARD_MAX_BYTES * 4);
  });

  it("reads no more boards at once than its concurrency", async () => {
    let inFlight = 0;
    let peak = 0;
    const fetchImpl = (async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 2));
      inFlight--;
      return new Response(JSON.stringify(boardBody()), { status: 200 });
    }) as typeof fetch;
    const cache = createSectorBoardCache({ fetchImpl, concurrency: 4 });
    await cache.refresh(Array.from({ length: 20 }, (_, index) => target(`s-${index}`)));
    expect(peak).toBe(4);
    expect(cache.stats().entries).toBe(20);
  });
});
