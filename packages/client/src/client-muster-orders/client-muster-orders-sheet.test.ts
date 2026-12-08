// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { currentMusterOrder, hideMusterOrdersSheet, musterOrderChoices, showMusterOrdersSheet } from "./client-muster-orders-sheet.js";

afterEach(() => hideMusterOrdersSheet());

const click = (selector: string): void => document.querySelector<HTMLButtonElement>(selector)!.click();

describe("muster Orders sheet", () => {
  it("preselects the flag's current order; a march has none, so Hold", () => {
    expect(currentMusterOrder("ADVANCE")).toBe("advance");
    expect(currentMusterOrder("HOLD")).toBe("hold");
    expect(currentMusterOrder("MARCH")).toBe("hold");
  });

  it("greys out the attacking order while the flag is under siege, keeping Hold", () => {
    const choices = musterOrderChoices({ siegeReason: "Under siege — free in 12s" });
    expect(choices.find((c) => c.id === "advance")?.disabledReason).toBe("Under siege — free in 12s");
    expect(choices.find((c) => c.id === "hold")?.disabledReason).toBeUndefined();
  });

  it("asks for effort only for an order that attacks, and confirms with the chosen order and effort", () => {
    const onConfirm = vi.fn();
    expect(showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "Holding.", onConfirm })).toBe(true);
    const effort = document.querySelector<HTMLElement>("[data-muster-order-effort]")!;
    expect(effort.hidden).toBe(true);
    click('[data-muster-order="advance"]');
    expect(effort.hidden).toBe(false);
    click('[data-muster-order-preset="extra"]');
    click("[data-muster-order-go]");
    expect(onConfirm).toHaveBeenCalledWith("advance", "extra");
    expect(document.querySelector(".muster-orders-overlay")).toBeNull();
  });

  it("adds the supply-trade note to an attacking order's line only", () => {
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "", attackNote: "Auto-attacks on a House you trade with end those supply trades.", onConfirm: vi.fn() });
    const info = document.querySelector("[data-muster-order-info]")!;
    expect(info.textContent).toBe("");
    click('[data-muster-order="advance"]');
    expect(info.textContent).toContain("end those supply trades");
  });

  it("is not the effort sheet the battle screen watches for", () => {
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "Holding.", onConfirm: vi.fn() });
    expect(document.querySelector(".effort-confirm-overlay")).toBeNull();
  });

  it("cancels without confirming", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "ADVANCE", status: "", onConfirm, onCancel });
    click("[data-muster-order-cancel]");
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });
});
