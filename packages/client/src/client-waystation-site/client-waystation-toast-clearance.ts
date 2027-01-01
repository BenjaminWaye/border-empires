// Keeps a waystation's Activate card clear of the HUD's tracker pills. The cards live in the map's own layer, which
// sits under #hud (a fixed box, its own stacking context), so no z-index can lift them over a pill: first-15
// playtest round 3 (pt-warlord) saw only "...tivate" beside the "Dev 0/3" pill. A card that would meet one moves
// down below it instead.

export type ToastBox = { left: number; top: number; right: number; bottom: number };

/** The HUD pieces over the map that a card must not slide under. The guide's card covered the Activate button (six-player playtest 2027-01-03, pt-warlord, twice). */
export const WAYSTATION_TOAST_OBSTACLES = [".v2c-track-line", ".v2c-track-next", ".hud-v2-tracker", ".hud-v2-slots", "#tutorial-guide-root .tg-card"];

const GAP_PX = 6;

const overlaps = (a: ToastBox, b: ToastBox): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Pure: the card's anchor y (its bottom edge, the card hangs above it) moved down until the card is clear of every
 * obstacle. All boxes in the same coordinates as `x`/`y`.
 */
export const toastAnchorClearOf = (x: number, y: number, width: number, height: number, obstacles: readonly ToastBox[]): number => {
  let anchor = y;
  for (let pass = 0; pass < obstacles.length; pass += 1) {
    const box = { left: x - width / 2, right: x + width / 2, top: anchor - height, bottom: anchor };
    const hit = obstacles.find((obstacle) => overlaps(box, obstacle));
    if (!hit) return anchor;
    anchor = hit.bottom + GAP_PX + height;
  }
  return anchor;
};

/** The obstacles' boxes relative to `origin` (the toast layer's box), skipping hidden ones. */
export const toastObstacleBoxes = (doc: Document, origin: { left: number; top: number }): ToastBox[] =>
  WAYSTATION_TOAST_OBSTACLES.flatMap((selector) => Array.from(doc.querySelectorAll<HTMLElement>(selector)))
    .map((el) => el.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => ({ left: rect.left - origin.left, top: rect.top - origin.top, right: rect.right - origin.left, bottom: rect.bottom - origin.top }));
