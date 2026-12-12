import { particleVisual, type FxParticle } from "../client-fx-physics/fx-particle-sim.js";
import { fxMarkFrame, type FxGroundMark } from "../client-fx-physics/fx-script.js";
import { fxGlowLargeness, fxUnderlayOpacity, fxUnderlayRgb } from "../client-fx-physics/fx-glow-contrast.js";
import type { Rgb } from "../client-fx-physics/fx-particle-sim.js";

// Canvas drawing for fx-particle-sim particles and fx-script ground marks on
// the 2D map. The map is top-down, so a particle's height lifts it up the
// screen and an airborne chunk casts a ground shadow at its landing spot;
// that keeps arcs, falls and bounces readable without a 3D camera.
//
// Glows ('lighter' compositing) draw over a darker, saturated 'source-over'
// underlay of their hue (client-fx-physics/fx-glow-contrast.ts), so violet,
// cyan or pink stay coloured on bright grass and snow instead of washing out.

/** Screen pixels a particle rises per tile of height, as a fraction of tile size. */
export const FX_2D_HEIGHT_LIFT = 0.75;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export const fxRgba = (r: number, g: number, b: number, a: number): string =>
  `rgba(${Math.round(clamp01(r) * 255)}, ${Math.round(clamp01(g) * 255)}, ${Math.round(clamp01(b) * 255)}, ${clamp01(a).toFixed(3)})`;

const fillCircle = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void => {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
};

/**
 * An additive glow disc of colour `rgb` (sRGB 0..1) over its underlay.
 * `underlayWeight` (0..1) scales the underlay, e.g. to skip it for tiny sparks.
 */
export const drawFxGlowDisc2D = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, rgb: Rgb, opacity: number, underlayWeight = 1): void => {
  const underlayAlpha = fxUnderlayOpacity(rgb, opacity) * underlayWeight;
  if (underlayAlpha > 0.003) {
    const [ur, ug, ub] = fxUnderlayRgb(rgb);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = fxRgba(ur, ug, ub, underlayAlpha);
    fillCircle(ctx, x, y, radius);
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = fxRgba(rgb[0], rgb[1], rgb[2], opacity);
  fillCircle(ctx, x, y, radius);
  ctx.globalCompositeOperation = "source-over";
};

/** A shockwave ring of colour `rgb` with a wider darker underlay band beneath it. */
export const drawFxGlowRing2D = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, lineWidth: number, rgb: Rgb, opacity: number): void => {
  const underlayAlpha = fxUnderlayOpacity(rgb, opacity);
  ctx.globalCompositeOperation = "source-over";
  if (underlayAlpha > 0.003) {
    const [ur, ug, ub] = fxUnderlayRgb(rgb);
    ctx.strokeStyle = fxRgba(ur, ug, ub, underlayAlpha);
    ctx.lineWidth = lineWidth * 1.8;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = fxRgba(rgb[0], rgb[1], rgb[2], opacity);
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
};

/** Draws one visible particle of an effect centred on screen point (cx, cy). */
export const drawFxParticle2D = (ctx: CanvasRenderingContext2D, p: FxParticle, cx: number, cy: number, size: number): void => {
  const v = particleVisual(p);
  if (v.opacity <= 0.003) return;
  const gx = cx + p.x * size;
  const gy = cy + p.z * size;
  const sy = gy - Math.max(0, p.y) * size * FX_2D_HEIGHT_LIFT;
  const radius = Math.max(0.6, v.radius * size);
  if (p.kind === "debris") {
    const shrink = Math.sqrt(v.opacity);
    if (p.y > p.size0 * 1.5) {
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.25 * shrink).toFixed(3)})`;
      ctx.fillRect(gx - radius * 0.7, gy - radius * 0.35, radius * 1.4, radius * 0.7);
    }
    ctx.save();
    ctx.translate(gx, sy);
    ctx.rotate(p.rotation);
    ctx.fillStyle = fxRgba(v.r, v.g, v.b, 1);
    const half = radius * shrink;
    ctx.fillRect(-half, -half, half * 2, half * 2);
    ctx.restore();
    return;
  }
  if (p.kind === "smoke") {
    ctx.fillStyle = fxRgba(v.r, v.g, v.b, v.opacity * 0.85);
    fillCircle(ctx, gx, sy, radius);
    return;
  }
  drawFxGlowDisc2D(ctx, gx, sy, radius, [v.r, v.g, v.b], v.opacity, fxGlowLargeness(v.radius));
};

/** Draws a ground mark (ring or flash) of an effect `ageSec` old, centred on screen point (cx, cy). */
export const drawFxGroundMark2D = (ctx: CanvasRenderingContext2D, mark: FxGroundMark, ageSec: number, cx: number, cy: number, size: number): void => {
  const frame = fxMarkFrame(mark, ageSec);
  if (!frame || frame.opacity <= 0.003) return;
  const x = cx + mark.x * size;
  const y = cy + mark.z * size;
  if (mark.kind === "ring") {
    const scale = mark.radius > 0 ? frame.radius / mark.radius : 1;
    const lineWidth = Math.max(1, mark.width === undefined ? size * 0.07 : mark.width * size * scale);
    drawFxGlowRing2D(ctx, x, y, Math.max(1, frame.radius * size), lineWidth, mark.color, frame.opacity);
    return;
  }
  drawFxGlowDisc2D(ctx, x, y, Math.max(1, frame.radius * size), mark.color, frame.opacity);
};
