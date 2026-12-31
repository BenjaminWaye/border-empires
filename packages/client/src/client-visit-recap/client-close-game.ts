// "Close app" / "Close tab" on the recap. What a page or app may close differs by platform.

import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";

/** `swipe`: iOS gives an app no way to close itself, so the recap says how instead. */
export type CloseKind = "app" | "tab" | "swipe";

export const closeKind = (): CloseKind =>
  !Capacitor.isNativePlatform() ? "tab" : Capacitor.getPlatform() === "ios" ? "swipe" : "app";

/** A tab that closes is gone well within this. */
export const CLOSE_BLOCKED_AFTER_MS = 400;

/**
 * Closes the game. On Android it leaves for the home screen rather than killing the process: the phone notifications
 * for the next manpower batches are scheduled as the app goes to the background, and an exit could cut that off.
 * Browsers only let a page close some tabs (one the player opened and browsed in is refused, without an error), so
 * `onBlocked` runs when the tab is still here afterwards.
 */
export const closeGame = (onBlocked: () => void): void => {
  if (Capacitor.isNativePlatform()) {
    void App.minimizeApp().catch(() => undefined);
    return;
  }
  window.close();
  setTimeout(onBlocked, CLOSE_BLOCKED_AFTER_MS);
};
