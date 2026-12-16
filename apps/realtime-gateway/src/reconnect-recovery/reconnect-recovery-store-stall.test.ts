import { describe, expect, it } from "vitest";

import { buildInitMessage } from "./reconnect-recovery.js";

// Split out of reconnect-recovery.test.ts (already over the 500-line limit).
describe("buildInitMessage when command-store reads stall", () => {
  it("seeds nextClientSeq from Unix seconds and reports the failed reads when command-store reads stall", async () => {
    const hangingStore = {
      nextClientSeqForPlayer: async () => await new Promise<number>(() => undefined),
      listUnresolvedForPlayer: async () =>
        await new Promise<
          Array<{
            commandId: string;
            clientSeq: number;
            type: string;
            status: "QUEUED" | "ACCEPTED";
            payloadJson: string;
            queuedAt: number;
          }>
        >(() => undefined)
    } as const;

    const failedReads: string[] = [];
    const startedAt = Date.now();
    const init = await buildInitMessage(
      { playerId: "player-1", playerName: "Nauticus" },
      hangingStore as never,
      { playerId: "player-1", tiles: [{ x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" }] },
      ...([undefined, undefined, undefined, undefined, false, false, false, undefined, undefined, undefined, undefined, undefined] as const),
      (read) => failedReads.push(read)
    );

    expect(Date.now() - startedAt).toBeLessThan(2_500);
    // Not 1: a fresh client seeded at 1 collides with every stored seq.
    expect(init.recovery.nextClientSeq).toBeGreaterThanOrEqual(Math.floor(startedAt / 1_000));
    expect(init.recovery.nextClientSeq).toBeLessThanOrEqual(Math.ceil(Date.now() / 1_000)); // seconds: uint32-safe
    expect(failedReads.sort()).toEqual(["listUnresolvedForPlayer", "nextClientSeqForPlayer"]);
    expect(init.recovery.pendingCommands).toEqual([]);
  });
});
