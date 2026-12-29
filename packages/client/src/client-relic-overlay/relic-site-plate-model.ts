// What a relic site's plate says and where it stands. Pure, so the layer
// (relic-site-plates.ts) stays a thin DOM writer and this is testable.
//
// The plate replaced a bare light column and a hollow square that said
// nothing (player report 2026-11-25: "how am I supposed to know what a needle
// means?"). A rival's aether wake reads "Concordance relic" with the House
// operating it; a transponder in signal range reads "Relic signal".
import { WORLD_HEIGHT, WORLD_WIDTH, type NaturalWonderState, type RelicMapHint } from "@border-empires/shared";
import { shouldDrawRelicHint } from "./relic-map-hints.js";

export type RelicSitePlate = {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly kind: "WAKE" | "RELIC";
  readonly title: string;
  readonly detail: string;
  readonly ownerId?: string;
};

export const RELIC_WAKE_TITLE = "Concordance relic";
export const RELIC_SIGNAL_TITLE = "Relic signal";

/** Behind the card's "?": what a relic is (docs/lore/galactic-lore.md, Surviving relic installations). */
export const RELIC_EXPLAINER =
  "An old Concordance installation, dormant until a House garrisons it. Running, it gives its holder a lasting bonus. Capture and garrison it to take it over.";

/** The plate for one hint, or none: survey signatures keep their own marks, and a transponder already on the map needs none. */
export const relicSitePlateFor = (
  hint: RelicMapHint | undefined,
  tile: { naturalWonder?: NaturalWonderState | null | undefined } | undefined,
  me: string,
  ownerName: (ownerId: string) => string | undefined
): RelicSitePlate | undefined => {
  if (!shouldDrawRelicHint(hint, tile) || hint.kind === "RESOURCE") return undefined;
  const key = `${hint.x},${hint.y}`;
  if (hint.kind === "RELIC") return { key, x: hint.x, y: hint.y, kind: "RELIC", title: RELIC_SIGNAL_TITLE, detail: "In signal range" };
  if (hint.ownerId === me) return undefined;
  return { key, x: hint.x, y: hint.y, kind: "WAKE", title: RELIC_WAKE_TITLE, detail: `${ownerName(hint.ownerId) ?? "A rival House"} · running`, ownerId: hint.ownerId };
};

/** Signed shortest offset from `from` to `to` on a wrapping axis. */
export const wrappedDelta = (from: number, to: number, size: number): number => {
  const d = (((to - from) % size) + size) % size;
  return d > size / 2 ? d - size : d;
};

/** Tiles from the camera to the site, across the world's wrap. */
export const tilesFromCamera = (camX: number, camY: number, x: number, y: number): number =>
  Math.round(Math.hypot(wrappedDelta(camX, x, WORLD_WIDTH), wrappedDelta(camY, y, WORLD_HEIGHT)));

export type ScreenInsets = { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };

/**
 * Clamps an off-screen point onto the inset screen rectangle along the ray from
 * the rectangle's centre, and gives the ray's angle for the tab's arrow.
 * Undefined when the point is already inside.
 */
export const edgeTabPoint = (
  sx: number,
  sy: number,
  width: number,
  height: number,
  insets: ScreenInsets
): { x: number; y: number; angle: number } | undefined => {
  const left = insets.left, right = Math.max(left + 1, width - insets.right);
  const top = insets.top, bottom = Math.max(top + 1, height - insets.bottom);
  if (sx >= left && sx <= right && sy >= top && sy <= bottom) return undefined;
  const cx = (left + right) / 2, cy = (top + bottom) / 2;
  const dx = sx - cx, dy = sy - cy;
  const scaleX = dx !== 0 ? (right - left) / 2 / Math.abs(dx) : Infinity;
  const scaleY = dy !== 0 ? (bottom - top) / 2 / Math.abs(dy) : Infinity;
  const scale = Math.min(scaleX, scaleY, 1);
  return { x: cx + dx * scale, y: cy + dy * scale, angle: Math.atan2(dy, dx) };
};

/**
 * Top of a site's card (CSS px): above its plate where that clears the resource bar, else below it, and never
 * under the buttons and nav bar at the foot. It opened under the top bar and the Victory race, unreadable and
 * with nothing to close it by (fast playtest run 5, pt-warlord).
 */
export const relicCardTop = (
  plate: { top: number; bottom: number; edge: boolean },
  cardHeight: number,
  height: number,
  insets: ScreenInsets
): number => {
  const above = plate.top - cardHeight - 8;
  // An edge tab in the upper half opens downwards: the Next strip and the Victory race sit below the resource bar.
  const roomAbove = above >= insets.top && !(plate.edge && plate.top < height / 2);
  return roomAbove ? above : Math.max(insets.top, Math.min(height - insets.bottom - cardHeight, plate.bottom + 8));
};

/**
 * While the player is picking a map point (scout waypoints, a march origin or
 * target), a tap on a relic is that pick, not the relic's card: plates let the
 * tap through to the map and the tile tap does not open the card.
 */
export const mapPointPickArmed = (state: {
  readonly scoutDronePicking: { readonly active: boolean };
  readonly marchOriginPicking: { readonly active: boolean };
  readonly musterMarchTargeting: { readonly active: boolean };
}): boolean => state.scoutDronePicking.active || state.marchOriginPicking.active || state.musterMarchTargeting.active;

/**
 * Whether a plate lets taps through to the map. A plate on screen is a label over
 * the tiles it covers (the site's own tile opens its card), so it never takes a tap;
 * an edge tab is the only way to the off-screen site, so it does unless a map point is being picked.
 */
export const relicPlatePassesTaps = (edgeTab: boolean, mapPointPicking: boolean): boolean => !edgeTab || mapPointPicking;

export type EdgeTabCandidate = { readonly key: string; readonly distance: number };

/**
 * Which off-screen relic gets the one edge tab: the closest (player report
 * 2026-12-05: three stacked tabs covered the map; the minimap already shows
 * every site). The current tab holds unless another is clearly closer
 * (EDGE_TAB_SWITCH_MARGIN), so it does not flicker between two sites at about
 * the same distance as the camera moves.
 */
export const EDGE_TAB_SWITCH_MARGIN = { tiles: 8, share: 0.2 } as const;

export const pickEdgeTab = (candidates: readonly EdgeTabCandidate[], current: string | undefined): string | undefined => {
  let best: EdgeTabCandidate | undefined;
  for (const c of candidates) if (!best || c.distance < best.distance || (c.distance === best.distance && c.key < best.key)) best = c;
  const held = current === undefined ? undefined : candidates.find((c) => c.key === current);
  if (!held || !best) return best?.key;
  const margin = Math.max(EDGE_TAB_SWITCH_MARGIN.tiles, held.distance * EDGE_TAB_SWITCH_MARGIN.share);
  return best.distance < held.distance - margin ? best.key : held.key;
};
