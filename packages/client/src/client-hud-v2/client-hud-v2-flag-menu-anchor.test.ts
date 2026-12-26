// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { flagMenuAnchor, restoreFlagMenuAnchor } from "./client-hud-v2-flag-menu-anchor.js";

const ROW_H = 50;
const menuHtml = (statusLines: number): string =>
  `<div class="hud-v2-flag-menu"><div class="hud-v2-flag-status">${"x".repeat(statusLines)}</div>${["muster_attack", "muster_orders", "muster_call", "muster_train_regiment", "muster_clear"]
    .map((id) => `<button data-hud-v2-action="${id}"></button>`)
    .join("")}</div>`;

// happy-dom does no layout: give each row an offsetTop below a status line `statusLines` rows tall.
const layout = (bar: HTMLElement, statusLines: number): void => {
  bar.querySelectorAll<HTMLElement>("[data-hud-v2-action]").forEach((row, i) => {
    Object.defineProperty(row, "offsetTop", { configurable: true, value: (statusLines + i) * ROW_H });
    Object.defineProperty(row, "offsetHeight", { configurable: true, value: ROW_H });
  });
};

describe("the Flag menu across a repaint", () => {
  // Playtest 2026-12-26: after Train Regiment the menu jumped, and the next tap at the same spot opened Orders.
  it("keeps the row under your finger where it was when the status line grows", () => {
    const bar = document.createElement("div");
    bar.innerHTML = menuHtml(1);
    layout(bar, 1);
    const menu = bar.querySelector<HTMLElement>(".hud-v2-flag-menu")!;
    menu.scrollTop = 2 * ROW_H; // scrolled so Orders (row 1, at 100) is the first in view
    const anchor = flagMenuAnchor(bar);
    bar.innerHTML = menuHtml(2); // "1 regiment training for this flag…" adds a line
    layout(bar, 2);
    restoreFlagMenuAnchor(bar, anchor);
    const orders = bar.querySelector<HTMLElement>('[data-hud-v2-action="muster_orders"]')!;
    expect(orders.offsetTop - bar.querySelector<HTMLElement>(".hud-v2-flag-menu")!.scrollTop).toBe(ROW_H * 2 - 2 * ROW_H);
    expect(bar.querySelector<HTMLElement>(".hud-v2-flag-menu")!.scrollTop).toBe(3 * ROW_H);
  });
});
