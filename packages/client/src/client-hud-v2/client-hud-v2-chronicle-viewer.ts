// The phone Chronicle's Show bar as a viewer: after Show, ‹ › step through the places of the same kind in the list as it
// stands (every event row under the current filter, so a House filter steps through that House's events; every drone
// find, across all listed reports; every forecast; every survey clue), "List" goes back to the list, ✕ stops looking
// and closes the Chronicle. The count and arrows follow the list as it re-renders (renderChronicle syncs them).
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
  // A forecast's button only says "Show": its own words, in the row, tell two forecasts on one tile apart.
  {
    selector: "[data-v2-ahead-focus]:not([data-v2-ahead-select])",
    key: (el: HTMLElement) => `${el.dataset.x},${el.dataset.y}|${el.closest(".v2c-ahead-row")?.querySelector(".v2c-ahead-text")?.textContent?.trim() ?? ""}`
  },
  { selector: "[data-v2-chronicle-survey]", key: (el: HTMLElement) => el.dataset.v2ChronicleSurvey ?? "" }
] as const;

type StopKind = (typeof STOP_KINDS)[number];

/** The stop being shown: its kind, its key, where it sat, for when the list has changed under it, and the only keys to step through (a headline figure's). */
let current: { kind: StopKind; key: string; index: number; only?: ReadonlySet<string> } | undefined;

const kindOf = (el: Element): { kind: StopKind; stop: HTMLElement } | undefined => {
  for (const kind of STOP_KINDS) {
    const stop = el.closest<HTMLElement>(kind.selector);
    if (stop) return { kind, stop };
  }
  return undefined;
};

const stopsOf = (kind: StopKind, doc: Document, only = current?.only): HTMLElement[] =>
  Array.from(doc.querySelectorAll<HTMLElement>(`#v2c-drawer ${kind.selector}`)).filter((stop) => !only || only.has(kind.key(stop)));

/** Where the shown stop is in its run now: its index, or -1 once it has left the list. */
const currentIndex = (stops: readonly HTMLElement[]): number => {
  const shown = current;
  return shown ? stops.findIndex((stop) => shown.kind.key(stop) === shown.key) : -1;
};

const remember = (target: Element, doc: Document, only?: ReadonlySet<string>): void => {
  const found = kindOf(target);
  if (!found) return;
  // Cleared first: the last run's rows must not narrow this one's.
  current = undefined;
  current = { kind: found.kind, key: found.kind.key(found.stop), index: stopsOf(found.kind, doc, only).indexOf(found.stop), ...(only ? { only } : {}) };
};

/** Remembers a stop the player pressed, so the arrows know where they are. */
export const rememberChronicleStop = (target: Element, doc: Document = document): void => remember(target, doc);

/** Starts a run through these rows only and gives the one to show: the row after `after`, or the first. */
export const startChronicleRun = (only: ReadonlySet<string>, after: string | undefined, doc: Document = document): HTMLElement | undefined => {
  const kind = STOP_KINDS[0];
  const stops = stopsOf(kind, doc, only);
  const index = (stops.findIndex((stop) => kind.key(stop) === after) + 1) % Math.max(1, stops.length);
  const stop = stops[index];
  if (stop) current = { kind, key: kind.key(stop), index, only };
  return stop;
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

/**
 * Writes "2 of 7" and greys an arrow with nothing past it. A lone stop has no count and no arrows; a stop that has left
 * the list (a refetch) has no count but keeps the arrows that still lead somewhere.
 */
export const syncChronicleViewer = (doc: Document = document): void => {
  const bar = doc.getElementById("v2c-showing");
  if (!bar) return;
  const stops = current ? stopsOf(current.kind, doc) : [];
  const at = currentIndex(stops);
  const prevStop = neighbourChronicleStop(-1, doc);
  const nextStop = neighbourChronicleStop(1, doc);
  const many = at >= 0 ? stops.length > 1 : Boolean(prevStop ?? nextStop);
  bar.classList.toggle("v2c-showing-many", many);
  const pos = bar.querySelector(".v2c-showing-pos");
  const count = many && at >= 0 ? `${at + 1} of ${stops.length}` : "";
  if (pos && pos.textContent !== count) pos.textContent = count;
  const prev = bar.querySelector<HTMLButtonElement>("[data-v2-chronicle-step='-1']");
  const next = bar.querySelector<HTMLButtonElement>("[data-v2-chronicle-step='1']");
  if (prev) prev.disabled = !prevStop;
  if (next) next.disabled = !nextStop;
};

/** The bar standing in for the phone Chronicle while a place is shown. Part of the Chronicle's screen skeleton. */
export const CHRONICLE_VIEWER_BAR_HTML =
  `<div class="v2c-showing" id="v2c-showing" role="group" aria-label="Shown on the map">` +
  `<button type="button" class="v2c-showing-step" data-v2-chronicle-step="-1" aria-label="Previous" disabled>‹</button>` +
  `<span class="v2c-showing-label" aria-live="polite"><span class="v2c-showing-what"></span><span class="v2c-showing-pos"></span></span>` +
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
      const run = current?.only;
      remember(stop, doc, run);
      actions.press(stop);
      // The press comes back here as a tap on the row (screenClick), which forgets the run: take it up again.
      if (run && current) current = { ...current, only: run, index: currentIndex(stopsOf(current.kind, doc, run)) };
    }
    syncChronicleViewer(doc);
    // Showing moves focus to List; a step keeps it on the arrows, so pressing again steps again.
    const again = doc.querySelector<HTMLButtonElement>(`#v2c-showing [data-v2-chronicle-step='${step.dataset.v2ChronicleStep}']:not(:disabled)`);
    (again ?? doc.querySelector<HTMLButtonElement>("#v2c-showing [data-v2-chronicle-step]:not(:disabled)"))?.focus({ preventScroll: true });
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
  // A press in the list: a stop is remembered (its own handler shows it, then the bar syncs); anything else, such as
  // an agenda row that shows an unloaded tile without being a stop, forgets the last one so no stale run carries over.
  if (target.closest("#v2c-drawer")) {
    if (kindOf(target)) rememberChronicleStop(target, doc);
    else forgetChronicleStop();
  }
  return false;
};
