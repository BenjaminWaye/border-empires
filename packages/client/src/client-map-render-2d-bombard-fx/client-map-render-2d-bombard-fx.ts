import { createFxParticleSim, isVisible, particleVisual, type FxParticle, type FxParticleSim } from "../client-fx-physics/fx-particle-sim.js";
import { BOMBARD_SCRIPT_MAX_SEC, DEFAULT_BOMBARD_PALETTE, hexToRgb, scriptBombardTile, type BombardPalette, type FxRandom } from "../client-fx-physics/fx-bombard-recipes.js";

// 2D canvas twin of client-map-3d-bombard-fx.ts. The same particle physics and
// impact choreography (client-fx-physics/) drive both renderers; here each
// particle is projected onto the top-down map, with height lifting it up the
// screen and a ground shadow showing where it will land, so debris visibly
// arcs, falls and bounces. Drawn only while the 2D renderer is active
// (client-runtime-loop-2d-fx-pass.ts); the true-3D map drains the same queues itself.

export const BOMBARD_FX_2D_DURATION_MS = Math.ceil(BOMBARD_SCRIPT_MAX_SEC * 1000) + 200;
const MAX_ENTRIES = 12;
const BUSY_ENTRY_COUNT = 4;
const PARTICLE_CAPACITY_PER_ENTRY = 1200;
/** Screen pixels a particle rises per tile of height, as a fraction of tile size (a steep oblique look). */
const HEIGHT_LIFT = 0.75;
const RING_MS = 600;
const FLASH_MS = 180;
const SCORCH_HOLD_MS = 1200;

const SIEGE_PALETTE: BombardPalette = { hot: hexToRgb("#7a3bff"), flash: hexToRgb("#c79bff") };

export type BombardTileOutcome2D = { readonly dx: number; readonly dy: number; readonly outcome: "hit" | "miss" };

export type BombardFxQueues2D = {
  bombardFxQueue: Array<{ x: number; y: number; tiles: BombardTileOutcome2D[] }>;
  siegeBombardFxQueue: Array<{ x: number; y: number }>;
};

export type BombardFx2DFrame = {
  readonly ctx: CanvasRenderingContext2D;
  /** Screen centre of a world tile. */
  readonly tileCenter: (wx: number, wy: number) => { readonly sx: number; readonly sy: number };
  readonly size: number;
  readonly nowMs: number;
};

type Impact2D = { readonly x: number; readonly z: number; readonly impactMs: number; readonly palette: BombardPalette };

type Entry2D = {
  readonly wx: number;
  readonly wy: number;
  readonly sim: FxParticleSim;
  readonly impacts: Impact2D[];
  readonly startedAt: number;
  lastStepAt: number;
};

export type BombardFx2D = {
  /** Moves queued strikes into live effects. Call once per 2D frame. */
  readonly drain: (queues: BombardFxQueues2D, nowMs: number) => void;
  readonly draw: (frame: BombardFx2DFrame) => void;
  readonly liveCount: () => number;
};

export type BombardFx2DOptions = {
  readonly random?: FxRandom;
  readonly reducedMotion?: () => boolean;
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const rgba = (r: number, g: number, b: number, a: number): string =>
  `rgba(${Math.round(clamp01(r) * 255)}, ${Math.round(clamp01(g) * 255)}, ${Math.round(clamp01(b) * 255)}, ${clamp01(a).toFixed(3)})`;

const prefersReducedMotion = (): boolean => {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
};

const drawParticle = (ctx: CanvasRenderingContext2D, p: FxParticle, cx: number, cy: number, size: number): void => {
  const v = particleVisual(p);
  if (v.opacity <= 0.003) return;
  const gx = cx + p.x * size;
  const gy = cy + p.z * size;
  const sy = gy - Math.max(0, p.y) * size * HEIGHT_LIFT;
  const radius = Math.max(0.6, v.radius * size);
  if (p.kind === "debris") {
    const shrink = Math.sqrt(v.opacity);
    // Ground shadow first, so airborne chunks visibly hang above their landing spot.
    if (p.y > p.size0 * 1.5) {
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.25 * shrink).toFixed(3)})`;
      ctx.fillRect(gx - radius * 0.7, gy - radius * 0.35, radius * 1.4, radius * 0.7);
    }
    ctx.save();
    ctx.translate(gx, sy);
    ctx.rotate(p.rotation);
    ctx.fillStyle = rgba(v.r, v.g, v.b, 1);
    const half = radius * shrink;
    ctx.fillRect(-half, -half, half * 2, half * 2);
    ctx.restore();
    return;
  }
  ctx.globalCompositeOperation = p.kind === "smoke" ? "source-over" : "lighter";
  ctx.fillStyle = rgba(v.r, v.g, v.b, v.opacity * (p.kind === "smoke" ? 0.85 : 1));
  ctx.beginPath();
  ctx.arc(gx, sy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
};

const drawImpact = (ctx: CanvasRenderingContext2D, impact: Impact2D, age: number, cx: number, cy: number, size: number): void => {
  const since = age - impact.impactMs;
  if (since < 0) return;
  const x = cx + impact.x * size;
  const y = cy + impact.z * size;
  const scorchOut = clamp01((since - SCORCH_HOLD_MS) / (BOMBARD_FX_2D_DURATION_MS - impact.impactMs - SCORCH_HOLD_MS));
  ctx.fillStyle = `rgba(26, 20, 16, ${(0.5 * clamp01(since / 120) * (1 - scorchOut)).toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(x, y, size * 0.42, 0, Math.PI * 2);
  ctx.fill();
  const [hr, hg, hb] = impact.palette.hot;
  const [fr, fg, fb] = impact.palette.flash;
  const ringT = clamp01(since / RING_MS);
  if (ringT < 1) {
    ctx.strokeStyle = rgba(hr, hg, hb, 0.85 * (1 - ringT) * (1 - ringT));
    ctx.lineWidth = Math.max(1, size * 0.08);
    ctx.beginPath();
    ctx.arc(x, y, size * 0.34 * (1 + (1 - (1 - ringT) * (1 - ringT)) * 2.4), 0, Math.PI * 2);
    ctx.stroke();
  }
  const flashT = clamp01(since / FLASH_MS);
  if (flashT < 1) {
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = rgba(fr, fg, fb, 0.9 * (1 - flashT));
    ctx.beginPath();
    ctx.arc(x, y, size * 0.42 * (0.8 + flashT * 0.9), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
};

export const createBombardFx2D = (options: BombardFx2DOptions = {}): BombardFx2D => {
  const random = options.random ?? Math.random;
  const reducedMotion = options.reducedMotion ?? prefersReducedMotion;
  const entries: Entry2D[] = [];

  const addStrike = (wx: number, wy: number, tiles: readonly BombardTileOutcome2D[], palette: BombardPalette, nowMs: number): void => {
    while (entries.length >= MAX_ENTRIES) entries.shift();
    const scale = (reducedMotion() ? 0.35 : 1) * (entries.length >= BUSY_ENTRY_COUNT ? 0.55 : 1);
    const sim = createFxParticleSim(PARTICLE_CAPACITY_PER_ENTRY);
    const impacts: Impact2D[] = [];
    for (const tile of tiles) {
      const script = scriptBombardTile(sim, random, tile.dx, tile.dy, tile.outcome, palette, { scale });
      if (tile.outcome === "hit") impacts.push({ x: tile.dx, z: tile.dy, impactMs: script.impactDelaySec * 1000, palette });
    }
    entries.push({ wx, wy, sim, impacts, startedAt: nowMs, lastStepAt: nowMs });
  };

  const drain = (queues: BombardFxQueues2D, nowMs: number): void => {
    for (const cast of queues.bombardFxQueue.splice(0)) addStrike(cast.x, cast.y, cast.tiles, DEFAULT_BOMBARD_PALETTE, nowMs);
    for (const cast of queues.siegeBombardFxQueue.splice(0)) addStrike(cast.x, cast.y, [{ dx: 0, dy: 0, outcome: "hit" }], SIEGE_PALETTE, nowMs);
  };

  const draw = (frame: BombardFx2DFrame): void => {
    const { ctx, size, nowMs } = frame;
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i]!;
      const age = nowMs - entry.startedAt;
      if (age >= BOMBARD_FX_2D_DURATION_MS) {
        entries.splice(i, 1);
        continue;
      }
      if (nowMs > entry.lastStepAt) {
        entry.sim.step((nowMs - entry.lastStepAt) / 1000);
        entry.lastStepAt = nowMs;
      }
      const { sx, sy } = frame.tileCenter(entry.wx, entry.wy);
      ctx.save();
      for (const impact of entry.impacts) drawImpact(ctx, impact, age, sx, sy, size);
      for (const particle of entry.sim.particles()) {
        if (isVisible(particle)) drawParticle(ctx, particle, sx, sy, size);
      }
      ctx.restore();
    }
  };

  return { drain, draw, liveCount: () => entries.length };
};
