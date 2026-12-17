import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { drawSiphonOverlay2D } from "./client-siphon-overlay-2d.js";

// Minimal CanvasRenderingContext2D recorder: counts the strokes each call makes.
const recorder = () => {
  const calls: string[] = [];
  const ctx: Record<string, unknown> = {
    lineWidth: 1,
    strokeStyle: "",
    beginPath: () => calls.push("beginPath"),
    moveTo: (x: number, y: number) => calls.push(`moveTo ${x},${y}`),
    lineTo: () => undefined,
    arc: () => calls.push("arc"),
    stroke: () => calls.push("stroke")
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
};

describe("2D Siphon overlay", () => {
  // Player report 2026-12-14: the drained tile's red X read as "broken" and
  // showed through the 3D view. A Siphon redirects output, so it crackles with electricity now.
  it("draws a drained tile as electricity, not an X, only while the sabotage is live", () => {
    const live = recorder();
    drawSiphonOverlay2D(live.ctx, { x: 0, y: 0, sabotage: { ownerId: "p1", endsAt: 2_000, outputMultiplier: 0 } }, 0, 0, 20, 1_000);
    const sparkStrokes = live.calls.filter((call) => call === "stroke").length;
    expect(live.calls).not.toContain("moveTo 3,3"); // the old X's first diagonal
    expect(live.ctx.lineWidth).toBe(1);
    const tethered = recorder();
    drawSiphonOverlay2D(tethered.ctx, { x: 0, y: 0, sabotage: { ownerId: "p1", endsAt: 2_000, outputMultiplier: 0, observatoryTileKey: "4,0" } }, 0, 0, 20, 1_000);
    // The current to the tower at (4,0) adds strokes beyond the tile's own sparks.
    expect(tethered.calls.filter((call) => call === "stroke").length).toBeGreaterThan(sparkStrokes);
    // PR #3335 review: every segment used to be its own stroke (~350 per long
    // current per frame). Brightness is bucketed now, so a 30-tile current costs
    // at most 2 layers x 4 levels of strokes.
    const far = recorder();
    drawSiphonOverlay2D(far.ctx, { x: 0, y: 0, sabotage: { ownerId: "p1", endsAt: 2_000, outputMultiplier: 0, observatoryTileKey: "30,0" } }, 0, 0, 20, 1_000);
    expect(far.calls.filter((call) => call === "stroke").length - sparkStrokes).toBeLessThanOrEqual(8);
    const expired = recorder();
    drawSiphonOverlay2D(expired.ctx, { x: 0, y: 0, sabotage: { ownerId: "p1", endsAt: 500, outputMultiplier: 0 } }, 0, 0, 20, 1_000);
    expect(expired.calls).toEqual([]);
  });

  it("marks a tower in siphon mode with a ring and spiral, and restores lineWidth", () => {
    const { ctx, calls } = recorder();
    drawSiphonOverlay2D(ctx, { x: 5, y: 5, observatory: { ownerId: "p1", status: "active", siphon: { targetX: 1, targetY: 1, tileKeys: ["1,1"], startedAt: 0 } } }, 0, 0, 20, 1_000);
    expect(calls).toContain("arc");
    expect(calls.filter((call) => call === "stroke")).toHaveLength(2);
    expect(ctx.lineWidth).toBe(1);
    const idle = recorder();
    drawSiphonOverlay2D(idle.ctx, { x: 0, y: 0, observatory: { ownerId: "p1", status: "active" } }, 0, 0, 20, 1_000);
    expect(idle.calls).toEqual([]);
  });

  it("is wired into both 2D tile passes of the runtime loop, and never draws over the 3D view", () => {
    const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../client-runtime-loop.ts"), "utf8");
    expect(source.match(/drawSiphonOverlay2D\(deps\.ctx, t, px, py, size, Date\.now\(\)\)/g)).toHaveLength(2);
    expect(source.match(/!isTrue3DRendererActive\(\) && t && vis === "visible"\) drawSiphonOverlay2D/g)).toHaveLength(2);
  });
});
