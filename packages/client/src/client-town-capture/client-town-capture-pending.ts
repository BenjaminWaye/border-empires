// Town captures after the first one no longer open a full-screen card by themselves: the card took over the screen
// mid-action (owner feedback, 2026-12-04). The very first capture of a town that survives still shows it, so a new
// player learns what a town gives them. Later captures put a tappable mark on the town's nameplate
// (client-town-nameplates.ts) and a note on its Towns row; either opens the same card. The mark goes once it is
// opened, or once the town is no longer yours.

import { showTownCaptureOverlay, type TownCaptureInfo } from "./client-town-capture.js";

/** Set once the first capture card has shown on this device. */
export const TOWN_CAPTURE_FIRST_CARD_STORAGE_KEY = "be-town-capture-first-card-shown";
/** Oldest unread captures drop off past this, so a long conquest doesn't hold an unbounded list. */
export const MAX_UNREAD_TOWN_CAPTURES = 12;

type FlagStorage = Pick<Storage, "getItem" | "setItem">;
export type TownCaptureAnnounceDeps = { show: (info: TownCaptureInfo) => void; storage: FlagStorage | undefined };

const browserStorage = (): FlagStorage | undefined => {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
};

const defaultDeps = (): TownCaptureAnnounceDeps => ({ show: showTownCaptureOverlay, storage: browserStorage() });

const unread = new Map<string, TownCaptureInfo>();
const keyOf = (x: number, y: number): string => `${x},${y}`;

const firstCardShown = (storage: FlagStorage | undefined): boolean => {
  try {
    return storage?.getItem(TOWN_CAPTURE_FIRST_CARD_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
};

const markFirstCardShown = (storage: FlagStorage | undefined): void => {
  try {
    storage?.setItem(TOWN_CAPTURE_FIRST_CARD_STORAGE_KEY, "1");
  } catch {
    // Private mode or a full quota: the card shows again next capture, which is harmless.
  }
};

/**
 * A town just became yours. The first capture shows the full card; later ones only mark the town's nameplate.
 * A razed settlement leaves no town to carry the mark, so after the first card it shows nothing (the map's
 * capture effect still plays). Its card has no town to teach about, so it doesn't count as the first card: the
 * next town that survives still shows it.
 */
export const announceTownCapture = (info: TownCaptureInfo, deps: TownCaptureAnnounceDeps = defaultDeps()): void => {
  if (!firstCardShown(deps.storage)) {
    if (!info.destroyed) markFirstCardShown(deps.storage);
    deps.show(info);
    return;
  }
  if (info.destroyed) return;
  const key = keyOf(info.x, info.y);
  unread.delete(key);
  unread.set(key, info);
  while (unread.size > MAX_UNREAD_TOWN_CAPTURES) {
    const oldest = unread.keys().next().value;
    if (oldest === undefined) break;
    unread.delete(oldest);
  }
};

/** Whether the town at this tile key (`x,y`) carries an unread capture mark. */
export const hasUnreadTownCapture = (tileKey: string): boolean => unread.has(tileKey);

/** Opens the capture card for the town's mark and clears it. False when there was none. */
export const openUnreadTownCapture = (tileKey: string, show: (info: TownCaptureInfo) => void = showTownCaptureOverlay): boolean => {
  const info = unread.get(tileKey);
  if (!info) return false;
  unread.delete(tileKey);
  show(info);
  return true;
};

/** The town is no longer yours: its mark no longer applies. */
export const forgetUnreadTownCapture = (tileKey: string): void => {
  unread.delete(tileKey);
};

/** Tests only. */
export const resetUnreadTownCapturesForTests = (): void => {
  unread.clear();
};
