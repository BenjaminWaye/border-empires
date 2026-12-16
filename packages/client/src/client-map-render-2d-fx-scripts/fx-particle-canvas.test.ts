import { describe, expect, it } from "vitest";
import { drawFxGlowDisc2D, drawFxGlowRing2D, drawFxGroundMark2D } from "./fx-particle-canvas.js";

type Op = { readonly call: string; readonly composite: string; readonly style: string };

const recordingContext = (): { ops: Op[]; ctx: CanvasRenderingContext2D } => {
  const ops: Op[] = [];
  const state: Record<string, unknown> = { globalCompositeOperation: "source-over", fillStyle: "", strokeStyle: "" };
  const ctx = new Proxy(state, {
    get: (obj, key) => {
      if (typeof key !== "string") return undefined;
      if (key in obj) return obj[key];
      return () => {
        if (key === "fill" || key === "stroke") ops.push({ call: key, composite: String(obj.globalCompositeOperation), style: String(key === "fill" ? obj.fillStyle : obj.strokeStyle) });
      };
    },
    set: (obj, key, value) => {
      obj[key as string] = value;
      return true;
    }
  }) as unknown as CanvasRenderingContext2D;
  return { ops, ctx };
};

const alphaOf = (style: string): number => Number(style.match(/,\s*([\d.]+)\)$/)?.[1] ?? Number.NaN);

describe("2D fx glow drawing", () => {
  it("draws a coloured flash as a source-over underlay, then the additive glow (regression: violet flashes washed to white on grass)", () => {
    const { ops, ctx } = recordingContext();
    drawFxGlowDisc2D(ctx, 10, 10, 8, [0.48, 0.23, 1], 0.9);
    expect(ops.map((op) => `${op.call}:${op.composite}`)).toEqual(["fill:source-over", "fill:lighter"]);
    expect(alphaOf(ops[0]!.style)).toBeGreaterThan(0);
    expect(ctx.globalCompositeOperation).toBe("source-over");
  });

  it("skips the underlay for white glows and for spark-sized ones", () => {
    const white = recordingContext();
    drawFxGlowDisc2D(white.ctx, 0, 0, 4, [1, 1, 1], 1);
    expect(white.ops.map((op) => op.composite)).toEqual(["lighter"]);
    const spark = recordingContext();
    drawFxGlowDisc2D(spark.ctx, 0, 0, 2, [0.48, 0.23, 1], 1, 0);
    expect(spark.ops.map((op) => op.composite)).toEqual(["lighter"]);
  });

  it("draws rings over a wider darker band", () => {
    const { ops, ctx } = recordingContext();
    drawFxGlowRing2D(ctx, 0, 0, 20, 3, [0.48, 0.23, 1], 0.8);
    expect(ops.map((op) => op.call)).toEqual(["stroke", "stroke"]);
    expect(ctx.lineWidth).toBe(3);
  });

  it("routes ground marks through the glow helpers", () => {
    const { ops, ctx } = recordingContext();
    drawFxGroundMark2D(ctx, { kind: "flash", x: 0, z: 0, atSec: 0, durationSec: 1, radius: 0.5, color: [0.48, 0.23, 1] }, 0.1, 0, 0, 48);
    expect(ops.map((op) => op.composite)).toEqual(["source-over", "lighter"]);
  });
});
