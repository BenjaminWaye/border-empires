import { describe, expect, it, vi } from "vitest";
import type { ScorchMark } from "@border-empires/shared";
import { drawCrater2D } from "./crater-2d.js";

const RADIUS = 100;
const NOW = 10_000_000;

/** Length of every path the crater strokes (its glowing cracks). */
const strokeLengths = (ageMs: number): number[] => {
  const lengths: number[] = [];
  let length = 0;
  let last: [number, number] = [0, 0];
  const ctx = {
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    beginPath: () => { length = 0; },
    closePath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    moveTo: (x: number, y: number) => { last = [x, y]; },
    lineTo: (x: number, y: number) => { length += Math.hypot(x - last[0], y - last[1]); last = [x, y]; },
    stroke: () => { lengths.push(length); }
  } as unknown as CanvasRenderingContext2D;
  const mark: ScorchMark = { x: 5, y: 6, occurredAt: NOW - ageMs, source: "crater" };
  drawCrater2D(ctx, mark, 0, 0, RADIUS, NOW);
  return lengths;
};

describe("2D Worldbreaker crater", () => {
  // Owner, 2026-12-25: five long bold seams on the floor made the crater look like a symbol.
  it("glows in many short cracks while fresh, never a few long strokes", () => {
    const cracks = strokeLengths(0);
    expect(cracks.length).toBeGreaterThan(20);
    expect(Math.max(...cracks)).toBeLessThan(RADIUS * 0.25);
  });

  it("has gone dark after it cools", () => {
    expect(strokeLengths(60 * 60_000)).toEqual([]);
  });
});
