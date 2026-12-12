import { describe, expect, it } from "vitest";
import { createFxScripts2D } from "./client-map-render-2d-fx-scripts.js";
import { drainAbilityFxQueues2D, FX_QUEUES_2D, type FxQueueState2D } from "./fx-2d-queue-drains.js";
import { fxArcaneBurst } from "../client-fx-physics/ability-recipes/fx-arcane-burst.js";

const recordingContext = (): { calls: string[]; ctx: CanvasRenderingContext2D } => {
  const calls: string[] = [];
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get: (obj, key) => (typeof key !== "string" ? undefined : key in obj ? obj[key] : (..._args: unknown[]) => void calls.push(key)),
    set: (obj, key, value) => {
      obj[key as string] = value;
      return true;
    }
  }) as unknown as CanvasRenderingContext2D;
  return { calls, ctx };
};

const emptyQueues = (): FxQueueState2D => {
  const queues = {} as Record<string, Array<{ x: number; y: number }>>;
  for (const key of Object.keys(FX_QUEUES_2D)) queues[key] = [];
  return queues as FxQueueState2D;
};

describe("2D fx scripts", () => {
  it("drains every ability fx queue (regression: the 2D map never drained them, so they grew all session)", () => {
    const queues = emptyQueues();
    for (const key of Object.keys(FX_QUEUES_2D) as Array<keyof FxQueueState2D>) queues[key].push({ x: 1, y: 2 });
    const spawned: string[] = [];
    drainAbilityFxQueues2D(queues, (wx, wy) => spawned.push(`${wx},${wy}`));
    expect(spawned.length).toBe(Object.keys(FX_QUEUES_2D).length);
    for (const key of Object.keys(FX_QUEUES_2D) as Array<keyof FxQueueState2D>) expect(queues[key].length).toBe(0);
  });

  it("draws particles and ground marks, then expires", () => {
    const fx = createFxScripts2D({ random: () => 0.5, reducedMotion: () => false });
    fx.play(4, 4, fxArcaneBurst([1, 0.8, 0.3]), 0);
    const { calls, ctx } = recordingContext();
    for (let t = 0; t <= 400; t += 16) fx.draw({ ctx, tileCenter: (x, y) => ({ sx: x * 32, sy: y * 32 }), size: 32, nowMs: t });
    expect(calls.filter((c) => c === "arc").length).toBeGreaterThan(20);
    expect(calls).toContain("stroke");
    fx.draw({ ctx, tileCenter: () => ({ sx: 0, sy: 0 }), size: 32, nowMs: 30_000 });
    expect(fx.liveCount()).toBe(0);
  });
});
