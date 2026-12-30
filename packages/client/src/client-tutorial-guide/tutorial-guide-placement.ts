// Keeps the guide card off what it should not cover. Playtest: the card sat on
// top of other notifications and right over the town it asked the player to
// tap. The card has two places: its usual corner (left) and the mirrored one
// on the right edge (`tg-side-end`). A few times a second it checks, in CSS
// pixels, the card against
//   - the map tiles the current step rings (projected by the active renderer,
//     2D or true-3D: client-join-experience-frame.ts passes the same
//     worldToScreen both renderers' overlays use), and
//   - notifications: the map-anchored salvage / refinery toasts, the
//     discovery-tip toast and the HUD v2 tracker and right-hand column,
// and moves to the other side when that side covers fewer of them. It only
// moves when its current side covers something, so it doesn't flip back and
// forth. On a phone neither side may be clear: there the card shrinks to its
// title and buttons (`tg-slim`) until the full card fits again (fast playtest
// 2026-12-27: it hid the drone marker, the grain and a town it pointed at). When even that
// sits on the tile to tap, it drops to just below it (guideCardDodge). It also keeps off the pulsing outline on the HUD button or screen
// control the step points at (tutorial-guide-anchor.ts). Over a panel or
// screen (`tg-raised`) that outline is all it avoids: on the deal screen the
// card sat right on the "Truce 12h" it asked the player to pick (playtest
// 2026-12-02). There the side is chosen afresh each time from the usual
// (left) spot, so a side picked on the map never carries over a right-hand
// panel, and the card is back on the left when the screen closes. Docked at
// the foot of a phone screen (portrait) or minimised, it stays where the
// layout puts it.
//
// On phones the right edge holds the Victory Race column (`.hud-v2-right`), and
// the mirrored spot started at the same height as the left one, so the card or
// its "?" sat on that card (playtest 2026-11-28). There the end spot drops below
// the column: `--tg-end-drop` (a margin-top, client-hud-v2-compact.css).

import { GUIDE_ANCHOR_OUTLINE_ID } from "./tutorial-guide-anchor.js";

export type GuideRect = { left: number; top: number; right: number; bottom: number };
/** Projects a world tile to CSS pixels in the viewport; undefined when it can't (no canvas yet). */
export type GuideTileProjector = (x: number, y: number) => { x: number; y: number } | undefined;

const ROOT_ID = "tutorial-guide-root";
export const GUIDE_SIDE_END_CLASS = "tg-side-end";
export const GUIDE_SLIM_CLASS = "tg-slim";
/** Half the size of the box kept clear around a target tile's centre, so its ring and the tap on it stay visible. */
const TARGET_CLEARANCE_PX = 28;
const SYNC_INTERVAL_MS = 200;
/** Notifications the card must not sit on. */
// The scout drone's dock, pill and report: the card used to fold for them, and vanished on Go (first-15 r4).
const NOTIFICATION_SELECTORS = [".salvage-toast-layer > *", ".refinery-toast-layer > *", "#discovery-tip-overlay", ".hud-v2-tracker", ".hud-v2-right", "#scout-drone-dock", "#scout-drone-pill", "#scout-report-card", "#world-map-hint",
  // Each of these lay under the card in fast playtest run 6 (four testers): a Waystation's Activate, the upgrade bubble,
  // how a march ended, a relic's marker and card, the House Charges note, the way to the World view.
  ".waystation-toast-layer > *", ".afc-upgrade-ready-layer > *", ".action-marker-label", ".relic-plate-layer > *", ".relic-card", "#house-charges-bubble .hcb-speech", "#world-map-hint"];

const overlaps = (a: GuideRect, b: GuideRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The other spot. `endDrop` is how much lower the end spot sits than the start one. */
const mirrored = (rect: GuideRect, viewportWidth: number, onEnd: boolean, endDrop: number): GuideRect => {
  const dy = onEnd ? -endDrop : endDrop;
  return { left: viewportWidth - rect.right, right: viewportWidth - rect.left, top: rect.top + dy, bottom: rect.bottom + dy };
};

/**
 * Pure: whether the card should be on the end (right) side. `card` is where it
 * is now and `onEnd` which side that is. It moves only when its current spot
 * covers something and the mirrored spot covers less.
 */
export const guideCardOnEndSide = (card: GuideRect, onEnd: boolean, viewportWidth: number, avoid: ReadonlyArray<GuideRect>, endDrop = 0): boolean => {
  const hits = (rect: GuideRect): number => avoid.filter((other) => overlaps(rect, other)).length;
  const here = hits(card);
  if (here === 0) return onEnd;
  return hits(mirrored(card, viewportWidth, onEnd, endDrop)) < here ? !onEnd : onEnd;
};

/** Pure: whether the full card, on the side it goes to, would still cover something. `card` and `onEnd` are where it is now. */
export const guideCardCovers = (card: GuideRect, onEnd: boolean, toEnd: boolean, viewportWidth: number, avoid: ReadonlyArray<GuideRect>, endDrop = 0): boolean => {
  const rect = toEnd === onEnd ? card : mirrored(card, viewportWidth, onEnd, endDrop);
  return avoid.some((other) => overlaps(rect, other));
};

/** Gap kept between a target's ring and the card dropped below it. */
const DODGE_GAP_PX = 8;
/** Foot of a phone screen kept for the tab bar and the manpower orb. */
const PHONE_FOOT_PX = 150;

/**
 * Pure: how far down the card must move to clear the targets it covers, 0 when it covers none or there is no room
 * (fast playtest run 4, pt-oldphone and pt-grandparent: the marked plot and town were under the card on either side).
 */
export const guideCardDodge = (card: GuideRect, targets: ReadonlyArray<GuideRect>, viewportHeight: number): number => {
  let dy = 0;
  // Each pass clears at least one target, so this ends.
  for (let pass = 0; pass <= targets.length; pass += 1) {
    const moved = { ...card, top: card.top + dy, bottom: card.bottom + dy };
    if (moved.bottom > viewportHeight - PHONE_FOOT_PX) return 0;
    const under = targets.filter((target) => overlaps(moved, target));
    if (under.length === 0) return dy;
    dy = Math.ceil(Math.max(...under.map((target) => target.bottom)) + DODGE_GAP_PX - card.top);
  }
  return 0;
};

/** Gap kept between the bottom of the right-hand column and the guide on the end side. */
const END_COLUMN_GAP_PX = 8;

/**
 * Pure: how far the end spot must drop so it starts below the right-hand column.
 * `startTop` is the top of the usual (undropped) spot; no column, no drop.
 */
export const guideEndSideDrop = (startTop: number, rightColumn: GuideRect | undefined): number =>
  rightColumn ? Math.max(0, Math.ceil(rightColumn.bottom + END_COLUMN_GAP_PX - startTop)) : 0;

const END_DROP_VAR = "--tg-end-drop";

/** Phones only: measures the right-hand column and sets the end spot's drop. Returns it. */
const syncEndSideDrop = (root: HTMLElement): number => {
  if (!document.body.classList.contains("hud-v2-compact")) {
    root.style.removeProperty(END_DROP_VAR);
    return 0;
  }
  const current = root.classList.contains(GUIDE_SIDE_END_CLASS) ? parseFloat(root.style.getPropertyValue(END_DROP_VAR)) || 0 : 0;
  const box = root.getBoundingClientRect();
  // Hidden (a sheet, an open tracker line): no layout to measure from, and the zero rect would feed the
  // current drop back into the next one, growing it every sync. Keep the last drop until it shows again.
  if (box.width === 0 && box.height === 0) return current;
  const startTop = box.top - current;
  const column = document.querySelector<HTMLElement>(".hud-v2-right")?.getBoundingClientRect();
  const drop = guideEndSideDrop(startTop, column && column.width > 0 && column.height > 0 ? column : undefined);
  root.style.setProperty(END_DROP_VAR, `${drop}px`);
  return drop;
};

/** Boxes around the projected target tiles. */
export const guideTargetRects = (tiles: ReadonlyArray<{ x: number; y: number }>, project: GuideTileProjector): GuideRect[] =>
  tiles.flatMap((tile) => {
    const point = project(tile.x, tile.y);
    return point
      ? [{ left: point.x - TARGET_CLEARANCE_PX, top: point.y - TARGET_CLEARANCE_PX, right: point.x + TARGET_CLEARANCE_PX, bottom: point.y + TARGET_CLEARANCE_PX }]
      : [];
  });

const notificationRects = (): GuideRect[] =>
  NOTIFICATION_SELECTORS.flatMap((selector) => Array.from(document.querySelectorAll<HTMLElement>(selector)))
    .filter((el) => !el.closest(`#${ROOT_ID}`))
    .map((el) => el.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0);

const anchorOutlineRects = (): GuideRect[] => {
  const rect = document.getElementById(GUIDE_ANCHOR_OUTLINE_ID)?.getBoundingClientRect();
  return rect && rect.width > 0 && rect.height > 0 ? [rect] : [];
};

/** Phones in portrait dock the raised card in a full-width strip above the tab bar (client-hud-v2-compact-overlays.css). */
const raisedCardDockedAtFoot = (): boolean =>
  document.body.classList.contains("hud-v2-compact") && (window.matchMedia?.("(orientation: portrait)").matches ?? false);

/**
 * Pure: the side for a card over a screen or panel. Only the outline counts,
 * and it starts from the usual spot every time: the end side only while the
 * usual spot covers the outline and the mirrored one does not.
 */
export const raisedGuideCardOnEndSide = (card: GuideRect, onEnd: boolean, viewportWidth: number, outline: ReadonlyArray<GuideRect>): boolean => {
  const start = onEnd ? mirrored(card, viewportWidth, true, 0) : card;
  return guideCardOnEndSide(start, false, viewportWidth, outline);
};

let lastSyncAt = -Infinity;
let wasRaised = false;

/** Test-only: lets the next sync run at once. */
export const resetGuidePlacementForTests = (): void => {
  lastSyncAt = -Infinity;
  wasRaised = false;
};

/** Called every frame; does the DOM reads at most every SYNC_INTERVAL_MS. */
export const syncGuideCardPlacement = (tiles: ReadonlyArray<{ x: number; y: number }>, project: GuideTileProjector | undefined, nowMs: number): void => {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  if (nowMs - lastSyncAt < SYNC_INTERVAL_MS) return;
  lastSyncAt = nowMs;
  const root = document.getElementById(ROOT_ID);
  // Always measured at full size, before the frame paints, so a slim card grows back as soon as it fits.
  root?.classList.remove(GUIDE_SLIM_CLASS);
  root?.style.removeProperty("translate");
  // Measured before the card checks: during a drone flight only the "?" shows and it keeps the end spot.
  const endDrop = root ? syncEndSideDrop(root) : 0;
  const card = root?.querySelector<HTMLElement>(".tg-card:not([hidden])");
  const raised = root?.classList.contains("tg-raised") ?? false;
  // Back on the map from a screen: start from the usual spot, as before raised cards could move.
  if (wasRaised && !raised) root?.classList.remove(GUIDE_SIDE_END_CLASS);
  wasRaised = raised;
  if (!root || !card || (raised && raisedCardDockedAtFoot())) {
    root?.classList.remove(GUIDE_SIDE_END_CLASS);
    return;
  }
  const rect = card.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const onEnd = root.classList.contains(GUIDE_SIDE_END_CLASS);
  if (raised) {
    root.classList.toggle(GUIDE_SIDE_END_CLASS, raisedGuideCardOnEndSide(rect, onEnd, window.innerWidth, anchorOutlineRects()));
    return;
  }
  const targets = project ? guideTargetRects(tiles, project) : [];
  const avoid = [...targets, ...notificationRects(), ...anchorOutlineRects()];
  const toEnd = guideCardOnEndSide(rect, onEnd, window.innerWidth, avoid, endDrop);
  root.classList.toggle(GUIDE_SIDE_END_CLASS, toEnd);
  if (!document.body.classList.contains("hud-v2-compact")) return;
  const slim = guideCardCovers(rect, onEnd, toEnd, window.innerWidth, avoid, endDrop);
  root.classList.toggle(GUIDE_SLIM_CLASS, slim);
  if (!slim) return;
  const dodge = guideCardDodge(card.getBoundingClientRect(), targets, window.innerHeight);
  if (dodge > 0) root.style.setProperty("translate", `0 ${dodge}px`);
};
