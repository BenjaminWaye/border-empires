// Keeps the Flag menu's rows where they were across a repaint of the same tile.
//
// The tile bar is rewritten whenever its HTML changes, which put the menu back at the top, and a status line
// that grew (Train Regiment adds "1 regiment training for this flag…") pushed every row down. The next tap
// at the same spot then hit a different row (playtest 2026-12-26: after Train Regiment the tap opened Orders).

const MENU = ".hud-v2-flag-menu";
const ROW = "[data-hud-v2-action], [data-hud-v2-panel]";

export type FlagMenuAnchor = { rowKey: string; offset: number; scrollTop: number };

const rowKey = (row: Element): string => row.getAttribute("data-hud-v2-action") ?? `panel:${row.getAttribute("data-hud-v2-panel") ?? ""}`;

/** The first row still in view, and how far below the menu's top edge it sits. */
export const flagMenuAnchor = (bar: HTMLElement): FlagMenuAnchor | undefined => {
  const menu = bar.querySelector<HTMLElement>(MENU);
  if (!menu) return undefined;
  const rows = Array.from(menu.querySelectorAll<HTMLElement>(ROW));
  const row = rows.find((r) => r.offsetTop + r.offsetHeight > menu.scrollTop) ?? rows[0];
  return row ? { rowKey: rowKey(row), offset: row.offsetTop - menu.scrollTop, scrollTop: menu.scrollTop } : undefined;
};

/** Scrolls the new menu so the anchored row sits where it was; by the old scroll when that row is gone. */
export const restoreFlagMenuAnchor = (bar: HTMLElement, anchor: FlagMenuAnchor | undefined): void => {
  const menu = bar.querySelector<HTMLElement>(MENU);
  if (!menu || !anchor) return;
  const row = Array.from(menu.querySelectorAll<HTMLElement>(ROW)).find((r) => rowKey(r) === anchor.rowKey);
  menu.scrollTop = row ? Math.max(0, row.offsetTop - anchor.offset) : anchor.scrollTop;
};
