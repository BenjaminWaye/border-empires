// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { SCROLL_MORE_CLASS, syncScrollMore } from "./client-space-scroll-hint.js";

const box = (size: { scrollLeft?: number; clientWidth?: number; scrollWidth?: number; scrollTop?: number; clientHeight?: number; scrollHeight?: number }): HTMLElement => {
  const el = document.createElement("div");
  for (const [key, value] of Object.entries(size)) Object.defineProperty(el, key, { value, configurable: true });
  return el;
};

describe("syncScrollMore (UI review 2026-12-11)", () => {
  it("marks a row with cards hidden past its right edge, and clears it at the end", () => {
    const row = box({ scrollLeft: 0, clientWidth: 360, scrollWidth: 800 });
    syncScrollMore(row, "x");
    expect(row.classList.contains(SCROLL_MORE_CLASS)).toBe(true);
    Object.defineProperty(row, "scrollLeft", { value: 440 });
    syncScrollMore(row, "x");
    expect(row.classList.contains(SCROLL_MORE_CLASS)).toBe(false);
  });

  it("marks a letter that runs below the fold, and not one that fits", () => {
    const letter = box({ scrollTop: 0, clientHeight: 500, scrollHeight: 900 });
    syncScrollMore(letter, "y");
    expect(letter.classList.contains(SCROLL_MORE_CLASS)).toBe(true);
    const short = box({ scrollTop: 0, clientHeight: 500, scrollHeight: 500 });
    syncScrollMore(short, "y");
    expect(short.classList.contains(SCROLL_MORE_CLASS)).toBe(false);
  });
});
