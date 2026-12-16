import { describe, expect, it } from "vitest";

import { distanceInside, goldRamp, reliefStrip } from "./client-house-crest-relic-shade.js";

const SIZE = 64;
const disc = (cx: number, cy: number, r: number): Float32Array => {
  const mask = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) mask[y * SIZE + x] = Math.hypot(x - cx, y - cy) <= r ? 1 : 0;
  return mask;
};
const pixel = (strip: Uint8ClampedArray, frames: number, frame: number, x: number, y: number): number[] => {
  const p = (y * SIZE * frames + frame * SIZE + x) * 4;
  return [strip[p]!, strip[p + 1]!, strip[p + 2]!, strip[p + 3]!];
};

describe("gilded crest relief", () => {
  it("measures each pixel's distance to the edge of its shape", () => {
    const square = new Float32Array(SIZE * SIZE);
    for (let y = 16; y < 48; y++) for (let x = 16; x < 48; x++) square[y * SIZE + x] = 1;
    const d = distanceInside(square, SIZE);
    expect(d[0]).toBe(0);
    expect(d[16 * SIZE + 16]).toBe(1);
    expect(d[32 * SIZE + 32]).toBe(16);
  });

  it("brightens the gold steadily from bronze shadow to white-hot highlight", () => {
    const luma = (k: number): number => goldRamp(k).reduce((a, b) => a + b, 0);
    for (let k = 0; k < 1.4; k += 0.1) expect(luma(k + 0.1)).toBeGreaterThanOrEqual(luma(k));
    const [r, g, b] = goldRamp(0.5);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });

  it("casts the shape in opaque gold, edged in bronze, with nothing beyond", () => {
    const strip = reliefStrip({ size: SIZE, gold: disc(32, 32, 20) }, 2);
    const [r = 0, g = 0, b = 0, a] = pixel(strip, 2, 0, 32, 32);
    expect(a).toBe(255);
    expect(r).toBeGreaterThan(b);
    expect(g).toBeGreaterThan(b);
    const rim = pixel(strip, 2, 0, 32 + 21, 32);
    expect(rim[3]).toBeGreaterThan(0);
    expect(rim[0]).toBeLessThan(80);
    expect(pixel(strip, 2, 0, 2, 2)[3]).toBe(0);
  });

  it("sets a gem in its own colour, and moves the light between frames", () => {
    const strip = reliefStrip({ size: SIZE, gold: disc(32, 32, 20), gems: [{ mask: disc(32, 32, 7), color: [40, 90, 240] }] }, 2);
    const [r = 0, , b = 0] = pixel(strip, 2, 0, 34, 36);
    expect(b).toBeGreaterThan(r);
    let changed = 0;
    for (let x = 14; x < 50; x++) if (pixel(strip, 2, 0, x, 20).join() !== pixel(strip, 2, 1, x, 20).join()) changed++;
    expect(changed).toBeGreaterThan(10);
  });
});
