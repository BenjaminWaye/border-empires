import { describe, expect, it } from "vitest";
import { fxMarkFrame, type FxGroundMark } from "./fx-script.js";

const ring = (extra: Partial<FxGroundMark> = {}): FxGroundMark => ({ kind: "ring", x: 0, z: 0, atSec: 1, durationSec: 2, radius: 30, color: [1, 1, 1], alpha: 1, ...extra });

describe("fxMarkFrame", () => {
  it("keeps the default ring: grows from 15% of its radius and fades from the start", () => {
    expect(fxMarkFrame(ring(), 0.5)).toBeUndefined();
    const start = fxMarkFrame(ring(), 1)!;
    expect(start.radius).toBeCloseTo(4.5);
    expect(fxMarkFrame(ring(), 2)!.opacity).toBeCloseTo(0.25);
    expect(fxMarkFrame(ring(), 3)).toBeUndefined();
  });

  it("grows a ring from fromRadius and holds peak opacity through sustain", () => {
    const mark = ring({ fromRadius: 1, sustain: 0.6 });
    expect(fxMarkFrame(mark, 1)!.radius).toBeCloseTo(1);
    const mid = fxMarkFrame(mark, 2)!;
    expect(mid.opacity).toBe(1);
    expect(mid.radius).toBeCloseTo(1 + 29 * 0.75);
    expect(fxMarkFrame(mark, 2.6)!.opacity).toBeCloseTo(0.25);
  });

  it("scales a flash's radius with its swell", () => {
    const flash: FxGroundMark = { ...ring(), kind: "flash", radius: 4 };
    expect(fxMarkFrame(flash, 1)!.radius).toBeCloseTo(2);
    expect(fxMarkFrame(flash, 3 - 1e-6)!.radius).toBeCloseTo(4);
  });
});
