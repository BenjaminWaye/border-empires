import { describe, expect, it } from "vitest";

import { WAYSTATION_DROP_COSMETIC_IDS } from "@border-empires/shared";

import { decideWaystationDrop } from "../waystation-cosmetic-drop/waystation-cosmetic-drop.js";
import { createAccountCosmeticsService } from "./account-cosmetics-service.js";
import { InMemoryAccountCosmeticsStore } from "./account-cosmetics-store.js";

const build = () => {
  const store = new InMemoryAccountCosmeticsStore();
  const broadcasts: unknown[] = [];
  let tick = 0;
  const service = createAccountCosmeticsService({ store, broadcastToAll: (payload) => broadcasts.push(payload), sendToPlayer: () => {}, now: () => (tick += 10_000) });
  const send = async (message: Parameters<typeof service.handleClientMessage>[1]) => {
    const replies: unknown[] = [];
    await service.handleClientMessage("p1", message, (payload) => replies.push(payload));
    return replies;
  };
  return { service, broadcasts, send };
};

// The Void Legion set (owner decision 2026-12-23): one purchase, three pieces, each shown slot by slot.
describe("account cosmetics: the Void Legion set", () => {
  it("grants all three pieces and lets the buyer show each, the buildings in their own slot, which every player is told", async () => {
    const { service, broadcasts, send } = build();
    const outcome = await service.grantProduct("p1", "set-void-legion", "order-1");
    expect(outcome).toMatchObject({ ok: true, newlyGranted: true });
    expect(outcome.ok && [...outcome.owned].sort()).toEqual(["ancillaries-void-plate", "buildings-void-legion", "flag-void-legion"]);
    await send({ type: "SET_COSMETIC", slot: "buildings", cosmeticId: "buildings-void-legion" });
    await send({ type: "SET_COSMETIC", slot: "musterFlag", cosmeticId: "flag-void-legion" });
    expect(service.shownSelections()).toEqual({ p1: { buildings: "buildings-void-legion", musterFlag: "flag-void-legion" } });
    expect(broadcasts.length).toBeGreaterThan(0);
    // A refund takes back only what the order gave.
    await service.revokeProduct("p1", "set-void-legion", "order-1");
    expect(service.shownSelections()).toEqual({});
  });

  it("refuses a buildings look the account does not own, or in the wrong slot", async () => {
    const { send } = build();
    expect(((await send({ type: "SET_COSMETIC", slot: "buildings", cosmeticId: "buildings-void-legion" }))[0] as { code: string }).code).toBe("COSMETIC_NOT_OWNED");
    expect(((await send({ type: "SET_COSMETIC", slot: "buildings", cosmeticId: "flag-void-legion" }))[0] as { code: string }).code).toBe("COSMETIC_INVALID");
  });

  it("can drop each new piece from a waystation", () => {
    for (const id of ["flag-void-legion", "buildings-void-legion"] as const) {
      expect(WAYSTATION_DROP_COSMETIC_IDS).toContain(id);
      // A first drop is guaranteed, so a fresh account gets the only piece in the pool.
      const decision = decideWaystationDrop({ seasonId: "s1", playerId: "p1", x: 1, y: 2, activatedAt: 1, grants: [], pool: [id] });
      expect(decision).toMatchObject({ kind: "drop", cosmeticId: id });
    }
  });
});
