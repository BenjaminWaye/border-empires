import { describe, expect, it } from "vitest";
import { drawPlanetaryDefenseCamp2D } from "./client-map-render-planetary-defense-camp.js";

type Rect = { x: number; y: number; w: number; h: number; fill: string };

// Records filled rects and every path point, with the fill in force.
const recordingCtx = () => {
  const rects: Rect[] = [];
  const points: Array<{ x: number; y: number }> = [];
  let fill = "";
  const noop = (): void => {};
  const ctx = {
    save: noop, restore: noop, beginPath: noop, closePath: noop, fill: noop, stroke: noop,
    moveTo: (x: number, y: number) => { points.push({ x, y }); },
    lineTo: (x: number, y: number) => { points.push({ x, y }); },
    fillRect: (x: number, y: number, w: number, h: number) => { rects.push({ x, y, w, h, fill }); },
    set fillStyle(value: string) { fill = value; },
    get fillStyle() { return fill; },
    strokeStyle: "", lineWidth: 1, lineJoin: "miter"
  } as unknown as CanvasRenderingContext2D;
  return { ctx, rects, points };
};

const inside = (p: { x: number; y: number }, px: number, py: number, size: number): boolean =>
  p.x >= px && p.x <= px + size && p.y >= py && p.y <= py + size;

describe("drawPlanetaryDefenseCamp2D", () => {
  it("draws the outpost inside its tile: a pillbox with a firing slit and a row of sandbags", () => {
    const { ctx, rects, points } = recordingCtx();
    drawPlanetaryDefenseCamp2D(ctx, "outpost", 100, 200, 64);
    expect(points.length).toBeGreaterThan(0);
    for (const p of points) expect(inside(p, 100, 200, 64)).toBe(true);
    for (const r of rects) {
      expect(inside({ x: r.x, y: r.y }, 100, 200, 64)).toBe(true);
      expect(inside({ x: r.x + r.w, y: r.y + r.h }, 100, 200, 64)).toBe(true);
    }
    expect(rects.filter((r) => r.fill === "#7f7a6c")).toHaveLength(4);
  });

  it("plants the banner in the bottom-right corner (the 3D banner's corner), clear of the town icon in the middle", () => {
    const { ctx, points } = recordingCtx();
    drawPlanetaryDefenseCamp2D(ctx, "banner", 0, 0, 64);
    expect(points.length).toBeGreaterThan(0);
    for (const p of points) {
      expect(p.x).toBeGreaterThan(64 * 0.5);
      expect(p.y).toBeGreaterThanOrEqual(64 * 0.5);
      expect(p.y).toBeLessThanOrEqual(64);
    }
  });
});
