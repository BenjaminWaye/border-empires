// @vitest-environment happy-dom
// Owner 2026-12-25: "remove the spend slider it doesn't make sense" with regiments on.
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { showMusterOrdersSheet } from "./client-muster-orders-sheet.js";
import { spendSliderFlagCap } from "./client-muster-order-spend.js";

describe("the Orders sheet's Spend slider", () => {
  afterEach(() => {
    resetClientRegiments();
    document.body.innerHTML = "";
  });

  it("shows while flags fill from the pool", () => {
    expect(spendSliderFlagCap(600)).toBe(600);
  });

  it("is gone with regiments on, and the orders clear any old limit", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] });
    expect(spendSliderFlagCap(600)).toBeUndefined();
    const onConfirm = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "", flagCap: spendSliderFlagCap(600), spendCap: 300, onConfirm });
    expect(document.querySelector("[data-muster-order-spend]")).toBeNull();
    document.querySelector<HTMLElement>("[data-muster-order-go]")!.click();
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ spendCap: 0 }));
  });
});
