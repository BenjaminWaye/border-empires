import { describe, expect, it, vi } from "vitest";
import { drawSurveySweepPings2D, SURVEY_SWEEP_PING_MS, surveySweepLabel, surveySweepPingStrength } from "./client-survey-sweep-pings.js";

describe("Survey Sweep findings on the map", () => {
  it("says what was found, or that there was nothing", () => {
    expect(surveySweepLabel([{ kind: "town" }, { kind: "resource" }, { kind: "resource" }])).toBe("1 town · 2 resources");
    expect(surveySweepLabel([{ kind: "town" }, { kind: "town" }])).toBe("2 towns");
    expect(surveySweepLabel([])).toBe("Nothing new found");
    expect(surveySweepLabel([{ kind: "resource" }, { kind: "resource", unidentified: true }])).toBe("2 resources · 1 unidentified");
  });

  it("stays at full strength until the last seconds", () => {
    expect(surveySweepPingStrength(1_000, 0, SURVEY_SWEEP_PING_MS)).toBe(1);
    expect(surveySweepPingStrength(50_000, 0, SURVEY_SWEEP_PING_MS)).toBe(1);
    expect(surveySweepPingStrength(58_000, 0, SURVEY_SWEEP_PING_MS)).toBe(0.5);
    expect(surveySweepPingStrength(SURVEY_SWEEP_PING_MS, 0, SURVEY_SWEEP_PING_MS)).toBe(0);
  });

  it("draws live findings on the 2D map and skips expired ones", () => {
    const ctx = { save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), closePath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), rect: vi.fn(), arc: vi.fn(), fill: vi.fn(), stroke: vi.fn() };
    const at = (x: number, y: number) => ({ sx: x * 10, sy: y * 10 });
    drawSurveySweepPings2D(ctx as unknown as CanvasRenderingContext2D, [
      { x: 1, y: 2, kind: "town", createdAt: 0, expiresAt: 60_000 },
      { x: 3, y: 4, kind: "resource", createdAt: 0, expiresAt: 900 }
    ], at, 20, 1_000);
    expect(ctx.arc).toHaveBeenCalledTimes(1);
    expect(ctx.arc.mock.calls[0]!.slice(0, 2)).toEqual([10, 20]);
  });
});
