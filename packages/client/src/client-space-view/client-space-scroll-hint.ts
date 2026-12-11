// Marks a scroller while more of it is hidden past its far edge, so CSS can fade that edge: a phone's
// hand of Space cards cut off at the right, or the Court's letter running below the fold, gave no
// sign there was more (UI review 2026-12-11).
export const SCROLL_MORE_CLASS = "sv-scroll-more";

const SLACK_PX = 4;

export const syncScrollMore = (el: HTMLElement, axis: "x" | "y"): void => {
  const more = axis === "x" ? el.scrollLeft + el.clientWidth < el.scrollWidth - SLACK_PX : el.scrollTop + el.clientHeight < el.scrollHeight - SLACK_PX;
  el.classList.toggle(SCROLL_MORE_CLASS, more);
};

/** Keeps the mark in step as the element scrolls; returns the listener's remover. */
export const trackScrollMore = (el: HTMLElement, axis: "x" | "y"): (() => void) => {
  const sync = (): void => syncScrollMore(el, axis);
  el.addEventListener("scroll", sync, { passive: true });
  sync();
  // Fonts and the parchment texture can change the size after the first paint.
  const frame = typeof requestAnimationFrame === "function" ? requestAnimationFrame(sync) : undefined;
  return () => {
    el.removeEventListener("scroll", sync);
    if (frame !== undefined && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
  };
};
