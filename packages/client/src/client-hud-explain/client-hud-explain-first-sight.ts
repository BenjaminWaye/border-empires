// Explain on first sight (owner decision after first-15 round 4: newcomers got lost in jargon for four rounds
// because they never tapped a word to have it explained). While a newcomer's guide runs
// (client-hud-explain-newcomer.ts), the first time a HUD word (data-hud-explain) or a marked term on a tile
// menu, prompt or card (data-first-sight, client-hud-explain-terms.ts) is on screen, its one line shows by
// itself, beside the word, with no tap. Pacing:
// - one at a time; the next waits FIRST_SIGHT_GAP_MS after the last one closed, so they queue;
// - the notice gate (client-notice-gate.ts) holds them while the player is tapping, and holds the HUD bar's
//   words while a sheet or modal is open; a term inside the open sheet may show, beside its own word;
// - a word covered by something else (a full-screen card, a sheet) is not on screen, so it waits;
// - the callout never covers the guide card or its marks (the outline on a HUD button, a "Guide pick");
//   when the usual side would, it tries the other side, then waits;
// - nor any other button, nor what a Waystation gave (fast playtest 2026-12-27: tips sat on the drone's Go, the
//   town sheet and the reward line). A word with no clear side is still explained when tapped.
// Each dismisses on a tap anywhere or after FIRST_SIGHT_MS, and is remembered per device with the tapped ones.
// Pure DOM, so the same under the 2D and true-3D map renderers. Gap: the guide's rings on map tiles are drawn
// by the renderers, not the DOM, so they are not checked; the callout sits beside its word, not over the map.
import {
  HUD_EXPLAIN_LINES,
  type HudExplainKey,
  type HudExplainSide,
  hideHudExplain,
  hudExplainCalloutShowing,
  hudExplainSeenKeys,
  isHudExplainKey,
  markHudExplainSeen,
  showHudExplainCallout
} from "./client-hud-explain.js";
import { noticeModalOpen, noticePressRecent } from "../client-notice-gate/client-notice-gate.js";

/** How long a first-sight explanation stays up without a tap. */
export const FIRST_SIGHT_MS = 6_000;
/** The pause after one closes before the next may show. */
export const FIRST_SIGHT_GAP_MS = 1_500;
/** How often the page is scanned for unexplained words. */
const SCAN_EVERY_MS = 400;

/** The guide's card and marks: tutorial-guide-card.ts (ROOT_ID), tutorial-guide-anchor.ts, tutorial-guide-pick-marker.ts. */
export const GUIDE_MARK_SELECTORS = ["#tutorial-guide-root .tg-card:not([hidden])", "#tutorial-guide-anchor-outline", "[data-tg-pick]"] as const;

/**
 * Text the player is reading: a tapped tile's own lines (six-player playtest 2026-12-31, pt-explorer), a Waystation's reward card, a drone's report, a House Charge, a question (six-player
 * playtest 2026-12-30: tips sat on each of them). A word inside one is explained beside the card, or when tapped.
 */
const READING_SELECTOR = "#waystation-activation-overlay > *, .waystation-toast, #scout-report-card, .hcd-card .hc-text, .effort-confirm-card, .effort-confirm-card p, .hud-v2-tile-text, .hud-v2-tile-facts";
const CONTROL_SELECTOR = "button, a[href], input, select, [role='button']";

type Box = { left: number; top: number; right: number; bottom: number };

const ALL_KEYS = Object.keys(HUD_EXPLAIN_LINES) as HudExplainKey[];

const overlaps = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const hasArea = (r: Box): boolean => r.right > r.left && r.bottom > r.top;

/** Under a word at the foot of the screen, or over one at the top, there is no room: that side is no side. */
const onScreen = (box: Box, doc: Document): boolean =>
  box.top >= 0 && box.bottom <= (doc.defaultView?.innerHeight ?? Number.POSITIVE_INFINITY);

/** The word's box when the player can see it: laid out, inside the viewport, and not under anything else. */
const visibleBox = (el: HTMLElement, doc: Document): Box | undefined => {
  if (el.getClientRects().length === 0) return undefined;
  const r = el.getBoundingClientRect();
  const vw = doc.defaultView?.innerWidth ?? 0;
  const vh = doc.defaultView?.innerHeight ?? 0;
  if (!hasArea(r) || r.left < 0 || r.top < 0 || r.right > vw || r.bottom > vh) return undefined;
  const hit = typeof doc.elementFromPoint === "function" ? doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
  if (hit && !el.contains(hit) && !hit.contains(el)) return undefined;
  return r;
};

const guideMarkBoxes = (doc: Document): Box[] =>
  GUIDE_MARK_SELECTORS.flatMap((selector) => Array.from(doc.querySelectorAll(selector)))
    .map((el) => el.getBoundingClientRect())
    .filter(hasArea);

/** False for a control the page hides or has something drawn over: nothing the player could be about to tap. */
const reachable = (el: Element, box: Box, doc: Document): boolean => {
  if (typeof el.checkVisibility === "function" && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  if (!el.matches(CONTROL_SELECTOR) || typeof doc.elementFromPoint !== "function") return true;
  const hit = doc.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  return !hit || el.contains(hit) || hit.contains(el);
};

/** Everything on screen a callout must not cover. */
const keepClear = (doc: Document): Array<{ el: Element; box: Box }> =>
  Array.from(doc.querySelectorAll(`${CONTROL_SELECTOR}, ${READING_SELECTOR}`))
    .filter((el) => !el.closest("#hud-explain-callout") && el.getClientRects().length > 0)
    .map((el) => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ el, box }) => hasArea(box) && reachable(el, box, doc));

/** Words to explain, terms in an open sheet first: that is what the player is looking at. */
const candidates = (doc: Document, seen: ReadonlySet<string>): Array<{ el: HTMLElement; key: HudExplainKey }> => {
  const out: Array<{ el: HTMLElement; key: HudExplainKey }> = [];
  const collect = (selector: string, keyOf: (el: HTMLElement) => string | undefined): void => {
    for (const el of Array.from(doc.querySelectorAll<HTMLElement>(selector))) {
      const key = keyOf(el);
      if (isHudExplainKey(key) && !seen.has(key)) out.push({ el, key });
    }
  };
  collect("[data-first-sight]", (el) => el.dataset.firstSight);
  // The HUD bar's words would cover an open sheet: they wait for it to close.
  if (!noticeModalOpen(doc)) collect("[data-hud-explain]", (el) => el.dataset.hudExplain);
  return out;
};

/** Places the callout beside the control holding the word, so it never covers the button itself. */
const placementAnchor = (el: HTMLElement): Element => el.closest("button, [role='button']") ?? el;

const SIDES: readonly HudExplainSide[] = ["auto", "above", "below"];

/** Shows `key` beside `el` on a side clear of the guide's marks and of other controls; false (nothing left up) when no side is. */
const showClear = (el: HTMLElement, key: HudExplainKey, doc: Document, controls: ReadonlyArray<{ el: Element; box: Box }>): boolean => {
  const anchor = placementAnchor(el);
  const marks = [...guideMarkBoxes(doc), ...controls.filter((control) => !control.el.contains(anchor) && !anchor.contains(control.el)).map(({ box }) => box)];
  for (const side of SIDES) {
    const callout = showHudExplainCallout(anchor, key, doc, { open: false, ms: FIRST_SIGHT_MS, side });
    const box = callout.getBoundingClientRect();
    if (onScreen(box, doc) && !marks.some((mark) => overlaps(box, mark))) return true;
  }
  hideHudExplain(doc);
  return false;
};

let lastScanAt = Number.NEGATIVE_INFINITY;
let lastClosedAt = Number.NEGATIVE_INFINITY;
let wasShowing = false;

export type FirstSightTick = {
  doc: Document;
  nowMs: number;
  /** firstSightExplainEligible(): a newcomer whose guide is running. */
  eligible: boolean;
  /** The onboarding UI is deferred (the AFC landing, a dialog over the map): nothing unprompted shows. */
  deferred: boolean;
};

/** Called every frame. Shows at most one unexplained word's line, when the gates allow. Returns the key shown. */
export const tickFirstSightExplain = ({ doc, nowMs, eligible, deferred }: FirstSightTick): HudExplainKey | undefined => {
  // One at a time: a callout up (shown here, or a tapped word's) holds the queue, and the gap starts once it closes.
  if (hudExplainCalloutShowing(doc)) {
    wasShowing = true;
    return undefined;
  }
  if (wasShowing) {
    wasShowing = false;
    lastClosedAt = nowMs;
  }
  if (!eligible || deferred || nowMs - lastClosedAt < FIRST_SIGHT_GAP_MS || nowMs - lastScanAt < SCAN_EVERY_MS) return undefined;
  lastScanAt = nowMs;
  if (noticePressRecent(nowMs)) return undefined;
  const seen = hudExplainSeenKeys();
  if (ALL_KEYS.every((key) => seen.has(key))) return undefined;
  let controls: ReturnType<typeof keepClear> | undefined;
  for (const { el, key } of candidates(doc, seen)) {
    if (!visibleBox(el, doc)) continue;
    controls ??= keepClear(doc);
    if (!showClear(el, key, doc, controls)) continue;
    markHudExplainSeen(key);
    wasShowing = true;
    return key;
  }
  return undefined;
};

/** Tests only: forgets pacing. */
export const resetFirstSightExplainForTests = (): void => {
  lastScanAt = Number.NEGATIVE_INFINITY;
  lastClosedAt = Number.NEGATIVE_INFINITY;
  wasShowing = false;
};
