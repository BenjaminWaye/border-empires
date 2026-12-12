import type { ScorchMark } from "@border-empires/shared";
import { scorchMarkHash, scorchMarkStrength } from "../client-scorch-marks/client-scorch-marks.js";

// 2D canvas counterpart of client-map-3d-scorch-marks.ts: each live burn on an
// explored, on-screen tile is a ragged charcoal blotch with a brown rim, its
// own shape and turn from a hash of its tile, ember flecks while fresh, and
// fading out over its last hours. Called from the field fx pass under the
// one-shot effects.

const SCORCH_EMBER_MS = 4 * 60_000;
const OUTLINE_POINTS = 14;

export type ScorchMarks2DFrame = {
  readonly ctx: CanvasRenderingContext2D;
  readonly tileCenter: (x: number, y: number) => { sx: number; sy: number };
  readonly size: number;
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly nowMs: number;
  /** Only burns on tiles this player has explored are drawn. */
  readonly explored: (x: number, y: number) => boolean;
};

const traceBlotch = (ctx: CanvasRenderingContext2D, mark: ScorchMark, sx: number, sy: number, radius: number): void => {
  const turn = scorchMarkHash(mark.x, mark.y, 2) * Math.PI * 2;
  ctx.beginPath();
  for (let i = 0; i <= OUTLINE_POINTS; i += 1) {
    const angle = turn + (i / OUTLINE_POINTS) * Math.PI * 2;
    const wobble = 0.72 + 0.4 * scorchMarkHash(mark.x, mark.y, 10 + (i % OUTLINE_POINTS));
    const px = sx + Math.cos(angle) * radius * wobble;
    const py = sy + Math.sin(angle) * radius * wobble;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
};

/** Returns how many burns were drawn. */
export const drawScorchMarks2D = (marks: Iterable<ScorchMark>, frame: ScorchMarks2DFrame): number => {
  const { ctx, size, nowMs } = frame;
  let drawn = 0;
  for (const mark of marks) {
    const strength = scorchMarkStrength(mark, nowMs);
    if (strength <= 0) continue;
    const { sx, sy } = frame.tileCenter(mark.x, mark.y);
    const radius = size * (mark.source === "siege_engine" ? 0.62 : 0.42) * (0.9 + scorchMarkHash(mark.x, mark.y, 1) * 0.25);
    if (sx < -radius * 2 || sy < -radius * 2 || sx > frame.viewWidth + radius * 2 || sy > frame.viewHeight + radius * 2) continue;
    if (!frame.explored(mark.x, mark.y)) continue;
    ctx.save();
    ctx.globalAlpha = 0.8 * strength;
    const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius * 1.15);
    gradient.addColorStop(0, "rgba(14, 11, 9, 1)");
    gradient.addColorStop(0.55, "rgba(30, 22, 16, 0.92)");
    gradient.addColorStop(1, "rgba(70, 46, 28, 0)");
    ctx.fillStyle = gradient;
    traceBlotch(ctx, mark, sx, sy, radius);
    ctx.fill();
    const heat = Math.max(0, 1 - (nowMs - mark.occurredAt) / SCORCH_EMBER_MS);
    if (heat > 0 && size >= 10) {
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 5; i += 1) {
        const angle = scorchMarkHash(mark.x, mark.y, 30 + i) * Math.PI * 2;
        const dist = scorchMarkHash(mark.x, mark.y, 40 + i) * radius * 0.55;
        const flicker = 0.6 + 0.4 * Math.sin(nowMs / 140 + i * 2.1 + mark.x);
        ctx.fillStyle = `rgba(255, 110, 30, ${(0.75 * heat * flicker).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx + Math.cos(angle) * dist, sy + Math.sin(angle) * dist, Math.max(1, size * 0.035), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    drawn += 1;
  }
  return drawn;
};
