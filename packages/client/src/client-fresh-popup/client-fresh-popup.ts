// A popup nobody asked for must not take the tap meant for what was there before it. The notice gate
// (client-notice-gate.ts) keeps one from appearing during a press, but the next finger may already be on its way
// down: three popups took pt-grandparent's taps in one session (playtest 2026-12-30). For its first moment such a
// popup lets taps through to what it landed on.
import "./client-fresh-popup.css";

export const POPUP_SETTLING_CLASS = "popup-settling";
/** The envoy card's own guard is as long (AI_ENVOY_SETTLE_MS). */
export const POPUP_SETTLE_MS = 700;

const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

/** Call when `el` comes on screen by itself, not when the player opened it. */
export const settleFreshPopup = (el: HTMLElement): void => {
  const running = timers.get(el);
  if (running !== undefined) clearTimeout(running);
  el.classList.add(POPUP_SETTLING_CLASS);
  timers.set(el, setTimeout(() => {
    timers.delete(el);
    el.classList.remove(POPUP_SETTLING_CLASS);
  }, POPUP_SETTLE_MS));
};
