// 2D-canvas twin of the true-3D Planetary Defense camp models
// (client-map-3d-planetary-defense-camp/), drawn under the camp's patrolling
// soldiers by client-map-render-planetary-defense-overlay.ts:
//
//   outpost  a squat concrete pillbox with a dark firing slit, and a row of
//            sandbags along the front edge of the tile.
//   banner   a captured town or dock keeps its own icon; the camp only plants
//            a war banner on a pole at the tile's bottom-right corner, where it
//            does not cover the town (the 3D banner's corner too).
//
// Pure canvas paths (no images and no arcs), like the other 2D overlays.
import type { PlanetaryDefenseCampKind } from "../client-planetary-defense-style.js";

const CONCRETE = "#8a8a80";
const CONCRETE_SHADE = "#64645c";
const SLIT = "rgba(14, 15, 18, 0.95)";
// Weathered grey-khaki, like the 3D barricade (match_tone in the bake).
const SANDBAG = "#7f7a6c";
const POLE = "#3b3a36";
const CLOTH = "#4a5058";
const CLOTH_STRIPE = "#b23a2e";
const OUTLINE = "rgba(12, 14, 18, 0.8)";

const drawOutpost = (ctx: CanvasRenderingContext2D, px: number, py: number, size: number): void => {
  const cx = px + size / 2;
  const top = py + size * 0.3;
  const base = py + size * 0.62;
  const halfTop = size * 0.2;
  const halfBase = size * 0.27;
  // Pillbox body: a trapezoid, lit roof edge, shaded front.
  ctx.beginPath();
  ctx.moveTo(cx - halfTop, top);
  ctx.lineTo(cx + halfTop, top);
  ctx.lineTo(cx + halfBase, base);
  ctx.lineTo(cx - halfBase, base);
  ctx.closePath();
  ctx.fillStyle = CONCRETE;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = CONCRETE_SHADE;
  ctx.fillRect(cx - halfBase * 0.92, top + (base - top) * 0.55, halfBase * 1.84, (base - top) * 0.45);
  ctx.fillStyle = SLIT;
  ctx.fillRect(cx - halfTop * 0.7, top + (base - top) * 0.32, halfTop * 1.4, Math.max(1, size * 0.04));
  // Sandbag row along the front edge.
  const bags = 4;
  const bagW = size * 0.13;
  const bagH = size * 0.07;
  const rowY = py + size * 0.78;
  ctx.fillStyle = SANDBAG;
  for (let i = 0; i < bags; i += 1) {
    const x = cx - (bags * bagW) / 2 + i * bagW;
    ctx.fillRect(x + 0.5, rowY, bagW - 1, bagH);
  }
};

const drawBanner = (ctx: CanvasRenderingContext2D, px: number, py: number, size: number): void => {
  const poleX = px + size * 0.78;
  const poleTop = py + size * 0.5;
  const poleBase = py + size * 0.92;
  ctx.strokeStyle = POLE;
  ctx.lineWidth = Math.max(1, size * 0.04);
  ctx.beginPath();
  ctx.moveTo(poleX, poleBase);
  ctx.lineTo(poleX, poleTop);
  ctx.stroke();
  // Cloth hanging left of the pole, with a ragged swallowtail.
  const w = size * 0.22;
  const h = size * 0.24;
  ctx.beginPath();
  ctx.moveTo(poleX, poleTop + size * 0.02);
  ctx.lineTo(poleX - w, poleTop + size * 0.02);
  ctx.lineTo(poleX - w * 0.75, poleTop + h * 0.55);
  ctx.lineTo(poleX - w, poleTop + h);
  ctx.lineTo(poleX, poleTop + h);
  ctx.closePath();
  ctx.fillStyle = CLOTH;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(0.75, size * 0.02);
  ctx.stroke();
  ctx.fillStyle = CLOTH_STRIPE;
  ctx.fillRect(poleX - w * 0.82, poleTop + h * 0.45, w * 0.82, Math.max(1, h * 0.14));
};

/** Draws the camp's own structure for a tile of `size` pixels at (px, py). */
export const drawPlanetaryDefenseCamp2D = (
  ctx: CanvasRenderingContext2D,
  kind: PlanetaryDefenseCampKind,
  px: number,
  py: number,
  size: number
): void => {
  ctx.save();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(0.75, size * 0.025);
  ctx.lineJoin = "round";
  if (kind === "outpost") drawOutpost(ctx, px, py, size);
  else drawBanner(ctx, px, py, size);
  ctx.restore();
};
