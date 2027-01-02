import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { drawRegimentMapMarkers } from "./client-regiments-map-canvas.js";

// Records every canvas call by name; any method works.
const recordingCtx = (): { ctx: CanvasRenderingContext2D; calls: string[] } => {
  const calls: string[] = [];
  const ctx = new Proxy({}, {
    get: (_target, name: string) => (name === "measureText" ? () => ({ width: 40 }) : (...args: unknown[]) => calls.push(`${name}:${String(args[0])}`)),
    set: () => true
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
};

const worldToScreen = (x: number, y: number, size: number): { sx: number; sy: number } => ({ sx: x * size, sy: y * size });

afterEach(() => resetClientRegiments());

describe("drawRegimentMapMarkers", () => {
  it("draws nothing without a REGIMENTS push (feature off)", () => {
    const { ctx, calls } = recordingCtx();
    drawRegimentMapMarkers(ctx, worldToScreen, 32, 10, 10, { drawColumns: true, nowMs: 0 });
    expect(calls).toEqual([]);
  });

  it("labels a marching column and marks a fresh battle; the 3D pass leaves the road out", () => {
    applyRegimentsMessage({
      type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 5_000,
      regiments: [{ id: "a", homeX: 10, homeY: 10, size: 100, status: "MARCHING", targetX: 20, targetY: 10, departedAt: 0, arrivesAt: 10_000 }],
      battles: [{ id: "b", at: 4_000, x: 3, y: 3, side: "DEFENDER", won: false, rounds: 2, attackerStart: 100, attackerLoss: 10, defenderStart: 80, defenderLoss: 30, militia: 40, regiments: 1, regimentsLost: 0 }]
    }, 5_000);
    const flat = recordingCtx();
    drawRegimentMapMarkers(flat.ctx, worldToScreen, 32, 10, 10, { drawColumns: false, nowMs: 5_000 });
    expect(flat.calls.filter((c) => c.startsWith("fillText"))).toEqual(["fillText:100 · 5s"]);
    expect(flat.calls.some((c) => c.startsWith("setLineDash"))).toBe(false);
    const full = recordingCtx();
    drawRegimentMapMarkers(full.ctx, worldToScreen, 32, 10, 10, { drawColumns: true, color: "#fff", nowMs: 5_000 });
    expect(full.calls.some((c) => c.startsWith("setLineDash"))).toBe(true);
    expect(full.calls.filter((c) => c.startsWith("arc")).length).toBeGreaterThanOrEqual(1);
  });
});
