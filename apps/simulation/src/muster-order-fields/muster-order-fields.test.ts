import { describe, expect, it } from "vitest";
import type { MusterState } from "@border-empires/shared";
import { keptAwaitingOrders, musterOrderFields } from "./muster-order-fields.js";

const flag = (extra: Partial<MusterState>): MusterState => ({ ownerId: "me", amount: 0, mode: "ADVANCE", updatedAt: 0, ...extra });

describe("SET_MUSTER standing-order fields", () => {
  it("sets a focus that goes with the mode, with its House", () => {
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "them", spendCap: 300 }, undefined, "me"))
      .toEqual({ ok: true, fields: { focus: "LOSSES", focusOwnerId: "them", spendCap: 300 } });
    expect(musterOrderFields({ x: 0, y: 0, mode: "HOLD", focus: "BORDER" }, undefined, "me")).toEqual({ ok: true, fields: { focus: "BORDER" } });
  });

  it("refuses a focus that doesn't go with the mode, Inflict losses without a House, or on your own House", () => {
    expect(musterOrderFields({ x: 0, y: 0, mode: "HOLD", focus: "TOWNS" }, undefined, "me").ok).toBe(false);
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "BORDER" }, undefined, "me").ok).toBe(false);
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "LOSSES" }, undefined, "me").ok).toBe(false);
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "me" }, undefined, "me").ok).toBe(false);
  });

  it("keeps the orders on a re-send with the same mode and no focus (the commit card's re-send)", () => {
    const previous = flag({ focus: "LOSSES", focusOwnerId: "them", spendCap: 200 });
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", commitManpower: 90 }, previous, "me"))
      .toEqual({ ok: true, fields: { focus: "LOSSES", focusOwnerId: "them", spendCap: 200 } });
  });

  // Review of the flag-orders PR: an effort change dropped the House a Take towns flag was digging into,
  // so the next search could open a second war with another House.
  it("keeps a Take towns flag's pinned House when kept or sent again", () => {
    const previous = flag({ focus: "TOWNS", focusOwnerId: "them" });
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", commitManpower: 90 }, previous, "me")).toEqual({ ok: true, fields: { focus: "TOWNS", focusOwnerId: "them" } });
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "TOWNS" }, previous, "me")).toEqual({ ok: true, fields: { focus: "TOWNS", focusOwnerId: "them" } });
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "TOWNS" }, flag({ focus: "LOSSES", focusOwnerId: "them" }), "me")).toEqual({ ok: true, fields: { focus: "TOWNS" } });
  });

  it("drops the focus on a new mode, and clears it with NONE; spendCap 0 clears the limit", () => {
    const previous = flag({ focus: "TOWNS", spendCap: 200 });
    expect(musterOrderFields({ x: 0, y: 0, mode: "HOLD" }, previous, "me")).toEqual({ ok: true, fields: { spendCap: 200 } });
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "NONE", spendCap: 0 }, previous, "me")).toEqual({ ok: true, fields: {} });
  });

  // Review of the flag-orders PR: a march dropped the player's limit for good; the tick ignores it while marching instead.
  it("keeps the spending limit through a march", () => {
    expect(musterOrderFields({ x: 0, y: 0, mode: "MARCH", targetX: 5, targetY: 5 }, flag({ mode: "HOLD", spendCap: 200 }), "me")).toEqual({ ok: true, fields: { spendCap: 200 } });
  });

  // Review of the flag-orders PR: a kept Inflict losses order went on naming a House that had become an ally.
  it("drops a kept Inflict losses order whose House can no longer be targeted", () => {
    const previous = flag({ focus: "LOSSES", focusOwnerId: "now-ally" });
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", commitManpower: 90 }, previous, "me", () => false)).toEqual({ ok: true, fields: {} });
  });

  // Review of the flag-orders PR: any id was accepted, so an ally (or no House at all) could be named.
  it("refuses Inflict losses on a House that can't be targeted", () => {
    const targetable = (id: string): boolean => id === "rival";
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "ally" }, undefined, "me", targetable).ok).toBe(false);
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "rival" }, undefined, "me", targetable).ok).toBe(true);
  });
});

// Review of #3362: an awaiting-orders flag's refill is paused, so the commit card's Save that raises the commitment
// kept the mark and the flag never filled. Raising the commitment drops the mark; re-staging the same amount keeps it.
describe("keptAwaitingOrders", () => {
  const awaiting: MusterState = { ownerId: "p", mode: "HOLD", amount: 40, updatedAt: 0, commitManpower: 150, awaitingOrders: { at: 1 } } as MusterState;
  it("keeps the mark through a Save that does not raise the commitment", () => {
    expect(keptAwaitingOrders({ x: 0, y: 0, mode: "HOLD", commitManpower: 150 } as never, awaiting)).toEqual({ awaitingOrders: { at: 1 } });
    expect(keptAwaitingOrders({ x: 0, y: 0, mode: "HOLD" } as never, awaiting)).toEqual({ awaitingOrders: { at: 1 } });
  });
  it("drops the mark when the Save raises the commitment, so the flag fills again", () => {
    expect(keptAwaitingOrders({ x: 0, y: 0, mode: "HOLD", commitManpower: 400 } as never, awaiting)).toEqual({});
  });
});
