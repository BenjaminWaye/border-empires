import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FRONTIER_HATCH } from "../client-map-3d-settled-edge-glow/client-map-3d-frontier-hatch.js";
import { frontierHatchDashAt, frontierHatchMeanOpacity, frontierHatchRepeatTiles } from "../client-frontier-hatch-pattern/client-frontier-hatch-pattern.js";
import { createFrontierHatch2D, frontierHatchTexelCoverage, frontierHatchTexelsPerTile } from "./client-map-render-frontier-hatch-2d.js";
import { drawLiveOwnershipTint2D } from "./client-map-render-live-ownership-tint.js";

type Call = { op: string; alpha: number };
const recordingCtx = (): { ctx: CanvasRenderingContext2D; calls: Call[] } => {
  const calls: Call[] = [];
  const ctx = {
    fillStyle: "",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    fillRect(): void { calls.push({ op: "fillRect", alpha: this.globalAlpha }); },
    drawImage(): void { calls.push({ op: "drawImage", alpha: this.globalAlpha }); },
    fill(): void {},
    save(): void {},
    restore(): void {},
    beginPath(): void {},
    rect(): void {},
    clip(): void {},
    arc(): void {},
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(): void {}
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
};

class FakeOffscreenCanvas {
  private readonly ctx = recordingCtx().ctx;
  constructor(readonly width: number, readonly height: number) {}
  getContext(): CanvasRenderingContext2D { return this.ctx; }
}

afterEach(() => vi.unstubAllGlobals());

describe("frontier hatch 2D (owner 2026-11-27: frontier blends into the ground; 2026-12-14: zoom-aware dashes)", () => {
  it("bakes the same dashes as the shared pattern, cell by cell across the repeat", () => {
    let partial = 0;
    let checked = 0;
    for (const pairs of [4, 1, 0.25]) {
      const texels = frontierHatchTexelsPerTile(pairs);
      const edge = frontierHatchRepeatTiles(pairs) * texels;
      for (let i = 0; i < 200; i += 1) {
        const tx = (i * 37) % edge;
        const ty = (i * 53) % edge;
        const coverage = frontierHatchTexelCoverage(DEFAULT_FRONTIER_HATCH, pairs, tx, ty);
        const centre = frontierHatchDashAt(DEFAULT_FRONTIER_HATCH, (tx + 0.5) / texels, (ty + 0.5) / texels, pairs);
        // A texel fully on or off a dash matches the pattern at its centre.
        if (coverage === 0 || coverage === 1) expect(coverage).toBe(centre);
        else partial += 1;
        checked += 1;
      }
    }
    // Most texels are wholly on or off a dash, so the check above is not vacuous.
    expect(partial / checked).toBeLessThan(0.25);
  });

  it("draws a 2D frontier tile as the wash plus its baked dash cell, not a flat wash", () => {
    // Regression: drawLiveOwnershipTint2D once filled frontier with one flat 0.2 rect.
    vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
    const { ctx, calls } = recordingCtx();
    drawLiveOwnershipTint2D(ctx, { ownershipState: "FRONTIER" }, "#39ff14", 3, 5, 0, 0, 40, 0);
    expect(calls[0]).toEqual({ op: "fillRect", alpha: DEFAULT_FRONTIER_HATCH.gapOpacity });
    const dashOverWash = (DEFAULT_FRONTIER_HATCH.stripeOpacity - DEFAULT_FRONTIER_HATCH.gapOpacity) / (1 - DEFAULT_FRONTIER_HATCH.gapOpacity);
    expect(calls[1]?.op).toBe("drawImage");
    expect(calls[1]?.alpha).toBeCloseTo(dashOverWash, 9);
    expect(calls.some((call) => call.op === "fillRect" && call.alpha === 0.2)).toBe(false);
  });

  it("scales a dimmed tile's dashes evenly, like 3D", () => {
    // Regression (PR #3318 review): dashes drew at a fixed over-wash alpha times the scale,
    // which composites off stripeOpacity * scale once the wash is dimmed too.
    vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
    const { ctx, calls } = recordingCtx();
    createFrontierHatch2D(DEFAULT_FRONTIER_HATCH).draw(ctx, "#39ff14", 0, 0, 0, 0, 40, 0.5);
    const wash = calls[0]!.alpha;
    const dash = calls[1]!.alpha;
    expect(wash).toBeCloseTo(DEFAULT_FRONTIER_HATCH.gapOpacity * 0.5, 9);
    expect(wash + dash * (1 - wash)).toBeCloseTo(DEFAULT_FRONTIER_HATCH.stripeOpacity * 0.5, 9);
  });

  it("tops a too-fine tile up to the hatch's mean opacity", () => {
    vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
    const { ctx, calls } = recordingCtx();
    createFrontierHatch2D(DEFAULT_FRONTIER_HATCH).draw(ctx, "#39ff14", 0, 0, 0, 0, 1, 1);
    expect(calls.map((call) => call.op)).toEqual(["fillRect", "fillRect"]);
    const [wash, top] = [calls[0]!.alpha, calls[1]!.alpha];
    expect(wash + top * (1 - wash)).toBeCloseTo(frontierHatchMeanOpacity(DEFAULT_FRONTIER_HATCH), 9);
  });

  it("keeps drawing dashes on tiles far too small for 4 pairs per tile", () => {
    // Regression: below 2px a stripe the old hatch gave up and drew the flat average.
    vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
    const { ctx, calls } = recordingCtx();
    createFrontierHatch2D(DEFAULT_FRONTIER_HATCH).draw(ctx, "#39ff14", 0, 0, 0, 0, 8, 0.5);
    expect(calls.map((call) => call.op)).toEqual(["fillRect", "drawImage"]);
  });
});
