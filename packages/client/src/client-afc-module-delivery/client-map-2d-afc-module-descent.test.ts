import { describe, expect, it, vi } from "vitest";
import { drawAfcModuleDescent2D } from "./client-map-2d-afc-module-descent.js";
import { AFC_MODULE_DESCENT_MS, AFC_MODULE_TOUCHDOWN_MS } from "./client-afc-module-landing-timeline.js";

const crateTop = (sinceTouchdownMs: number): number | undefined => {
  const fillRect = vi.fn();
  const noop = (): void => undefined;
  const ctx = { save: noop, restore: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, stroke: noop, fill: noop, strokeRect: noop, fillRect };
  drawAfcModuleDescent2D(ctx as unknown as CanvasRenderingContext2D, 100, 100, 50, sinceTouchdownMs);
  return fillRect.mock.calls[0]?.[1] as number | undefined;
};

describe("AFC module landing (2D)", () => {
  it("brings the crate down onto the AFC, and draws nothing before or after", () => {
    expect(crateTop(-AFC_MODULE_TOUCHDOWN_MS)).toBeUndefined(); // camera still moving
    const high = crateTop(-AFC_MODULE_DESCENT_MS)!;
    const low = crateTop(-1)!;
    expect(high).toBeLessThan(low);
    expect(low).toBeGreaterThan(85);
    expect(crateTop(0)).toBeUndefined();
  });
});
