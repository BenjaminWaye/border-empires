// Keeps the Flag menu's rows where they were on screen across a repaint of the same tile.
//
// The tile bar is rewritten whenever its HTML changes, which put the menu back at the top, and a status line
// that grew (Train Regiment adds "1 regiment training for this flag…") pushed every row down. The next tap
// at the same spot then hit a different row (playtest 2026-12-26: after Train Regiment the tap opened Orders).
//
// Positions are read on screen, not from offsetTop: that counts from the panel, whose top moves up when the
// regiment chips above the menu wrap onto a new line (2026-12-29: a repeated Train Regiment disbanded the flag).

const MENU = ".hud-v2-flag-menu";
const ROW = "[data-hud-v2-action], [data-hud-v2-panel]";

export type FlagMenuAnchor = { rowKey: string; screenTop: number; scrollTop: number };

const rowKey = (row: Element): string => row.getAttribute("data-hud-v2-action") ?? `panel:${row.getAttribute("data-hud-v2-panel") ?? ""}`;

/** Remembers the menu row just pressed, so repaints hold that one still for the next press. */
export const rememberPressedFlagRow = (bar: HTMLElement, target: Element): void => {
  const row = target.closest(MENU) ? target.closest(ROW) : null;
  if (row) bar.dataset.pressedFlagRow = rowKey(row);
};

/** The row last pressed while it is in view, else the first row in view, and where it sits on screen. */
export const flagMenuAnchor = (bar: HTMLElement): FlagMenuAnchor | undefined => {
  const menu = bar.querySelector<HTMLElement>(MENU);
  if (!menu) return undefined;
  const view = menu.getBoundingClientRect();
  const rows = Array.from(menu.querySelectorAll<HTMLElement>(ROW));
  const inView = rows.filter((r) => {
    const rect = r.getBoundingClientRect();
    return rect.bottom > view.top && rect.top < view.bottom;
  });
  const row = inView.find((r) => rowKey(r) === bar.dataset.pressedFlagRow) ?? inView[0] ?? rows[0];
  return row ? { rowKey: rowKey(row), screenTop: row.getBoundingClientRect().top, scrollTop: menu.scrollTop } : undefined;
};

/** Scrolls the new menu so the anchored row sits where it was; by the old scroll when that row is gone. */
export const restoreFlagMenuAnchor = (bar: HTMLElement, anchor: FlagMenuAnchor | undefined): void => {
  const menu = bar.querySelector<HTMLElement>(MENU);
  if (!menu || !anchor) return;
  const row = Array.from(menu.querySelectorAll<HTMLElement>(ROW)).find((r) => rowKey(r) === anchor.rowKey);
  menu.scrollTop = row ? Math.max(0, menu.scrollTop + row.getBoundingClientRect().top - anchor.screenTop) : anchor.scrollTop;
};
