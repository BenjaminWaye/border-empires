// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MUSTER_ATTACK_COST } from "@border-empires/shared";
import { musterCommitPresetAmount } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import { currentMusterOrder, hideMusterOrdersSheet, musterOrderChoices, showMusterOrdersSheet } from "./client-muster-orders-sheet.js";

afterEach(() => hideMusterOrdersSheet());

const click = (selector: string): void => document.querySelector<HTMLButtonElement>(selector)!.click();

describe("muster Orders sheet", () => {
  it("preselects the flag's current order; a march has none", () => {
    expect(currentMusterOrder("ADVANCE")).toBe("advance");
    expect(currentMusterOrder("HOLD")).toBe("stay");
    expect(currentMusterOrder("MARCH")).toBeUndefined();
  });

  // Playtest: nothing said the order runs on while the player is offline, or that the flag comes down by itself.
  it("says Clear nearby works while the player is away, for as long as the flag stands", () => {
    showMusterOrdersSheet({ x: 3, y: 4, mode: "ADVANCE", status: "", onConfirm: vi.fn() });
    expect(document.querySelector("[data-muster-order-line]")?.textContent).toMatch(/then holds\. Works while you are away, until the flag is 2 days old\.$/);
  });

  // Review of #3231: Set orders with the defaults on a marching flag sent HOLD and called the march off.
  it("on a marching flag, Set orders waits for a pick instead of sending Hold", () => {
    const onConfirm = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "MARCH", status: "", onConfirm });
    const go = document.querySelector<HTMLButtonElement>("[data-muster-order-go]")!;
    expect(go.disabled).toBe(true);
    // UI review: the disabled button looked like Set orders; it now says what it waits for.
    expect(go.textContent).toBe("Pick an order");
    go.click();
    expect(onConfirm).not.toHaveBeenCalled();
    click('[data-muster-order="stay"]');
    expect(go.textContent).toBe("Set orders");
  });

  it("leaves a besieged advancing flag's order unselected rather than switching it to Hold", () => {
    const onConfirm = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "ADVANCE", status: "", siegeReason: "Under siege", onConfirm });
    expect(document.querySelector<HTMLButtonElement>("[data-muster-order-go]")!.disabled).toBe(true);
    expect(document.querySelector(".muster-order.is-active")).toBeNull();
  });

  // Review of #3231: confirming Orders reset an advancing flag's Double (or custom) effort to Normal.
  it("keeps an advancing flag's effort, even a custom one, unless another is picked", () => {
    const onConfirm = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "ADVANCE", status: "", commitManpower: 137, onConfirm });
    expect(document.querySelector("[data-muster-order-preset].is-active")).toBeNull();
    expect(document.querySelector("[data-muster-order-info]")?.textContent).toContain("137 MP");
    click("[data-muster-order-go]");
    expect(onConfirm).toHaveBeenCalledWith({ order: "advance", commitManpower: 137, houseId: undefined, spendCap: 0 });
  });

  // Review of the flag-orders PR: Hold the border fights, so a siege greys it out too; Stay stays open.
  it("greys out every order that fights while the flag is under siege, keeping Stay", () => {
    const choices = musterOrderChoices({ siegeReason: "Under siege — free in 12s" });
    expect(choices.find((c) => c.id === "advance")?.disabledReason).toBe("Under siege — free in 12s");
    expect(choices.find((c) => c.id === "hold")?.disabledReason).toBe("Under siege — free in 12s");
    expect(choices.find((c) => c.id === "stay")?.disabledReason).toBeUndefined();
  });

  // Review of the flag-orders PR: a House out of reach was silently swapped for the first one listed.
  it("asks for a House again when the flag's target House is out of reach", () => {
    const onConfirm = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "gone", status: "", houses: [{ id: "a", name: "Ash" }], onConfirm });
    const go = document.querySelector<HTMLButtonElement>("[data-muster-order-go]")!;
    expect(go.disabled).toBe(true);
    go.click();
    expect(onConfirm).not.toHaveBeenCalled();
    click('[data-muster-order-house="a"]');
    click("[data-muster-order-go]");
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ order: "losses", houseId: "a" }));
  });

  // Review of the flag-orders PR: on a 155 MP flag the 10 MP slider stopped at 150, so "No limit" was unreachable.
  it("can always reach No limit, whatever the flag's size", () => {
    const onConfirm = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "", flagCap: 155, spendCap: 100, onConfirm });
    const slider = document.querySelector<HTMLInputElement>("[data-muster-order-spend]")!;
    slider.value = slider.max;
    slider.dispatchEvent(new Event("input"));
    expect(document.querySelector("[data-muster-order-spend-value]")?.textContent).toBe("No limit");
    click("[data-muster-order-go]");
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ spendCap: 0 }));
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
    expect(onConfirm).toHaveBeenCalledWith({ order: "advance", commitManpower: musterCommitPresetAmount("extra", MUSTER_ATTACK_COST), houseId: undefined, spendCap: 0 });
    expect(document.querySelector(".muster-orders-overlay")).toBeNull();
  });

  it("adds the supply-trade note to an attacking order's line only", () => {
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "", attackNote: "Auto-attacks on a House you trade with end those supply trades.", onConfirm: vi.fn() });
    const info = document.querySelector("[data-muster-order-info]")!;
    expect(info.textContent).toBe("");
    click('[data-muster-order="advance"]');
    expect(info.textContent).toContain("end those supply trades");
  });

  it("offers Inflict losses only with a House in reach, and sends the House picked", () => {
    expect(musterOrderChoices({ houses: [] }).find((c) => c.id === "losses")?.disabledReason).toBe("No rival House's land in reach");
    const onConfirm = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "", houses: [{ id: "a", name: "Ash" }, { id: "b", name: "Birch" }], onConfirm });
    const houses = document.querySelector<HTMLElement>("[data-muster-order-houses]")!;
    expect(houses.hidden).toBe(true);
    click('[data-muster-order="losses"]');
    expect(houses.hidden).toBe(false);
    click('[data-muster-order-house="b"]');
    click("[data-muster-order-go]");
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ order: "losses", houseId: "b" }));
  });

  it("preselects the flag's current order and House", () => {
    expect(currentMusterOrder("ADVANCE", "TOWNS")).toBe("towns");
    expect(currentMusterOrder("ADVANCE", "LOSSES")).toBe("losses");
    expect(currentMusterOrder("HOLD", "BORDER")).toBe("hold");
  });

  it("sets a spending limit below the flag's size, and none at its full size", () => {
    const onConfirm = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "", flagCap: 600, spendCap: 300, onConfirm });
    const slider = document.querySelector<HTMLInputElement>("[data-muster-order-spend]")!;
    expect(slider.value).toBe("300");
    expect(document.querySelector("[data-muster-order-spend-value]")?.textContent).toBe("Up to 300 MP");
    slider.value = "600";
    slider.dispatchEvent(new Event("input"));
    expect(document.querySelector("[data-muster-order-spend-value]")?.textContent).toBe("No limit");
    click("[data-muster-order-go]");
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ spendCap: 0 }));
  });

  it("is not the effort sheet the battle screen watches for", () => {
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "Holding.", onConfirm: vi.fn() });
    expect(document.querySelector(".effort-confirm-overlay")).toBeNull();
  });

  // Owner feedback 2026-12-08: the map must preview what the picked order goes after.
  it("reports the picked order and House for the map preview, and clears it on close", () => {
    const onPreview = vi.fn();
    showMusterOrdersSheet({ x: 3, y: 4, mode: "ADVANCE", focus: "TOWNS", status: "", houses: [{ id: "a", name: "Ash" }], onConfirm: vi.fn(), onPreview });
    expect(onPreview).toHaveBeenLastCalledWith("towns", undefined);
    click('[data-muster-order="losses"]');
    expect(onPreview).toHaveBeenLastCalledWith("losses", "a");
    click("[data-muster-order-cancel]");
    expect(onPreview).toHaveBeenLastCalledWith(undefined, undefined);
  });

  // Owner 2026-12-09: one panel previews the order as you pick, saying what the map marks.
  it("shows the picked order's line and what the map marks for it", () => {
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "", onConfirm: vi.fn(), onPreview: (order) => (order === "advance" ? "Marked: 2 tiles" : undefined) });
    const preview = document.querySelector<HTMLElement>("[data-muster-order-preview]")!;
    expect(preview.hidden).toBe(true);
    click('[data-muster-order="advance"]');
    expect(document.querySelector("[data-muster-order-line]")?.textContent).toMatch(/^Attacks Insurgents/);
    expect(preview.hidden).toBe(false);
    expect(preview.textContent).toBe("Marked: 2 tiles");
    expect(document.querySelector("[data-muster-order-go]")?.textContent).toBe("Set orders");
  });

  // Review of the panel rework: one Escape closed the panel and also ran the map's Escape (cancelling captures).
  it("closes on Escape without passing it on to the map", () => {
    const onCancel = vi.fn();
    const onWindow = vi.fn();
    window.addEventListener("keydown", onWindow);
    showMusterOrdersSheet({ x: 3, y: 4, mode: "HOLD", status: "", onConfirm: vi.fn(), onCancel });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    window.removeEventListener("keydown", onWindow);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onWindow).not.toHaveBeenCalled();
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
