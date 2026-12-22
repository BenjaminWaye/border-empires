import { describe, expect, it, vi } from "vitest";
import { buildMusterActions } from "../client-muster-tile-actions.js";
import type { Tile } from "../client-types.js";
import { musterDisbandCostText, musterDisbandRefund } from "./client-muster-disband-refund.js";

// Playtest Run 7 (PR 6): Disband said "returns 130" and gave back about 52 -- the server credits through
// creditManpower, which stops at the pool's ceiling.
const POOL_CAP = 1_000;

// The server's creditManpower (apps/simulation/src/runtime-manpower-ceiling.ts) with no reserve overflow.
const serverCredit = (staged: number, pool: number, cap: number): number => Math.min(cap, pool + staged) - pool;

const disbandRow = (staged: number, pool: number) => {
  vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } });
  const tile: Tile = { x: 3, y: 3, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: staged, mode: "HOLD", updatedAt: 0 } };
  const actions = buildMusterActions(tile, {
    me: "me", authEmail: "a@example.com", manpowerCap: POOL_CAP, manpower: pool, musterAmountRateByTile: new Map(),
    incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(),
    activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1"
  });
  return actions.find((action) => action.id === "muster_clear");
};

describe("Disband Flag's refund", () => {
  it("equals the server's capped credit", () => {
    for (const [staged, pool] of [[130, 948], [130, 200], [150, 1_000], [150, 1_200], [0, 500]] as const) {
      expect(musterDisbandRefund(staged, pool, POOL_CAP)).toBe(Math.max(0, serverCredit(staged, pool, POOL_CAP)));
    }
  });

  it("labels the row with what actually comes back when the pool is near its cap", () => {
    const row = disbandRow(130, 948);
    expect(row?.cost).toBe("Returns 52 MP · pool near full");
    expect(row?.detail).toContain("so 78 is lost");
  });

  it("says nothing comes back when the pool is full", () => {
    expect(disbandRow(150, POOL_CAP)?.cost).toBe("Returns 0 MP · pool full");
  });

  it("keeps the plain label when the pool has room", () => {
    expect(disbandRow(130, 200)?.cost).toBe("Returns 130 MP");
    expect(musterDisbandCostText(130, 130)).toBe("Returns 130 MP");
  });
});
