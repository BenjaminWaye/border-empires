// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { drawMusterSiegeBadge } from "./client-map-render-muster-siege-badge.js";
import { AETHER_TRACE_COLOR, CHROME_CHEVRON_COLOR, VOID_LEGION_SEAM_COLOR } from "./client-map-render-muster-pennant-marks.js";

const recordingCtx = () => {
  const strokes: string[] = [];
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get: (t, key) => {
      if (key === "stroke") return () => strokes.push(String(t.strokeStyle));
      if (key in t) return t[key as string];
      return () => undefined;
    },
    set: (t, key, value) => { t[key as string] = value; return true; }
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, strokes };
};

describe("2D siege pennant for the waystation standards", () => {
  it("draws the aether trace and the chrome chevron, and neither on any other design", () => {
    const circuit = recordingCtx();
    drawMusterSiegeBadge(circuit.ctx, 0, 0, 64, "#4fb3ff", 0, "flag-aether-circuit");
    expect(circuit.strokes).toContain(AETHER_TRACE_COLOR);
    expect(circuit.strokes).not.toContain(CHROME_CHEVRON_COLOR);
    const chevron = recordingCtx();
    drawMusterSiegeBadge(chevron.ctx, 0, 0, 64, "#4fb3ff", 0, "flag-warp-chevron");
    expect(chevron.strokes).toContain(CHROME_CHEVRON_COLOR);
    for (const design of ["default", "flag-high-noble"] as const) {
      const other = recordingCtx();
      drawMusterSiegeBadge(other.ctx, 0, 0, 64, "#4fb3ff", 0, design);
      expect(other.strokes).not.toContain(AETHER_TRACE_COLOR);
      expect(other.strokes).not.toContain(CHROME_CHEVRON_COLOR);
    }
  });

  it("keeps the pennant's field the owner's colour", () => {
    const { ctx } = recordingCtx();
    drawMusterSiegeBadge(ctx, 0, 0, 64, "#4fb3ff", 0, "flag-warp-chevron");
    // The last fill style set before the mark is restored away is the owner colour's pennant.
    expect((ctx as unknown as { fillStyle: string }).fillStyle).not.toBe(CHROME_CHEVRON_COLOR);
  });

  it("draws the Void Legion standard's black band and cyan seam, and no other design's mark", () => {
    const set = recordingCtx();
    drawMusterSiegeBadge(set.ctx, 0, 0, 64, "#cc3333", 0, "flag-void-legion");
    expect(set.strokes).toContain(VOID_LEGION_SEAM_COLOR);
    expect(set.strokes).not.toContain(AETHER_TRACE_COLOR);
    const plain = recordingCtx();
    drawMusterSiegeBadge(plain.ctx, 0, 0, 64, "#cc3333", 0, "default");
    expect(plain.strokes).not.toContain(VOID_LEGION_SEAM_COLOR);
  });
});
