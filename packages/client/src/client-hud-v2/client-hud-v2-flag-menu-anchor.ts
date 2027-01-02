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
  if (row) holdInPhoneSheet(bar, menu, row, anchor.screenTop);
};

/**
 * On a phone the menu doesn't scroll: the whole sheet does, and it is held at its bottom. A called regiment took Call All
 * away, every row dropped by one, and a tap on Orders opened Attack, two days in a row (round 21, pt-predator). The sheet
 * scrolls by what is left, and keeps the lost row's room at its foot until it is opened anew.
 */
const holdInPhoneSheet = (bar: HTMLElement, menu: HTMLElement, row: HTMLElement, screenTop: number): void => {
  if (getComputedStyle(menu).overflowY !== "visible") return;
  const off = (): number => row.getBoundingClientRect().top - screenTop;
  if (Math.abs(off()) >= 1) bar.scrollTop = Math.max(0, bar.scrollTop + off());
  if (off() < 1) return;
  menu.style.paddingBottom = `${Math.round(off())}px`;
  if (off() >= 1) bar.scrollTop += off();
};

// Only one row can be held still; the others move when a line or row comes or goes. Six-player playtest 2027-01-05
// (pt-oldphone): the garrison finished as they tapped Call All 4, Train Regiment slid under the finger, 100 manpower gone.
/** A row that stands still to the eye: less than this, in px. */
const ROW_STILL_PX = 8;
let movedRows = new Set<string>();
let rowsMovedAt = -Infinity;

/** Where each menu row sits on screen, by its key. */
export const flagRowTops = (bar: HTMLElement): ReadonlyMap<string, number> =>
  new Map(Array.from(bar.querySelectorAll<HTMLElement>(`${MENU} :is(${ROW})`), (row) => [rowKey(row), row.getBoundingClientRect().top]));

/** After a repaint of the same flag: remembers which rows now stand somewhere else, or are new. */
export const noteMovedFlagRows = (bar: HTMLElement, before: ReadonlyMap<string, number>, now: number): void => {
  if (before.size === 0) return;
  const moved = Array.from(flagRowTops(bar)).filter(([key, top]) => Math.abs(top - (before.get(key) ?? Infinity)) > ROW_STILL_PX);
  if (moved.length === 0) return;
  movedRows = new Set(moved.map(([key]) => key));
  rowsMovedAt = now;
};

/** True while a tap on this row was most likely aimed at the one that stood there before. */
export const flagRowJustMoved = (target: Element, now: number, graceMs: number): boolean => {
  const row = target.closest(MENU) ? target.closest(ROW) : null;
  return row !== null && now - rowsMovedAt < graceMs && movedRows.has(rowKey(row));
};
