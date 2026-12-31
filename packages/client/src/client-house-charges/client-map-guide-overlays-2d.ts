// 2D canvas map guidance, drawn once per frame on the 2D renderer only (the
// true-3D counterpart is client-map-3d-map-guide-overlay.ts): the outlined
// and marked area of a focused House Charge, its dotted rough circles and link
// (client-house-charges-search-guide.ts), then the guide ring markers for both
// the onboarding guide, the focused charge (client-house-charges-map.ts) and a
// clicked scout find (client-scout-finding-highlight.ts).
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { drawOnboardingChecklistHighlights } from "../client-onboarding-checklist/client-onboarding-checklist-highlight.js";
import type { ClientState } from "../client-state/client-state.js";
import { chargeTintStyle, houseChargeAreaEdges, houseChargeTintTiles, type ChargeMapPoint, type ChargeTintStyle } from "./client-house-charges-map.js";
import { houseChargeSearchGuide } from "./client-house-charges-search-guide.js";
import { mapGuideRingTiles } from "./client-map-guide-ring-tiles.js";
import {
  ORDER_PATH_COLOR,
  ORDER_PATH_DOT_RADIUS,
  ORDER_TARGET_COLOR,
  ORDER_TARGET_RADIUS,
  ORDER_TARGET_SHADOW,
  ORDER_TARGET_SHADOW_RADIUS,
  orderMarks,
  type OrderMarksState
} from "../client-muster-orders/client-muster-order-marks.js";

/**
 * Charge-area tiles other than a Three Monumental Cities landmass get one small marker at the tile's centre instead of a
 * shaded square (owner 2026-12-06: per-tile hatched and dotted squares looked broken, and in true-3D they sank into
 * hills). Shared by both renderers; radii are half-diagonals as a share of one tile.
 * Garrisoned: a filled green diamond. Own ungarrisoned frontier (the tiles to act on): a hollow gold diamond.
 * Both sit on a dark diamond so they read on sand, grass or snow. Land the player doesn't hold: a faint dot.
 */
export const CHARGE_MARKER_SHADOW = "rgba(18, 14, 8, 0.55)";
export const CHARGE_MARKER_SHADOW_RADIUS = 0.24;
export const CHARGE_MARKER_GARRISONED = "#5fd36a";
export const CHARGE_MARKER_GARRISONED_RADIUS = 0.15;
export const CHARGE_MARKER_OPEN = "#f0cf82";
export const CHARGE_MARKER_OPEN_OUTER_RADIUS = 0.2;
export const CHARGE_MARKER_OPEN_INNER_RADIUS = 0.11;
export const CHARGE_MARKER_UNOWNED = "rgba(255, 232, 170, 0.6)";
export const CHARGE_MARKER_UNOWNED_RADIUS = 0.07;

/** A Three Monumental Cities landmass: a light gold wash, only to show where it is. */
export const CHARGE_TINT_PLAIN = "rgba(240, 207, 130, 0.28)";
export const CHARGE_OUTLINE = "rgba(240, 207, 130, 0.95)";
/** Rough search circles: gold dots, the area outline's colour. The link between two towns: smaller pale dots. */
export const CHARGE_RING_DOT = CHARGE_OUTLINE;
export const CHARGE_LINK_DOT = "rgba(255, 244, 214, 0.9)";
/** Dot radii as a share of one tile. */
export const CHARGE_RING_DOT_RADIUS = 0.16;
export const CHARGE_LINK_DOT_RADIUS = 0.12;

const traceDiamond = (ctx: CanvasRenderingContext2D, sx: number, sy: number, r: number): void => {
  ctx.moveTo(sx, sy - r);
  ctx.lineTo(sx + r, sy);
  ctx.lineTo(sx, sy + r);
  ctx.lineTo(sx - r, sy);
  ctx.closePath();
};

/** One centre marker per charge-area tile (see CHARGE_MARKER_SHADOW). */
const drawAreaMarker = (ctx: CanvasRenderingContext2D, style: Exclude<ChargeTintStyle, "plain">, sx: number, sy: number, size: number): void => {
  if (style === "unowned") {
    const r = Math.max(1, size * CHARGE_MARKER_UNOWNED_RADIUS);
    ctx.fillStyle = CHARGE_MARKER_UNOWNED;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.fillStyle = CHARGE_MARKER_SHADOW;
  ctx.beginPath();
  traceDiamond(ctx, sx, sy, Math.max(2, size * CHARGE_MARKER_SHADOW_RADIUS));
  ctx.fill();
  if (style === "garrisoned") {
    ctx.fillStyle = CHARGE_MARKER_GARRISONED;
    ctx.beginPath();
    traceDiamond(ctx, sx, sy, Math.max(1.5, size * CHARGE_MARKER_GARRISONED_RADIUS));
    ctx.fill();
    return;
  }
  ctx.strokeStyle = CHARGE_MARKER_OPEN;
  ctx.lineWidth = Math.max(1, size * (CHARGE_MARKER_OPEN_OUTER_RADIUS - CHARGE_MARKER_OPEN_INNER_RADIUS));
  ctx.beginPath();
  traceDiamond(ctx, sx, sy, Math.max(1.5, size * (CHARGE_MARKER_OPEN_OUTER_RADIUS + CHARGE_MARKER_OPEN_INNER_RADIUS) / 2));
  ctx.stroke();
};

const drawDots = (deps: MapGuideOverlays2dDeps, dots: readonly ChargeMapPoint[], color: string, radius: number): void => {
  if (dots.length === 0) return;
  const { ctx, size } = deps;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const dot of dots) {
    const { sx, sy } = deps.worldToScreen(dot.x, dot.y, size, deps.halfW, deps.halfH);
    const r = Math.max(1.5, size * radius);
    ctx.moveTo(sx + r, sy);
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
  }
  ctx.fill();
};

export type MapGuideOverlays2dDeps = {
  ctx: CanvasRenderingContext2D;
  worldToScreen: (wx: number, wy: number, size: number, halfW: number, halfH: number) => { sx: number; sy: number };
  size: number;
  halfW: number;
  halfH: number;
  nowMs: number;
};

export const drawMapGuideOverlays = (
  state: Pick<ClientState, "onboardingHighlightTiles" | "houseCharges" | "houseChargeFocusId" | "tiles" | "me"> & Partial<Pick<ClientState, "scoutFindingHighlight" | "garrisonMany" | "tilesRevision" | "scoutDronePicking">> & OrderMarksState,
  deps: MapGuideOverlays2dDeps
): void => {
  const tint = houseChargeTintTiles(state);
  if (tint.length > 0) {
    const { ctx, size } = deps;
    ctx.save();
    for (const tile of tint) {
      const { sx, sy } = deps.worldToScreen(tile.x, tile.y, size, deps.halfW, deps.halfH);
      const style = chargeTintStyle(tile);
      if (style !== "plain") continue;
      ctx.fillStyle = CHARGE_TINT_PLAIN;
      ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
    }
    // Gold outline around the whole area: with only centre markers inside, it is what shows the area's extent.
    ctx.strokeStyle = CHARGE_OUTLINE;
    ctx.lineWidth = Math.max(2, size * 0.12);
    ctx.beginPath();
    for (const edge of houseChargeAreaEdges(tint, WORLD_WIDTH, WORLD_HEIGHT)) {
      const { sx, sy } = deps.worldToScreen(edge.x, edge.y, size, deps.halfW, deps.halfH);
      const half = size / 2;
      const [x1, y1, x2, y2] = edge.side === "N" ? [-half, -half, half, -half] : edge.side === "S" ? [-half, half, half, half] : edge.side === "E" ? [half, -half, half, half] : [-half, -half, -half, half];
      ctx.moveTo(sx + x1, sy + y1);
      ctx.lineTo(sx + x2, sy + y2);
    }
    ctx.stroke();
    for (const tile of tint) {
      const style = chargeTintStyle(tile);
      if (style === "plain") continue;
      const { sx, sy } = deps.worldToScreen(tile.x, tile.y, size, deps.halfW, deps.halfH);
      drawAreaMarker(ctx, style, sx, sy, size);
    }
    ctx.restore();
  }
  const guide = houseChargeSearchGuide(state, WORLD_WIDTH, WORLD_HEIGHT);
  if (guide.ringDots.length > 0 || guide.linkDots.length > 0) {
    deps.ctx.save();
    drawDots(deps, guide.linkDots, CHARGE_LINK_DOT, CHARGE_LINK_DOT_RADIUS);
    drawDots(deps, guide.ringDots, CHARGE_RING_DOT, CHARGE_RING_DOT_RADIUS);
    deps.ctx.restore();
  }
  drawOrderMarks(deps, orderMarks(state, Date.now()));
  drawOnboardingChecklistHighlights(mapGuideRingTiles(state, Date.now()), deps);
};

/** A flag's order targets (client-muster-order-marks.ts): the path from the flag, then a red diamond per target. */
const drawOrderMarks = (deps: MapGuideOverlays2dDeps, marks: ReturnType<typeof orderMarks>): void => {
  if (marks.targets.length === 0) return;
  const { ctx, size } = deps;
  ctx.save();
  drawDots(deps, marks.pathDots, ORDER_PATH_COLOR, ORDER_PATH_DOT_RADIUS);
  for (const [color, radius] of [[ORDER_TARGET_SHADOW, ORDER_TARGET_SHADOW_RADIUS], [ORDER_TARGET_COLOR, ORDER_TARGET_RADIUS]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const tile of marks.targets) {
      const { sx, sy } = deps.worldToScreen(tile.x, tile.y, size, deps.halfW, deps.halfH);
      traceDiamond(ctx, sx, sy, Math.max(2, size * radius));
    }
    ctx.fill();
  }
  ctx.restore();
};
