import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { toroidDelta } from "../client-map-3d-pointer-pick.js";
import { siphonDrainTowerTile, tileIsSiphonDrained } from "../client-siphon-drain/client-siphon-drain.js";
import {
  CURRENT_TOWER_INSET_TILES,
  SPARKS_PER_TILE,
  currentJag,
  currentPointCount,
  currentPulse,
  flickerPattern,
  hash01,
  sparkLit,
  sparkPoints
} from "../client-siphon-drain/client-siphon-drain-bolts.js";

// 2D canvas Siphon overlays (docs/game-mechanics.md "Siphon"), drawn per visible tile
// by client-runtime-loop.ts's two tile passes (2D renderer only; the true-3D
// twins are client-map-3d-siphon-drain/ and the 3D siphon-mode badge):
//   - a drained tile (`tile.sabotage`, still live) crackles with sparks, and a
//     current runs from it to the caster's Aether Tower, bright packets flowing
//     towards the tower. A Siphon redirects output, it doesn't break the site,
//     so this is no longer a red X. Bolt shapes are shared with 3D
//     (client-siphon-drain-bolts.ts);
//   - a tower locked into siphon mode (`tile.observatory.siphon`) gets a
//     crimson ring with a teal inward spiral.
// Shown for every owner's tower, so a victim can see what is draining them.
const HALO = "rgba(6, 158, 199, ";
const CORE = "rgba(220, 255, 255, ";

// Segment brightness is quantised into GLOW_LEVELS buckets and each bucket is one
// path, so a bolt costs at most 2 * GLOW_LEVELS strokes however long it is.
const GLOW_LEVELS = 4;
const HALO_STYLES = Array.from({ length: GLOW_LEVELS }, (_, level) => `${HALO}${(0.55 * ((level + 1) / GLOW_LEVELS)).toFixed(3)})`);
const CORE_STYLES = Array.from({ length: GLOW_LEVELS }, (_, level) => `${CORE}${(0.6 + 0.4 * ((level + 1) / GLOW_LEVELS)).toFixed(3)})`);
const glowLevel = (glow: number): number => Math.min(GLOW_LEVELS - 1, Math.max(0, Math.ceil(glow * GLOW_LEVELS) - 1));

const strokeBolt = (ctx: CanvasRenderingContext2D, points: ReadonlyArray<{ x: number; y: number; glow: number }>, size: number): void => {
  for (let layer = 0; layer < 2; layer += 1) {
    ctx.lineWidth = layer === 0 ? Math.max(2, size * 0.14) : Math.max(1, size * 0.04);
    for (let level = 0; level < GLOW_LEVELS; level += 1) {
      let started = false;
      for (let i = 1; i < points.length; i += 1) {
        const b = points[i]!;
        if (glowLevel(b.glow) !== level) continue;
        if (!started) {
          ctx.strokeStyle = (layer === 0 ? HALO_STYLES : CORE_STYLES)[level]!;
          ctx.beginPath();
          started = true;
        }
        const a = points[i - 1]!;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      if (started) ctx.stroke();
    }
  }
};

const drawDrainSparks2D = (ctx: CanvasRenderingContext2D, tile: Pick<Tile, "x" | "y">, px: number, py: number, size: number, nowMs: number): void => {
  const salt = Math.floor(hash01(tile.x, tile.y) * 1000);
  for (let bolt = 0; bolt < SPARKS_PER_TILE; bolt += 1) {
    if (!sparkLit(nowMs, salt, bolt)) continue;
    const points = sparkPoints(salt, bolt, nowMs).map((p) => ({ x: px + (p.x + 0.5) * size, y: py + (p.z + 0.5) * size, glow: 1 }));
    strokeBolt(ctx, points, size);
  }
};

const drawDrainCurrent2D = (
  ctx: CanvasRenderingContext2D,
  tile: Pick<Tile, "x" | "y">,
  tower: { x: number; y: number },
  px: number,
  py: number,
  size: number,
  nowMs: number
): void => {
  const dx = toroidDelta(tile.x, tower.x, WORLD_WIDTH);
  const dy = toroidDelta(tile.y, tower.y, WORLD_HEIGHT);
  const length = Math.hypot(dx, dy);
  const runLength = length - CURRENT_TOWER_INSET_TILES;
  if (runLength <= 0) return;
  const salt = Math.floor(hash01(tile.x, tile.y) * 1000);
  const pattern = flickerPattern(nowMs, salt);
  const count = currentPointCount(runLength);
  const points: Array<{ x: number; y: number; glow: number }> = [];
  for (let i = 0; i < count; i += 1) {
    const along = (i / (count - 1)) * runLength;
    const jag = currentJag(i, count, salt, pattern);
    const tx = (along / length) * dx - (dy / length) * jag;
    const ty = (along / length) * dy + (dx / length) * jag;
    points.push({ x: px + (0.5 + tx) * size, y: py + (0.5 + ty) * size, glow: currentPulse(along, nowMs) });
  }
  strokeBolt(ctx, points, size);
};

export const drawSiphonOverlay2D = (
  ctx: CanvasRenderingContext2D,
  tile: Pick<Tile, "x" | "y" | "sabotage" | "observatory">,
  px: number,
  py: number,
  size: number,
  nowMs: number
): void => {
  if (tileIsSiphonDrained(tile, nowMs)) {
    const previousLineWidth = ctx.lineWidth;
    const tower = siphonDrainTowerTile(tile);
    if (tower) drawDrainCurrent2D(ctx, tile, tower, px, py, size, nowMs);
    drawDrainSparks2D(ctx, tile, px, py, size, nowMs);
    ctx.lineWidth = previousLineWidth;
  }
  if (!tile.observatory?.siphon) return;
  const cx = px + size / 2;
  const cy = py + size / 2;
  const radius = Math.max(3, size / 2 - 2);
  const previousLineWidth = ctx.lineWidth;
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 109, 115, 0.95)";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  // Slowly turning inward spiral: "draining toward this tower".
  const spin = ((nowMs % 3_000) / 3_000) * Math.PI * 2;
  ctx.strokeStyle = "rgba(70, 240, 210, 0.95)";
  ctx.beginPath();
  for (let step = 0; step <= 24; step += 1) {
    const t = step / 24;
    const angle = spin + t * Math.PI * 3;
    const r = (radius - 2) * (1 - t * 0.85);
    if (step === 0) ctx.moveTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
    else ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  }
  ctx.stroke();
  ctx.lineWidth = previousLineWidth;
};
