// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { flagMenuAnchor, flagRowJustMoved, flagRowTops, noteMovedFlagRows, rememberPressedFlagRow, restoreFlagMenuAnchor } from "./client-hud-v2-flag-menu-anchor.js";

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

  // Six-player playtest 2027-01-05 (pt-oldphone): a tap on Call All landed on Train Regiment, which had just slid there.
  it("ignores a tap on a row that just slid under the finger, and takes one on a row that stood still", () => {
    const bar = document.createElement("div");
    paint(bar, { rows: ROWS.filter((id) => id !== "muster_orders") });
    const before = flagRowTops(bar);
    repaint(bar, {});
    noteMovedFlagRows(bar, before, 1_000);
    expect(flagRowJustMoved(rowOf(bar, "muster_train_regiment"), 1_300, 800)).toBe(true);
    expect(flagRowJustMoved(rowOf(bar, "muster_orders"), 1_300, 800)).toBe(true);
    expect(flagRowJustMoved(rowOf(bar, "muster_march"), 1_300, 800)).toBe(false);
    expect(flagRowJustMoved(rowOf(bar, "muster_train_regiment"), 1_900, 800)).toBe(false);
  });

  it("still takes Train Regiment pressed again and again", () => {
    const bar = document.createElement("div");
    paint(bar, { statusH: 20 });
    menuOf(bar).scrollTop = 70;
    rememberPressedFlagRow(bar, rowOf(bar, "muster_train_regiment"));
    const before = flagRowTops(bar);
    repaint(bar, { statusH: 40 });
    noteMovedFlagRows(bar, before, 5_000);
    expect(flagRowJustMoved(rowOf(bar, "muster_train_regiment"), 5_100, 800)).toBe(false);
  });
});

/** A phone's sheet: held at the bottom of the screen, as tall as its rows up to SHEET_MAX, and the sheet is what scrolls. */
describe("the Flag menu in a phone's sheet", () => {
  const SCREEN = 667;
  const SHEET_MAX = 413;
  const paintSheet = (bar: HTMLElement, rows: string[], above: number): void => {
    bar.innerHTML = `<div class="hud-v2-flag-menu" style="overflow-y: visible">${rows.map((id) => `<button data-hud-v2-action="${id}"></button>`).join("")}</div>`;
    const menu = menuOf(bar);
    const content = (): number => above + rows.length * ROW_H + (parseFloat(menu.style.paddingBottom) || 0);
    const top = (): number => SCREEN - Math.min(SHEET_MAX, content()) - Math.min(bar.scrollTop, Math.max(0, content() - SHEET_MAX));
    menu.getBoundingClientRect = () => ({ top: top() + above, bottom: top() + content() }) as DOMRect;
    rows.forEach((id, i) => {
      rowOf(bar, id).getBoundingClientRect = () => ({ top: top() + above + i * ROW_H, bottom: top() + above + (i + 1) * ROW_H }) as DOMRect;
    });
  };
  const without = ROWS.filter((id) => id !== "muster_call_all_regiments");

  // Round 21 (pt-predator): a regiment was called, the rows dropped by one, and the tap on Orders opened Attack.
  it("keeps every row above it in place when Call All goes", () => {
    const bar = document.body.appendChild(document.createElement("div"));
    paintSheet(bar, ROWS, 100);
    const before = flagRowTops(bar);
    const anchor = flagMenuAnchor(bar);
    paintSheet(bar, without, 100);
    expect(screenTop(bar, "muster_orders")).toBe(before.get("muster_orders")! + ROW_H);
    restoreFlagMenuAnchor(bar, anchor);
    expect(screenTop(bar, "muster_march")).toBe(before.get("muster_march"));
    expect(screenTop(bar, "muster_orders")).toBe(before.get("muster_orders"));
  });

  it("scrolls the sheet when a line above the rows comes in a full one", () => {
    const bar = document.body.appendChild(document.createElement("div"));
    paintSheet(bar, ROWS, 200);
    const before = screenTop(bar, "muster_orders");
    const anchor = flagMenuAnchor(bar);
    paintSheet(bar, ROWS, 240);
    restoreFlagMenuAnchor(bar, anchor);
    expect(screenTop(bar, "muster_orders")).toBe(before);
  });
});
