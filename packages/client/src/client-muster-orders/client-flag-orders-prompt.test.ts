// @vitest-environment happy-dom
// Owner 2026-12-09: a flag a plain Launch Attack raised gets a "Give orders" prompt.
import { afterEach, describe, expect, it, vi } from "vitest";
import { FLAG_ORDERS_PROMPT_MS, hideFlagOrdersPrompt, showFlagOrdersPrompt } from "./client-flag-orders-prompt.js";

describe("Give orders prompt", () => {
  afterEach(() => {
    hideFlagOrdersPrompt();
    vi.useRealTimers();
  });

  it("opens the flag's orders on Give orders and goes away", () => {
    const onOpen = vi.fn();
    expect(showFlagOrdersPrompt(16, 10, onOpen)).toBe(true);
    expect(document.querySelector(".flag-orders-prompt")?.textContent).toContain("Flag raised at (16, 10)");
    document.querySelector<HTMLButtonElement>("[data-flag-orders-prompt-open]")!.click();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".flag-orders-prompt")).toBeNull();
  });

  it("can be dismissed, and goes by itself after a while", () => {
    vi.useFakeTimers();
    const onOpen = vi.fn();
    showFlagOrdersPrompt(1, 2, onOpen);
    document.querySelector<HTMLButtonElement>("[data-flag-orders-prompt-close]")!.click();
    expect(document.querySelector(".flag-orders-prompt")).toBeNull();
    showFlagOrdersPrompt(1, 2, onOpen);
    vi.advanceTimersByTime(FLAG_ORDERS_PROMPT_MS + 1);
    expect(document.querySelector(".flag-orders-prompt")).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("shows one prompt at a time: a newer flag replaces it", () => {
    showFlagOrdersPrompt(1, 2, vi.fn());
    showFlagOrdersPrompt(3, 4, vi.fn());
    expect(document.querySelectorAll(".flag-orders-prompt")).toHaveLength(1);
    expect(document.querySelector(".flag-orders-prompt")?.textContent).toContain("(3, 4)");
  });
});
