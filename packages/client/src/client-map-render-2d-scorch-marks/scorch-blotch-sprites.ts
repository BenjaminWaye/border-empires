import type { ScorchMark } from "@border-empires/shared";
import { scorchMarkHash } from "../client-scorch-marks/client-scorch-marks.js";

// The charcoal blotch of a 2D scorch mark, pre-rendered once per tile and size
// into a small offscreen canvas, so a field of burns costs one drawImage each
// per frame instead of a radial gradient and a 15-point path. Only the ember
// flecks of fresh burns are drawn live (client-map-render-2d-scorch-marks.ts).
//
// Sprites are keyed by tile (the blotch's shape and turn come from a hash of
// it) and a radius bucket: radii round up to the next quarter-octave and the
// sprite is drawn scaled down to the exact radius, so zooming reuses sprites
// instead of rendering one per frame. The cache is an LRU bounded by count and
// by total pixels; evictions are counted (docs/agents/state-and-persistence-discipline.md).

const OUTLINE_POINTS = 14;
/** Radius buckets per doubling: a sprite is at most ~19% larger than it is drawn. */
const BUCKETS_PER_OCTAVE = 4;
/** Sprites kept at once. */
export const SCORCH_SPRITE_CACHE_MAX = 512;
/** Total sprite pixels kept at once (~8 MB of RGBA): at close zoom fewer, larger sprites fit. */
export const SCORCH_SPRITE_CACHE_MAX_PIXELS = 2_000_000;
/** Burns drawn larger than this (extreme zoom) skip the cache and draw directly. */
export const MAX_SPRITE_RADIUS_PX = 72;
/** The gradient reaches this far past the blotch radius. */
const GRADIENT_REACH = 1.15;

/** Traces a burn's ragged outline as the current path, centred on (sx, sy). */
export const traceScorchBlotch = (ctx: CanvasRenderingContext2D, mark: Pick<ScorchMark, "x" | "y">, sx: number, sy: number, radius: number): void => {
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

/** Fills a burn's charcoal blotch (radial gradient inside its ragged outline) at the current globalAlpha. */
export const fillScorchBlotch = (ctx: CanvasRenderingContext2D, mark: Pick<ScorchMark, "x" | "y">, sx: number, sy: number, radius: number): void => {
  const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius * GRADIENT_REACH);
  gradient.addColorStop(0, "rgba(14, 11, 9, 1)");
  gradient.addColorStop(0.55, "rgba(30, 22, 16, 0.92)");
  gradient.addColorStop(1, "rgba(70, 46, 28, 0)");
  ctx.fillStyle = gradient;
  traceScorchBlotch(ctx, mark, sx, sy, radius);
  ctx.fill();
};

export type ScorchSpriteSurface = { readonly image: CanvasImageSource; readonly ctx: CanvasRenderingContext2D };
/** Makes an offscreen canvas of the given pixel size, or undefined where there is none. */
export type ScorchSpriteSurfaceFactory = (width: number, height: number) => ScorchSpriteSurface | undefined;

export type ScorchSpriteCacheStats = {
  readonly entries: number;
  readonly pixels: number;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  /** Misses drawn directly because caching them would evict a sprite already drawn this frame. */
  readonly bypasses: number;
};

export type ScorchSpriteCacheLimits = { readonly maxEntries?: number; readonly maxPixels?: number };

export type ScorchSpriteCache = {
  /**
   * Draws a burn's blotch centred on (sx, sy) at `radius` px with the
   * context's current globalAlpha. Returns false when it could not (no
   * offscreen canvas, or too large to cache): the caller draws it directly.
   */
  readonly draw: (ctx: CanvasRenderingContext2D, mark: Pick<ScorchMark, "x" | "y">, sx: number, sy: number, radius: number) => boolean;
  readonly stats: () => ScorchSpriteCacheStats;
  /**
   * Starts a frame. Within a frame a miss never evicts a sprite drawn earlier
   * in the same frame: with more burns on screen than the cache holds, LRU
   * eviction in a fixed draw order would miss every time, so the overflow is
   * drawn directly instead and the cached ones stay hits.
   */
  readonly beginFrame: () => void;
};

export const defaultScorchSpriteSurface: ScorchSpriteSurfaceFactory = (width, height) => {
  try {
    if (typeof OffscreenCanvas !== "undefined") {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D | null;
      return ctx ? { image: canvas, ctx } : undefined;
    }
    if (typeof document === "undefined") return undefined;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    return ctx ? { image: canvas, ctx } : undefined;
  } catch {
    return undefined;
  }
};

/** The cached radius a burn of `radius` px draws from. */
export const scorchSpriteBucketRadius = (radius: number): number => 2 ** (Math.ceil(Math.log2(Math.max(1, radius)) * BUCKETS_PER_OCTAVE - 1e-9) / BUCKETS_PER_OCTAVE);

type Sprite = { readonly image: CanvasImageSource; readonly half: number; readonly radius: number; frame: number };

export const createScorchSpriteCache = (
  makeSurface: ScorchSpriteSurfaceFactory = defaultScorchSpriteSurface,
  limits: ScorchSpriteCacheLimits = {}
): ScorchSpriteCache => {
  const maxEntries = limits.maxEntries ?? SCORCH_SPRITE_CACHE_MAX;
  const maxPixels = limits.maxPixels ?? SCORCH_SPRITE_CACHE_MAX_PIXELS;
  // Map insertion order is the LRU order: a hit is moved to the end.
  const sprites = new Map<string, Sprite>();
  let pixels = 0;
  let hits = 0;
  let misses = 0;
  let evictions = 0;
  let bypasses = 0;
  let unavailable = false;
  let frame = 0; // 0: no frame begun, plain LRU

  const wouldEvictThisFrame = (area: number): boolean => {
    if (frame === 0 || sprites.size === 0 || (sprites.size < maxEntries && pixels + area <= maxPixels)) return false;
    return sprites.get(sprites.keys().next().value as string)!.frame === frame;
  };

  const build = (mark: Pick<ScorchMark, "x" | "y">, radius: number): Sprite | undefined => {
    const half = Math.ceil(radius * GRADIENT_REACH) + 1;
    const surface = makeSurface(half * 2, half * 2);
    if (!surface) return undefined;
    fillScorchBlotch(surface.ctx, mark, half, half, radius);
    return { image: surface.image, half, radius, frame };
  };

  const draw = (ctx: CanvasRenderingContext2D, mark: Pick<ScorchMark, "x" | "y">, sx: number, sy: number, radius: number): boolean => {
    if (unavailable || radius > MAX_SPRITE_RADIUS_PX) return false;
    const bucket = scorchSpriteBucketRadius(radius);
    const key = `${mark.x},${mark.y},${bucket}`;
    let sprite = sprites.get(key);
    if (sprite) {
      hits += 1;
      sprites.delete(key);
    } else {
      if (wouldEvictThisFrame((Math.ceil(bucket * GRADIENT_REACH) + 1) ** 2 * 4)) {
        bypasses += 1;
        return false;
      }
      misses += 1;
      sprite = build(mark, bucket);
      if (!sprite) {
        unavailable = true;
        return false;
      }
      const area = (sprite.half * 2) ** 2;
      while (sprites.size > 0 && (sprites.size >= maxEntries || pixels + area > maxPixels)) {
        const oldest = sprites.keys().next().value as string;
        const evicted = sprites.get(oldest)!;
        pixels -= (evicted.half * 2) ** 2;
        sprites.delete(oldest);
        evictions += 1;
      }
      pixels += area;
    }
    sprite.frame = frame;
    sprites.set(key, sprite);
    const scale = radius / sprite.radius;
    const half = sprite.half * scale;
    ctx.drawImage(sprite.image, sx - half, sy - half, half * 2, half * 2);
    return true;
  };

  return {
    draw,
    stats: () => ({ entries: sprites.size, pixels, hits, misses, evictions, bypasses }),
    beginFrame: () => {
      frame += 1;
    }
  };
};
