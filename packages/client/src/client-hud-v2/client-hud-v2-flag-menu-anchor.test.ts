// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { flagMenuAnchor, rememberPressedFlagRow, restoreFlagMenuAnchor } from "./client-hud-v2-flag-menu-anchor.js";

const ROW_H = 44;
const MENU_TOP = 340;
const MENU_H = 152;
const ROWS = ["muster_march", "muster_orders", "muster_call_regiment", "muster_call_all_regiments", "muster_train_regiment", "muster_clear"];

const menuOf = (bar: HTMLElement): HTMLElement => bar.querySelector<HTMLElement>(".hud-v2-flag-menu")!;
const rowOf = (bar: HTMLElement, id: string): HTMLElement => bar.querySelector<HTMLElement>(`[data-hud-v2-action="${id}"]`)!;
const screenTop = (bar: HTMLElement, id: string): number => rowOf(bar, id).getBoundingClientRect().top;

/**
 * Paints the bar and gives it the layout happy-dom doesn't do. As on screen, the menu box stays put (the panel
 * is held at its bottom) while `aboveMenu`, the height of what stands over it in the panel, moves the panel's
 * top and so every row's offsetTop. `statusH` is a line inside the menu, above its rows.
 */
const paint = (bar: HTMLElement, { rows = ROWS, aboveMenu = 60, statusH = 0 }: { rows?: string[]; aboveMenu?: number; statusH?: number } = {}): void => {
  bar.innerHTML = `<div class="hud-v2-flag-menu">${rows.map((id) => `<button data-hud-v2-action="${id}"></button>`).join("")}</div>`;
  const menu = menuOf(bar);
  menu.getBoundingClientRect = () => ({ top: MENU_TOP, bottom: MENU_TOP + MENU_H }) as DOMRect;
  rows.forEach((id, i) => {
    const row = rowOf(bar, id);
    const inMenu = statusH + i * ROW_H;
    Object.defineProperty(row, "offsetTop", { configurable: true, value: aboveMenu + inMenu });
    Object.defineProperty(row, "offsetHeight", { configurable: true, value: ROW_H });
    row.getBoundingClientRect = () => ({ top: MENU_TOP + inMenu - menu.scrollTop, bottom: MENU_TOP + inMenu - menu.scrollTop + ROW_H }) as DOMRect;
  });
};
const repaint = (bar: HTMLElement, layout: Parameters<typeof paint>[1]): void => {
  const anchor = flagMenuAnchor(bar);
  paint(bar, layout);
  restoreFlagMenuAnchor(bar, anchor);
};

describe("the Flag menu across a repaint", () => {
  // Playtest 2026-12-26: after Train Regiment the menu jumped, and the next tap at the same spot opened Orders.
  it("keeps the rows where they were when the status line grows", () => {
    const bar = document.createElement("div");
    paint(bar, { statusH: 20 });
    menuOf(bar).scrollTop = 70;
    const before = screenTop(bar, "muster_train_regiment");
    repaint(bar, { statusH: 40 });
    expect(screenTop(bar, "muster_train_regiment")).toBe(before);
  });

  // 2026-12-29: the chips' second line grew the panel, the menu scrolled by as much, and Disband Flag stood under the next tap.
  it("doesn't scroll when the regiment chips above the menu wrap onto a new line", () => {
    const bar = document.createElement("div");
    paint(bar);
    menuOf(bar).scrollTop = 60;
    const before = screenTop(bar, "muster_train_regiment");
    repaint(bar, { aboveMenu: 98 });
    expect(menuOf(bar).scrollTop).toBe(60);
    expect(screenTop(bar, "muster_train_regiment")).toBe(before);
  });

  it("holds the pressed row still when a row above it comes or goes", () => {
    const bar = document.createElement("div");
    const without = ROWS.filter((id) => id !== "muster_call_all_regiments");
    paint(bar, { rows: without });
    menuOf(bar).scrollTop = 60;
    rememberPressedFlagRow(bar, rowOf(bar, "muster_train_regiment"));
    const before = screenTop(bar, "muster_train_regiment");
    repaint(bar, { rows: ROWS });
    expect(screenTop(bar, "muster_train_regiment")).toBe(before);
  });
});
