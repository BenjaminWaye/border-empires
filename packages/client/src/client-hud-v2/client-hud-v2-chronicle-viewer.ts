// The phone Chronicle's Show bar as a viewer: after Show, ‹ › step through the places of the same kind in the list as it
// stands (every event row under the current filter, so a House filter steps through that House's events; every drone
// find; every forecast; every survey clue), "List" goes back to the list, ✕ stops looking and closes the Chronicle.
//
// Playtest 2026-12-12 (phone): the bar only went back to the list, so after one look it stayed over the map until the
// player went back and closed the Chronicle by hand; a run of events (a drone's finds, one House's attacks) took a trip
// to the list each.
//
// A step presses the neighbouring stop's own button (the caller's click handler), so each kind keeps its own way of
// showing: rings, tile sets, the survey's ring-less look.

/** The kinds of place Show can step through, in their list order. One kind per run of stops. */
const STOP_KINDS = [
  { selector: "[data-v2-chronicle-show]", key: (el: HTMLElement) => el.dataset.v2ChronicleShow ?? "" },
  { selector: "[data-v2-chronicle-find]", key: (el: HTMLElement) => `${el.dataset.v2ChronicleFind ?? ""}|${el.dataset.tiles ?? ""}` },
  // An agenda row with a loaded tile opens its orders instead of showing a place: not a stop.
  { selector: "[data-v2-ahead-focus]:not([data-v2-ahead-select])", key: (el: HTMLElement) => `${el.dataset.x},${el.dataset.y}|${el.textContent?.trim() ?? ""}` },
  { selector: "[data-v2-chronicle-survey]", key: (el: HTMLElement) => `${el.dataset.x},${el.dataset.y}` }
] as const;

type StopKind = (typeof STOP_KINDS)[number];

/** The stop being shown: its kind, its key, and where it sat, for when the list has changed under it. */
let current: { kind: StopKind; key: string; index: number } | undefined;

const kindOf = (el: Element): { kind: StopKind; stop: HTMLElement } | undefined => {
  for (const kind of STOP_KINDS) {
    const stop = el.closest<HTMLElement>(kind.selector);
    if (stop) return { kind, stop };
  }
  return undefined;
};

const stopsOf = (kind: StopKind, doc: Document): HTMLElement[] =>
  Array.from(doc.querySelectorAll<HTMLElement>(`#v2c-drawer ${kind.selector}`));

/** Where the shown stop is in its run now: its index, or -1 once it has left the list. */
const currentIndex = (stops: readonly HTMLElement[]): number => {
  const shown = current;
  return shown ? stops.findIndex((stop) => shown.kind.key(stop) === shown.key) : -1;
};

/** Remembers a stop the player pressed (or a step pressed), so the arrows know where they are. */
export const rememberChronicleStop = (target: Element, doc: Document = document): void => {
  const found = kindOf(target);
  if (!found) return;
  current = { kind: found.kind, key: found.kind.key(found.stop), index: stopsOf(found.kind, doc).indexOf(found.stop) };
};

/** Forgets the shown stop (back to the list, Chronicle closed). */
export const forgetChronicleStop = (): void => {
  current = undefined;
};

/**
 * The neighbouring stop `dir` steps away (-1 back, +1 on), or undefined at either end. When the shown stop has left
 * the list (a refetch), steps from where it was.
 */
export const neighbourChronicleStop = (dir: -1 | 1, doc: Document = document): HTMLElement | undefined => {
  if (!current) return undefined;
  const stops = stopsOf(current.kind, doc);
  const at = currentIndex(stops);
  const next = at >= 0 ? at + dir : dir > 0 ? current.index : current.index - 1;
  return next >= 0 ? stops[next] : undefined;
};

/** Writes "2 of 7" and greys an arrow at either end. A lone stop has no count and no arrows. */
export const syncChronicleViewer = (doc: Document = document): void => {
  const bar = doc.getElementById("v2c-showing");
  if (!bar) return;
  const stops = current ? stopsOf(current.kind, doc) : [];
  const at = currentIndex(stops);
  const many = stops.length > 1 && at >= 0;
  bar.classList.toggle("v2c-showing-many", many);
  const pos = bar.querySelector(".v2c-showing-pos");
  if (pos) pos.textContent = many ? `${at + 1} of ${stops.length}` : "";
  const prev = bar.querySelector<HTMLButtonElement>("[data-v2-chronicle-step='-1']");
  const next = bar.querySelector<HTMLButtonElement>("[data-v2-chronicle-step='1']");
  if (prev) prev.disabled = !many || at === 0;
  if (next) next.disabled = !many || at === stops.length - 1;
};

/** The bar standing in for the phone Chronicle while a place is shown. Part of the Chronicle's screen skeleton. */
export const CHRONICLE_VIEWER_BAR_HTML =
  `<div class="v2c-showing" id="v2c-showing" role="status">` +
  `<button type="button" class="v2c-showing-step" data-v2-chronicle-step="-1" aria-label="Previous" disabled>‹</button>` +
  `<span class="v2c-showing-label"><span class="v2c-showing-what"></span><span class="v2c-showing-pos"></span></span>` +
  `<button type="button" class="v2c-showing-step" data-v2-chronicle-step="1" aria-label="Next" disabled>›</button>` +
  `<button type="button" class="v2c-showing-back" data-v2-chronicle-back>List</button>` +
  `<button type="button" class="v2c-showing-close" data-v2-chronicle-stop aria-label="Stop looking">✕</button></div>`;

/**
 * The bar's own buttons, and remembering any stop pressed in the list. `press` runs a stop's click as if tapped (the
 * screen's click handler); `back` returns to the list; `close` closes the Chronicle. True when the bar handled it.
 */
export const chronicleViewerClick = (
  target: Element,
  actions: { press: (stop: HTMLElement) => void; back: () => void; close: () => void },
  doc: Document = document
): boolean => {
  const step = target.closest<HTMLElement>("[data-v2-chronicle-step]");
  if (step) {
    const stop = neighbourChronicleStop(step.dataset.v2ChronicleStep === "-1" ? -1 : 1, doc);
    if (stop) {
      rememberChronicleStop(stop, doc);
      actions.press(stop);
    }
    syncChronicleViewer(doc);
    return true;
  }
  if (target.closest("[data-v2-chronicle-back]")) {
    actions.back();
    return true;
  }
  if (target.closest("[data-v2-chronicle-stop]")) {
    actions.close();
    return true;
  }
  // A stop pressed in the list: its own handler shows it, then the caller syncs the bar (syncChronicleViewer).
  if (target.closest("#v2c-drawer")) rememberChronicleStop(target, doc);
  return false;
};
