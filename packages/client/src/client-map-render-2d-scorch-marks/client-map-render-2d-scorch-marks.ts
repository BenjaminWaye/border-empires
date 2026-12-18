import type { ScorchMark } from "@border-empires/shared";
import { scorchMarkHash, scorchMarkStrength } from "../client-scorch-marks/client-scorch-marks.js";
import { fillScorchBlotch, type ScorchSpriteCache } from "./scorch-blotch-sprites.js";
import { CRATER_RADIUS_TILES, drawCrater2D } from "./crater-2d.js";

// 2D canvas counterpart of client-map-3d-scorch-marks.ts: each live burn on an
// explored, on-screen tile is a ragged charcoal blotch with a brown rim, its
// own shape and turn from a hash of its tile, ember flecks while fresh, and
// fading out over its last hours. Called from the field fx pass under the
// one-shot effects. The blotch comes from a sprite cache when one is given
// (scorch-blotch-sprites.ts); only the embers are drawn live. A Worldbreaker
// Shot's "crater" mark is a whole 3x3 hole instead (crater-2d.ts).

const SCORCH_EMBER_MS = 4 * 60_000;

export type ScorchMarks2DFrame = {
  readonly ctx: CanvasRenderingContext2D;
  readonly tileCenter: (x: number, y: number) => { sx: number; sy: number };
  readonly size: number;
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly nowMs: number;
  /** Only burns on tiles this player has explored are drawn. */
  readonly explored: (x: number, y: number) => boolean;
  /** Pre-rendered blotches; without one every blotch is drawn from scratch. */
  readonly sprites?: ScorchSpriteCache;
};

/** Returns how many burns were drawn. */
export const drawScorchMarks2D = (marks: Iterable<ScorchMark>, frame: ScorchMarks2DFrame): number => {
  const { ctx, size, nowMs } = frame;
  let drawn = 0;
  const craters: Array<{ mark: ScorchMark; sx: number; sy: number; radius: number; strength: number }> = [];
  frame.sprites?.beginFrame();
  for (const mark of marks) {
    const strength = scorchMarkStrength(mark, nowMs);
    if (strength <= 0) continue;
    const { sx, sy } = frame.tileCenter(mark.x, mark.y);
    const crater = mark.source === "crater";
    const radius = crater
      ? size * CRATER_RADIUS_TILES
      : size * (mark.source === "siege_engine" ? 0.62 : 0.42) * (0.9 + scorchMarkHash(mark.x, mark.y, 1) * 0.25);
    if (sx < -radius * 2 || sy < -radius * 2 || sx > frame.viewWidth + radius * 2 || sy > frame.viewHeight + radius * 2) continue;
    if (!frame.explored(mark.x, mark.y)) continue;
    if (crater) {
      // Drawn after the burns, so the hole isn't scorched over by the blasts round its rim.
      craters.push({ mark, sx, sy, radius, strength });
      continue;
    }
    ctx.save();
    ctx.globalAlpha = 0.8 * strength;
    if (!frame.sprites?.draw(ctx, mark, sx, sy, radius)) fillScorchBlotch(ctx, mark, sx, sy, radius);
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
  for (const crater of craters) {
    ctx.save();
    ctx.globalAlpha = crater.strength;
    drawCrater2D(ctx, crater.mark, crater.sx, crater.sy, crater.radius, nowMs);
    ctx.restore();
    drawn += 1;
  }
  return drawn;
};
