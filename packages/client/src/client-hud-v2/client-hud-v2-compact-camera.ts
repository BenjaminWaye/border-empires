// Compact (phone) HUD: where to point the camera so a focused tile lands in the
// middle of the map you can still see, between the top bar and whatever covers
// the bottom (tile panel, Chronicle sheet, tab bar). Both renderers read the
// same camX/camY/zoom (zoom is pixels per tile), so shifting camY covers 2D and
// true-3D alike.

/** A selection opens the tile panel, which isn't on screen yet when the camera moves: assume at least this much of the screen is covered. */
export const COMPACT_MIN_BOTTOM_COVER = 0.4;

const BOTTOM_COVERS = ["#hud-v2-tile:not([hidden])", ".v2c-drawer", ".v2c-showing", ".hud-v2-sheet", ".hud-v2-nav"];
/** The resource bar, and the folded tracker line and season pill under it: together a band across the top. */
const TOP_COVERS = [".hud-v2-top .hud-v2-bar", ".hud-v2-tracker", ".hud-v2-right"];
/** An unfolded tracker reaches down the screen: it is a panel the player opened, not part of the top band. */
const TOP_COVER_MAX_SHARE = 0.25;

/** Rows to move the camera down so a tile at the camera's target shows centred in the visible band. */
export const compactFocusRowOffset = (input: { viewportHeight: number; topCoverPx: number; bottomCoverPx: number; zoom: number; minBottomShare?: number }): number => {
  if (input.zoom <= 0 || input.viewportHeight <= 0) return 0;
  const bottom = Math.max(input.bottomCoverPx, input.viewportHeight * (input.minBottomShare ?? COMPACT_MIN_BOTTOM_COVER));
  const shiftPx = (bottom - input.topCoverPx) / 2;
  return Math.max(0, Math.round(shiftPx / input.zoom));
};

/** How far up from the bottom the panels reach. A panel hidden with visibility keeps its box but covers nothing. */
export const coverFromBottom = (doc: Document, viewportHeight: number, ignore: readonly string[] = []): number => {
  let cover = 0;
  for (const selector of BOTTOM_COVERS) {
    if (ignore.includes(selector)) continue;
    doc.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      if (doc.defaultView?.getComputedStyle(el).visibility === "hidden") return;
      const rect = el.getBoundingClientRect();
      if (rect.height > 0) cover = Math.max(cover, viewportHeight - rect.top);
    });
  }
  return cover;
};

export const coverFromTop = (doc: Document, viewportHeight: number): number => {
  let cover = 0;
  for (const selector of TOP_COVERS) {
    const el = doc.querySelector<HTMLElement>(selector);
    const rect = el?.getBoundingClientRect();
    if (rect && rect.height > 0 && rect.height <= viewportHeight * TOP_COVER_MAX_SHARE) cover = Math.max(cover, rect.bottom);
  }
  return cover;
};

/** `ignoreBottomCovers`: panels about to go. `noTileSheet`: this focus opens no tile sheet, so assume none. */
export type CompactFocusOptions = { readonly ignoreBottomCovers?: readonly string[]; readonly noTileSheet?: boolean };

/** The row offset for the live page; 0 outside the compact layout. */
export const measuredCompactFocusRowOffset = (
  zoom: number,
  doc: Document | undefined = typeof document === "undefined" ? undefined : document,
  viewportHeight = typeof window === "undefined" ? 0 : window.innerHeight,
  options: CompactFocusOptions = {}
): number => {
  if (!doc?.body?.classList.contains("hud-v2-compact")) return 0;
  // Landscape docks the panels to the right edge (client-hud-v2-compact-screens.css), leaving the map's height free.
  if (typeof window !== "undefined" && window.innerWidth > window.innerHeight) return 0;
  return compactFocusRowOffset({ viewportHeight, topCoverPx: coverFromTop(doc, viewportHeight), bottomCoverPx: coverFromBottom(doc, viewportHeight, options.ignoreBottomCovers),
    zoom,
    // No tile sheet is coming (Chronicle Show): frame by what is on screen, not the sheet a selection would open.
    ...(options.noTileSheet ? { minBottomShare: 0 } : {})
  });
};
