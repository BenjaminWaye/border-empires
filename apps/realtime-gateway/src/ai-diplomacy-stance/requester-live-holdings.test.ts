import { describe, expect, it, vi } from "vitest";

import { createLiveRequesterSnapshot } from "./requester-live-holdings.js";

// First-15 r2 (pt-diplomat): the AI judged the requester's coin from the login snapshot.
const cached = { playerId: "p1", player: { id: "p1", gold: 0, manpower: 50, resourceTradeHoldings: { FOOD: 2 } } };

describe("createLiveRequesterSnapshot", () => {
  it("takes coin and spare supply from the simulation, keeping the rest of the snapshot", async () => {
    const read = createLiveRequesterSnapshot({ snapshot: async () => cached, liveHoldings: async () => ({ gold: 10, resourceTradeHoldings: { TITANIUM: 1 }, activeSupplyAgreements: 0 }) });
    expect(await read("p1")).toEqual({ playerId: "p1", player: { id: "p1", gold: 10, manpower: 50, resourceTradeHoldings: { TITANIUM: 1 } } });
    // The shared cached snapshot is never written to.
    expect(cached.player.gold).toBe(0);
  });

  it("drops spare supply the simulation no longer reports", async () => {
    const read = createLiveRequesterSnapshot({ snapshot: async () => cached, liveHoldings: async () => ({ gold: 3, activeSupplyAgreements: 0 }) });
    expect((await read("p1"))?.player).toEqual({ id: "p1", gold: 3, manpower: 50 });
  });

  it("falls back to the cached snapshot, and says so, when the live read fails or finds no one", async () => {
    const onFallback = vi.fn();
    const failing = createLiveRequesterSnapshot({ snapshot: async () => cached, liveHoldings: async () => { throw new Error("deadline"); }, onFallback });
    expect(await failing("p1")).toBe(cached);
    const missing = createLiveRequesterSnapshot({ snapshot: async () => cached, liveHoldings: async () => undefined, onFallback });
    expect(await missing("p1")).toBe(cached);
    const absentRpc = createLiveRequesterSnapshot({ snapshot: async () => cached, liveHoldings: (() => { throw new TypeError("not a function"); }) as never, onFallback });
    expect(await absentRpc("p1")).toBe(cached);
    expect(onFallback.mock.calls).toEqual([["p1", "deadline"], ["p1", "not found"], ["p1", "not a function"]]);
  });
});
