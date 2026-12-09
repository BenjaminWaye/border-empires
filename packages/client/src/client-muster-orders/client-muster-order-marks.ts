// The map marks for a flag's orders (owner 2026-12-09, after the review of the confirm step: the
// targets should read as the flag's targets, not as the onboarding guide's gold rings). Each target
// tile gets a red diamond, and a dotted path runs from the flag to the first target so the order reads
// as "this flag goes there". Both renderers draw these marks: the 2D canvas in
// client-house-charges/client-map-guide-overlays-2d.ts and true 3D in client-map-3d-map-guide-overlay.ts.
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { orderPreviewMarks, type OrderPreviewTile } from "./client-muster-order-preview.js";

/** What the order marks read, optional so every renderer state type can pass through. */
export type OrderMarksState = Partial<Pick<ClientState, "orderPreview" | "selected" | "allies" | "activeTruces" | "tilesRevision" | "tiles" | "me">>;

/** Red diamond on each target, on a dark diamond so it reads on any ground. Radii are a share of one tile. */
export const ORDER_TARGET_COLOR = "#e8573f";
export const ORDER_TARGET_RADIUS = 0.2;
export const ORDER_TARGET_SHADOW = "rgba(18, 14, 8, 0.6)";
export const ORDER_TARGET_SHADOW_RADIUS = 0.28;
/** The path from the flag: pale red dots this far apart (tiles), at most ORDER_PATH_MAX_DOTS of them. */
export const ORDER_PATH_COLOR = "rgba(255, 190, 170, 0.9)";
export const ORDER_PATH_DOT_RADIUS = 0.08;
export const ORDER_PATH_SPACING = 0.6;
export const ORDER_PATH_MAX_DOTS = 64;

export type OrderMarkPoint = { x: number; y: number };
export type OrderMarks = { targets: readonly OrderPreviewTile[]; pathDots: readonly OrderMarkPoint[] };

const EMPTY: OrderMarks = { targets: [], pathDots: [] };

const wrap = (value: number, size: number): number => ((value % size) + size) % size;
const wrappedDelta = (from: number, to: number, size: number): number => {
  const delta = wrap(to - from, size);
  return delta > size / 2 ? delta - size : delta;
};

/** Dots from the flag toward `to`, the shortest way round the world, leaving both ends' markers clear. */
export const orderPathDots = (from: OrderMarkPoint, to: OrderMarkPoint): OrderMarkPoint[] => {
  const dx = wrappedDelta(from.x, to.x, WORLD_WIDTH);
  const dy = wrappedDelta(from.y, to.y, WORLD_HEIGHT);
  const length = Math.hypot(dx, dy);
  const gap = length - 2 * ORDER_TARGET_SHADOW_RADIUS;
  if (gap <= ORDER_PATH_SPACING) return [];
  // count + 1 dots, ends included: at most ORDER_PATH_MAX_DOTS.
  const count = Math.min(ORDER_PATH_MAX_DOTS - 1, Math.floor(gap / ORDER_PATH_SPACING));
  const step = gap / count;
  return Array.from({ length: count + 1 }, (_, index) => {
    const along = (ORDER_TARGET_SHADOW_RADIUS + index * step) / length;
    return { x: wrap(from.x + dx * along, WORLD_WIDTH), y: wrap(from.y + dy * along, WORLD_HEIGHT) };
  });
};

let pathCache: { from: OrderMarkPoint; to: OrderMarkPoint; dots: OrderMarkPoint[] } | undefined;

/** What to draw now: the open sheet's or just-set order's targets, else the selected flag's. */
export const orderMarks = (state: OrderMarksState, wallNowMs: number): OrderMarks => {
  const marks = orderPreviewMarks(state, wallNowMs);
  const first = marks?.tiles[0];
  if (!marks || !first) return EMPTY;
  const cached = pathCache;
  const same = cached && cached.from.x === marks.from.x && cached.from.y === marks.from.y && cached.to.x === first.x && cached.to.y === first.y;
  if (!same) pathCache = { from: marks.from, to: first, dots: orderPathDots(marks.from, first) };
  return { targets: marks.tiles, pathDots: pathCache!.dots };
};
