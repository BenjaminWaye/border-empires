import { describe, expect, it, vi } from "vitest";
import { SCORCH_MARK_LIFETIME_MS, type ScorchMark } from "@border-empires/shared";
import { drawScorchMarks2D } from "./client-map-render-2d-scorch-marks.js";

const NOW = 5 * SCORCH_MARK_LIFETIME_MS;
const mark = (x: number, y: number, occurredAt = NOW - 1000): ScorchMark => ({ x, y, occurredAt, source: "bombard" });

const fakeCtx = () => {
  const gradient = { addColorStop: vi.fn() };
  return {
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(), arc: vi.fn(), stroke: vi.fn(),
    createRadialGradient: vi.fn(() => gradient), createLinearGradient: vi.fn(() => gradient), globalAlpha: 1, globalCompositeOperation: "source-over", fillStyle: ""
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

  it("draws a Worldbreaker crater across its whole 3x3, last, so the burns round it never cover the pit", () => {
    const ctx = fakeCtx();
    const order: number[] = [];
    (ctx.arc as unknown as { mockImplementation: (fn: (...args: number[]) => void) => void }).mockImplementation((_x, _y, r) => order.push(r!));
    const drawn = drawScorchMarks2D([{ ...mark(5, 5), source: "crater" }, { ...mark(6, 5), source: "siege_engine" }], {
      ctx,
      tileCenter: (x, y) => ({ sx: x * 32, sy: y * 32 }),
      size: 32,
      viewWidth: 400,
      viewHeight: 400,
      nowMs: NOW,
      explored: () => true
    });
    expect(drawn).toBe(2);
    // The crater's rim reaches past the 3x3 (1.5 tiles from its centre).
    expect(Math.max(...order)).toBeGreaterThan(32 * 1.5);
    // ...and is drawn after the burn beside it.
    expect(order.lastIndexOf(Math.max(...order))).toBeGreaterThan(order.findIndex((r) => r < 32));
  });
});
