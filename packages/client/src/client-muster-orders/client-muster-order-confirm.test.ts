// @vitest-environment happy-dom
// Owner feedback 2026-12-08: "a separate confirm order screen" that shows the order's effect on the map.
import { afterEach, describe, expect, it, vi } from "vitest";
import { hideMusterOrderConfirm, showMusterOrderConfirm } from "./client-muster-order-confirm.js";

const open = () => {
  const onConfirm = vi.fn();
  const onBack = vi.fn();
  showMusterOrderConfirm({ title: "Take towns · flag (3, 4)", line: "Ringed: 2 enemy towns in sight.", onConfirm, onBack });
  return { onConfirm, onBack };
};

describe("Orders confirm step", () => {
  afterEach(() => hideMusterOrderConfirm());

  it("says what is ringed, in a bar that leaves the map free", () => {
    open();
    const dock = document.querySelector<HTMLElement>(".muster-order-confirm")!;
    expect(dock.textContent).toContain("Take towns · flag (3, 4)");
    expect(dock.textContent).toContain("Ringed: 2 enemy towns in sight.");
    expect(document.querySelector(".muster-orders-overlay")).toBeNull();
  });

  it("confirms once, and closes", () => {
    const { onConfirm, onBack } = open();
    document.querySelector<HTMLButtonElement>("[data-muster-order-confirm-go]")!.click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onBack).not.toHaveBeenCalled();
    expect(document.querySelector(".muster-order-confirm")).toBeNull();
  });

  it("goes back on Back and on Escape", () => {
    const first = open();
    document.querySelector<HTMLButtonElement>("[data-muster-order-confirm-back]")!.click();
    expect(first.onBack).toHaveBeenCalledTimes(1);
    const second = open();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(second.onBack).toHaveBeenCalledTimes(1);
    expect(second.onConfirm).not.toHaveBeenCalled();
  });
});
