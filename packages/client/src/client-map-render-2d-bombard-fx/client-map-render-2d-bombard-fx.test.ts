import { describe, expect, it } from "vitest";
import { BOMBARD_FX_2D_DURATION_MS, createBombardFx2D, type BombardFxQueues2D } from "./client-map-render-2d-bombard-fx.js";

type Recorded = { calls: string[]; ctx: CanvasRenderingContext2D };

/** Records every method call on a fake 2D context; property writes are accepted silently. */
const recordingContext = (): Recorded => {
  const calls: string[] = [];
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get: (obj, key) => {
      if (typeof key !== "string") return undefined;
      if (key in obj) return obj[key];
      return (..._args: unknown[]) => {
        calls.push(key);
      };
    },
    set: (obj, key, value) => {
      obj[key as string] = value;
      return true;
    }
  }) as unknown as CanvasRenderingContext2D;
  return { calls, ctx };
};

const queues = (): BombardFxQueues2D => ({
  bombardFxQueue: [{ x: 5, y: 6, tiles: [{ dx: 0, dy: 0, outcome: "hit" }, { dx: 1, dy: 0, outcome: "miss" }] }],
  siegeBombardFxQueue: [{ x: 9, y: 9 }]
});

const frame = (ctx: CanvasRenderingContext2D, nowMs: number) => ({ ctx, tileCenter: (x: number, y: number) => ({ sx: x * 32, sy: y * 32 }), size: 32, nowMs });

describe("2D bombard FX", () => {
  it("drains both the bombard and siege bombardment queues", () => {
    // Regression: the 2D renderer never drained these queues, so 2D players saw
    // no bombard effect at all and the queues grew for the whole session.
    const fx = createBombardFx2D({ random: () => 0.5, reducedMotion: () => false });
    const q = queues();
    fx.drain(q, 0);
    expect(q.bombardFxQueue.length).toBe(0);
    expect(q.siegeBombardFxQueue.length).toBe(0);
    expect(fx.liveCount()).toBe(2);
  });

  it("draws flying debris, fire and smoke after the shell lands", () => {
    const fx = createBombardFx2D({ random: () => 0.5, reducedMotion: () => false });
    fx.drain(queues(), 0);
    const { calls, ctx } = recordingContext();
    for (let t = 0; t <= 800; t += 16) fx.draw(frame(ctx, t));
    expect(calls.filter((c) => c === "fillRect").length).toBeGreaterThan(20);
    expect(calls.filter((c) => c === "arc").length).toBeGreaterThan(20);
    expect(calls).toContain("rotate");
  });

  it("removes strikes once they have played out", () => {
    const fx = createBombardFx2D({ random: () => 0.5, reducedMotion: () => false });
    fx.drain(queues(), 0);
    const { ctx } = recordingContext();
    fx.draw(frame(ctx, BOMBARD_FX_2D_DURATION_MS + 1));
    expect(fx.liveCount()).toBe(0);
  });

  it("caps simultaneous strikes", () => {
    const fx = createBombardFx2D({ random: () => 0.5, reducedMotion: () => false });
    const q: BombardFxQueues2D = { bombardFxQueue: [], siegeBombardFxQueue: Array.from({ length: 40 }, (_, i) => ({ x: i, y: 0 })) };
    fx.drain(q, 0);
    expect(fx.liveCount()).toBeLessThanOrEqual(12);
  });
});
