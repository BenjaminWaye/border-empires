import { describe, expect, it } from "vitest";
import { FIST_CUTS_PATH, FIST_SILHOUETTE_PATH, INSURGENT_MARK_COLOR, paintInsurgentMark, traceFistCuts, traceFistSilhouette } from "./client-insurgent-insignia.js";

// Records the compositing steps and the single colour the mark is tinted to.
const recordingCtx = () => {
  const steps: string[] = [];
  const noop = (): void => {};
  let op = "source-over";
  let fillStyle = "";
  const ctx = {
    save: noop, restore: noop, translate: noop, scale: noop, beginPath: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop, closePath: noop,
    lineCap: "butt", lineWidth: 1,
    set globalCompositeOperation(value: string) { op = value; },
    get globalCompositeOperation() { return op; },
    set fillStyle(value: string) { fillStyle = value; },
    fill: () => { steps.push(`fill:${op}`); },
    stroke: () => { steps.push(`stroke:${op}`); },
    fillRect: () => { steps.push(`fillRect:${op}:${fillStyle}`); }
  } as unknown as CanvasRenderingContext2D;
  return { ctx, steps };
};

describe("paintInsurgentMark", () => {
  it("fills the fist, cuts its lines out, then tints it to one faint colour", () => {
    const { ctx, steps } = recordingCtx();
    paintInsurgentMark(ctx, 128);
    expect(steps).toEqual(["fill:source-over", "stroke:destination-out", `fillRect:source-in:${INSURGENT_MARK_COLOR}`]);
  });

  it("is faint: the mark's colour is well below full opacity", () => {
    const alpha = Number(/rgba\([^)]*,\s*([\d.]+)\)/.exec(INSURGENT_MARK_COLOR)?.[1]);
    expect(alpha).toBeGreaterThan(0.2);
    expect(alpha).toBeLessThan(0.6);
  });
});

// The scout report's HUD icon draws the SVG copy of the fist; it must stay the map's exact mark (PR #3136 review).
const tracedPath = (trace: (ctx: CanvasRenderingContext2D) => void): string => {
  let d = "";
  const ctx = {
    beginPath: (): void => {},
    moveTo: (x: number, y: number): void => { d += `M${x} ${y}`; },
    lineTo: (x: number, y: number): void => { d += `L${x} ${y}`; },
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number): void => { d += `Q${cx} ${cy} ${x} ${y}`; },
    closePath: (): void => { d += "Z"; }
  };
  trace(ctx as unknown as CanvasRenderingContext2D);
  return d;
};

describe("insurgent mark SVG paths", () => {
  it("match the canvas tracers point for point", () => {
    expect(FIST_SILHOUETTE_PATH).toBe(tracedPath(traceFistSilhouette));
    expect(FIST_CUTS_PATH).toBe(tracedPath(traceFistCuts));
  });
});
