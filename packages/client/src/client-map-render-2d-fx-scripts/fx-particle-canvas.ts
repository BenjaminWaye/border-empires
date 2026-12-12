import { particleVisual, type FxParticle } from "../client-fx-physics/fx-particle-sim.js";
import { fxMarkFrame, type FxGroundMark } from "../client-fx-physics/fx-script.js";

// Canvas drawing for fx-particle-sim particles and fx-script ground marks on
// the 2D map. The map is top-down, so a particle's height lifts it up the
// screen and an airborne chunk casts a ground shadow at its landing spot;
// that keeps arcs, falls and bounces readable without a 3D camera.

/** Screen pixels a particle rises per tile of height, as a fraction of tile size. */
export const FX_2D_HEIGHT_LIFT = 0.75;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export const fxRgba = (r: number, g: number, b: number, a: number): string =>
  `rgba(${Math.round(clamp01(r) * 255)}, ${Math.round(clamp01(g) * 255)}, ${Math.round(clamp01(b) * 255)}, ${clamp01(a).toFixed(3)})`;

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
  ctx.globalCompositeOperation = p.kind === "smoke" ? "source-over" : "lighter";
  ctx.fillStyle = fxRgba(v.r, v.g, v.b, v.opacity * (p.kind === "smoke" ? 0.85 : 1));
  ctx.beginPath();
  ctx.arc(gx, sy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
};

/** Draws a ground mark (ring or flash) of an effect `ageSec` old, centred on screen point (cx, cy). */
export const drawFxGroundMark2D = (ctx: CanvasRenderingContext2D, mark: FxGroundMark, ageSec: number, cx: number, cy: number, size: number): void => {
  const frame = fxMarkFrame(mark, ageSec);
  if (!frame || frame.opacity <= 0.003) return;
  const x = cx + mark.x * size;
  const y = cy + mark.z * size;
  const [r, g, b] = mark.color;
  if (mark.kind === "ring") {
    ctx.strokeStyle = fxRgba(r, g, b, frame.opacity);
    const scale = mark.radius > 0 ? frame.radius / mark.radius : 1;
    ctx.lineWidth = Math.max(1, mark.width === undefined ? size * 0.07 : mark.width * size * scale);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, frame.radius * size), 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = fxRgba(r, g, b, frame.opacity);
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, frame.radius * size), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
};
