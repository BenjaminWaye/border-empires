import { describe, expect, it, vi } from "vitest";
import { SCORCH_MARK_LIFETIME_MS, type ScorchMark } from "@border-empires/shared";
import { drawScorchMarks2D } from "./client-map-render-2d-scorch-marks.js";

const NOW = 5 * SCORCH_MARK_LIFETIME_MS;
const mark = (x: number, y: number, occurredAt = NOW - 1000): ScorchMark => ({ x, y, occurredAt, source: "bombard" });

const fakeCtx = () => {
  const gradient = { addColorStop: vi.fn() };
  return {
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(), arc: vi.fn(),
    createRadialGradient: vi.fn(() => gradient), globalAlpha: 1, globalCompositeOperation: "source-over", fillStyle: ""
  } as unknown as CanvasRenderingContext2D;
};

describe("2D scorch marks", () => {
  it("draws only live, explored, on-screen burns", () => {
    const ctx = fakeCtx();
    const drawn = drawScorchMarks2D([mark(1, 1), mark(2, 2), mark(50, 50), mark(3, 3, NOW - SCORCH_MARK_LIFETIME_MS - 1)], {
      ctx,
      tileCenter: (x, y) => ({ sx: x * 32, sy: y * 32 }),
      size: 32,
      viewWidth: 400,
      viewHeight: 400,
      nowMs: NOW,
      explored: (x) => x !== 2
    });
    expect(drawn).toBe(1);
    // A fresh burn still shows ember flecks.
    expect((ctx.arc as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBeGreaterThan(0);
  });
});
