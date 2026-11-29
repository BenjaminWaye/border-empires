// "Show me" keeps the marked tile clear of the guide card. The camera centres the target, but on a phone the card
// can sit over the screen's middle, and in true-3D the centred tile need not land at the exact middle, so the old
// check (fold when the card covers the screen centre) missed it: first-15 playtest round 3 (pt-oldphone) tapped
// the bottom edge of a ring the card covered, three times. Once the camera settles, the projected target is
// checked against the card; if they overlap, the camera pans so the target sits in the widest free strip beside
// the card. With no room anywhere the card folds to its "?" as before.
//
// The projection is the active renderer's (2D or true-3D), so this works in both.

import type { GuideRect, GuideTileProjector } from "./tutorial-guide-placement.js";

type Point = { x: number; y: number };

/** Half the box kept clear around the target's centre (the placement check uses the same). */
const CLEARANCE_PX = 28;
/** A free strip narrower than this can't show the target with its ring. */
const MIN_FREE_PX = 2 * CLEARANCE_PX + 16;
const CHECK_INTERVAL_MS = 150;
/** The camera counts as settled once the projected target moves less than this between checks. */
const SETTLED_PX = 2;
/** Give up after this long (no projection, a camera that never settles). */
const GIVE_UP_MS = 3_000;

export type GuideShowMeOutcome = { pan: Point } | "fold" | undefined;

const overlaps = (a: GuideRect, b: GuideRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Where the target should land: the centre of the widest strip of screen the card leaves free, or undefined with none. */
const freeSpot = (card: GuideRect, width: number, height: number): Point | undefined => {
  const strips = [
    { size: card.top, at: { x: width / 2, y: card.top / 2 } },
    { size: height - card.bottom, at: { x: width / 2, y: (card.bottom + height) / 2 } },
    { size: card.left, at: { x: card.left / 2, y: height / 2 } },
    { size: width - card.right, at: { x: (card.right + width) / 2, y: height / 2 } }
  ].filter((strip) => strip.size >= MIN_FREE_PX);
  strips.sort((a, b) => b.size - a.size);
  return strips[0]?.at;
};

/**
 * Pure: what to do once the camera has settled on `target`. `project` gives screen points; the world-to-screen
 * map near the target is read from the target and its two neighbours, so a tilted or turned 3D camera works too.
 * Returns the camera centre to pan to (world tiles), "fold", or undefined when the target is already clear.
 */
export const guideShowMeOutcome = (target: Point, project: GuideTileProjector, card: GuideRect, width: number, height: number): GuideShowMeOutcome => {
  const at = project(target.x, target.y);
  if (!at) return undefined;
  const box = { left: at.x - CLEARANCE_PX, top: at.y - CLEARANCE_PX, right: at.x + CLEARANCE_PX, bottom: at.y + CLEARANCE_PX };
  if (!overlaps(box, card)) return undefined;
  const spot = freeSpot(card, width, height);
  const ex = project(target.x + 1, target.y);
  const ey = project(target.x, target.y + 1);
  if (!spot || !ex || !ey) return "fold";
  // Screen change per tile of camera move is minus the change per tile of world position: solve J * d = at - spot.
  const a = ex.x - at.x;
  const b = ey.x - at.x;
  const c = ex.y - at.y;
  const d = ey.y - at.y;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-6) return "fold";
  const sx = at.x - spot.x;
  const sy = at.y - spot.y;
  const dx = Math.round((d * sx - b * sy) / det);
  const dy = Math.round((a * sy - c * sx) / det);
  if (dx === 0 && dy === 0) return "fold";
  return { pan: { x: target.x + dx, y: target.y + dy } };
};

let panCamera: ((centre: Point) => void) | undefined;

/** Registers the camera-only move (no selection change), wired with the "Show me" camera binding. */
export const setGuideCameraPanHandler = (handler: ((centre: Point) => void) | undefined): void => {
  panCamera = handler;
};

let pending: { target: Point; since: number; lastAt?: Point; lastCheck: number } | undefined;

/** Show me was pressed: check `target` against the card once the camera settles. */
export const noteGuideShowMe = (target: Point, nowMs: number): void => {
  pending = { target, since: nowMs, lastCheck: -Infinity };
};

/**
 * Every frame: once the target's projection holds still, pans it clear of the card. Returns true when the card
 * should fold instead (no free strip, or no camera to pan).
 */
export const syncGuideShowMe = (project: GuideTileProjector | undefined, card: GuideRect | undefined, nowMs: number): boolean => {
  if (!pending || nowMs - pending.lastCheck < CHECK_INTERVAL_MS) return false;
  if (!project || !card || nowMs - pending.since > GIVE_UP_MS) {
    pending = nowMs - pending.since > GIVE_UP_MS ? undefined : pending;
    return false;
  }
  pending.lastCheck = nowMs;
  const at = project(pending.target.x, pending.target.y);
  const settled = at && pending.lastAt && Math.abs(at.x - pending.lastAt.x) < SETTLED_PX && Math.abs(at.y - pending.lastAt.y) < SETTLED_PX;
  if (at) pending.lastAt = at;
  if (!settled) return false;
  const outcome = guideShowMeOutcome(pending.target, project, card, window.innerWidth, window.innerHeight);
  pending = undefined;
  if (outcome === undefined) return false;
  if (outcome === "fold" || !panCamera) return true;
  panCamera(outcome.pan);
  return false;
};

/** Test-only. */
export const resetGuideShowMeForTests = (): void => {
  pending = undefined;
};
