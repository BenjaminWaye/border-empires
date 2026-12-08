import { describe, expect, it } from "vitest";
import type { MusterState } from "@border-empires/shared";
import { musterOrderFields } from "./muster-order-fields.js";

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

  it("drops the focus on a new mode, and clears it with NONE; spendCap 0 clears the limit", () => {
    const previous = flag({ focus: "TOWNS", spendCap: 200 });
    expect(musterOrderFields({ x: 0, y: 0, mode: "HOLD" }, previous, "me")).toEqual({ ok: true, fields: { spendCap: 200 } });
    expect(musterOrderFields({ x: 0, y: 0, mode: "ADVANCE", focus: "NONE", spendCap: 0 }, previous, "me")).toEqual({ ok: true, fields: {} });
  });
});
