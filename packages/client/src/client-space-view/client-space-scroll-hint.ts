// Marks a scroller while more of it is hidden past its far edge, so CSS can fade that edge: a phone's
// hand of Space cards cut off at the right, or the Court's letter running below the fold, gave no
// sign there was more (UI review 2026-12-11).
export const SCROLL_MORE_CLASS = "sv-scroll-more";

const SLACK_PX = 4;

export const syncScrollMore = (el: HTMLElement, axis: "x" | "y"): void => {
  const more = axis === "x" ? el.scrollLeft + el.clientWidth < el.scrollWidth - SLACK_PX : el.scrollTop + el.clientHeight < el.scrollHeight - SLACK_PX;
  el.classList.toggle(SCROLL_MORE_CLASS, more);
};

/**
 * Keeps the mark in step as the element scrolls, resizes (a phone rotating) or its content grows (an error
 * line, late web fonts); returns the remover.
 */
export const trackScrollMore = (el: HTMLElement, axis: "x" | "y"): (() => void) => {
  let live = true;
  const sync = (): void => {
    if (live) syncScrollMore(el, axis);
  };
  el.addEventListener("scroll", sync, { passive: true });
  const resize = typeof ResizeObserver === "function" ? new ResizeObserver(sync) : undefined;
  resize?.observe(el);
  for (const child of Array.from(el.children)) resize?.observe(child);
  if (typeof window !== "undefined") window.addEventListener("resize", sync);
  if (typeof document !== "undefined") void document.fonts?.ready.then(sync);
  sync();
  return () => {
    live = false;
    el.removeEventListener("scroll", sync);
    resize?.disconnect();
    if (typeof window !== "undefined") window.removeEventListener("resize", sync);
  };
};
