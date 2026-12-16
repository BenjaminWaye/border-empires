import { describe, expect, it, vi } from "vitest";
import { SCORCH_MARK_LIFETIME_MS, type ScorchMark } from "@border-empires/shared";
import { drawScorchMarks2D } from "./client-map-render-2d-scorch-marks.js";
import { MAX_SPRITE_RADIUS_PX, createScorchSpriteCache, scorchSpriteBucketRadius, type ScorchSpriteSurfaceFactory } from "./scorch-blotch-sprites.js";

const fakeCtx = () =>
  ({
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(), arc: vi.fn(), drawImage: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })), globalAlpha: 1, globalCompositeOperation: "source-over", fillStyle: ""
  }) as unknown as CanvasRenderingContext2D & { drawImage: ReturnType<typeof vi.fn>; createRadialGradient: ReturnType<typeof vi.fn> };

const surfaces = (): { make: ScorchSpriteSurfaceFactory; made: Array<{ width: number; height: number }> } => {
  const made: Array<{ width: number; height: number }> = [];
  return {
    made,
    make: (width, height) => {
      made.push({ width, height });
      return { image: { width, height } as unknown as CanvasImageSource, ctx: fakeCtx() };
    }
  };
};

describe("2D scorch blotch sprites", () => {
  it("renders each tile's blotch once and reuses it, scaled to the exact radius", () => {
    const { make, made } = surfaces();
    const cache = createScorchSpriteCache(make);
    const ctx = fakeCtx();
    expect(cache.draw(ctx, { x: 3, y: 4 }, 100, 100, 15)).toBe(true);
    expect(cache.draw(ctx, { x: 3, y: 4 }, 120, 80, 15)).toBe(true);
    // Zooming a little stays inside the same radius bucket.
    expect(cache.draw(ctx, { x: 3, y: 4 }, 120, 80, 14.2)).toBe(true);
    expect(made.length).toBe(1);
    expect(cache.stats()).toMatchObject({ entries: 1, hits: 2, misses: 1, evictions: 0 });
    const bucket = scorchSpriteBucketRadius(15);
    expect(bucket).toBeGreaterThanOrEqual(15);
    expect(bucket).toBeLessThan(15 * 1.2);
    const half = (made[0]!.width / 2) * (14.2 / bucket);
    const last = ctx.drawImage.mock.calls.at(-1)!;
    expect(last[1]).toBeCloseTo(120 - half, 6);
    expect(last[2]).toBeCloseTo(80 - half, 6);
    expect(last[3]).toBeCloseTo(half * 2, 6);
  });

  it("is a bounded LRU: the least recently drawn sprite is evicted, and evictions are counted", () => {
    const cache = createScorchSpriteCache(surfaces().make, { maxEntries: 3 });
    const ctx = fakeCtx();
    for (const x of [1, 2, 3]) cache.draw(ctx, { x, y: 0 }, 0, 0, 10);
    cache.draw(ctx, { x: 1, y: 0 }, 0, 0, 10); // 1 is now the most recent
    cache.draw(ctx, { x: 4, y: 0 }, 0, 0, 10); // evicts 2
    expect(cache.stats()).toMatchObject({ entries: 3, evictions: 1 });
    const misses = cache.stats().misses;
    cache.draw(ctx, { x: 1, y: 0 }, 0, 0, 10);
    expect(cache.stats().misses).toBe(misses);
    cache.draw(ctx, { x: 2, y: 0 }, 0, 0, 10);
    expect(cache.stats().misses).toBe(misses + 1);
    expect(cache.stats().entries).toBe(3);
  });

  it("does not thrash when more burns are on screen than it holds: the overflow is drawn directly", () => {
    const cache = createScorchSpriteCache(surfaces().make, { maxEntries: 3 });
    const ctx = fakeCtx();
    const frameOf = (): boolean[] => {
      cache.beginFrame();
      return [1, 2, 3, 4, 5].map((x) => cache.draw(ctx, { x, y: 0 }, 0, 0, 10));
    };
    expect(frameOf()).toEqual([true, true, true, false, false]);
    const before = cache.stats();
    expect(frameOf()).toEqual([true, true, true, false, false]);
    expect(cache.stats().hits - before.hits).toBe(3);
    expect(cache.stats().misses).toBe(before.misses);
    expect(cache.stats()).toMatchObject({ evictions: 0, bypasses: 4 });
  });

  it("also bounds total sprite pixels", () => {
    const cache = createScorchSpriteCache(surfaces().make, { maxPixels: 3 * 60 * 60 });
    const ctx = fakeCtx();
    for (let x = 0; x < 10; x += 1) cache.draw(ctx, { x, y: 0 }, 0, 0, 24);
    expect(cache.stats().pixels).toBeLessThanOrEqual(3 * 60 * 60);
    expect(cache.stats().evictions).toBeGreaterThan(0);
  });

  it("declines huge burns and works without offscreen canvases, so the caller draws directly", () => {
    const ctx = fakeCtx();
    expect(createScorchSpriteCache(surfaces().make).draw(ctx, { x: 1, y: 1 }, 0, 0, MAX_SPRITE_RADIUS_PX + 1)).toBe(false);
    expect(createScorchSpriteCache(() => undefined).draw(ctx, { x: 1, y: 1 }, 0, 0, 10)).toBe(false);
  });

  it("draws burns from sprites instead of building a gradient per burn per frame; embers stay live", () => {
    const NOW = 5 * SCORCH_MARK_LIFETIME_MS;
    const marks: ScorchMark[] = [1, 2, 3].map((x) => ({ x, y: 1, occurredAt: NOW - 1000, source: "bombard" }));
    const cache = createScorchSpriteCache(surfaces().make);
    const frame = { tileCenter: (x: number, y: number) => ({ sx: x * 32, sy: y * 32 }), size: 32, viewWidth: 400, viewHeight: 400, explored: () => true, sprites: cache };
    drawScorchMarks2D(marks, { ...frame, ctx: fakeCtx(), nowMs: NOW });
    const ctx = fakeCtx();
    expect(drawScorchMarks2D(marks, { ...frame, ctx, nowMs: NOW + 16 })).toBe(3);
    expect(ctx.drawImage).toHaveBeenCalledTimes(3);
    expect(ctx.createRadialGradient).not.toHaveBeenCalled();
    expect((ctx.arc as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(15);
  });
});
