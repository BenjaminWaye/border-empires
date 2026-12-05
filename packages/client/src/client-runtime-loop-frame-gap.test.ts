import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawLoopFrameDue, drawLoopMinFrameGapMs } from "./client-runtime-loop-frame-gap.js";

describe("draw loop frame pacing", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the full 2D-canvas renderer's own throttle (desktop 24ms, mobile 40ms)", () => {
    expect(drawLoopMinFrameGapMs(false)).toBe(24);
    expect(drawLoopMinFrameGapMs(true)).toBe(40);
    expect(drawLoopFrameDue(23, false, false)).toBe(false);
    expect(drawLoopFrameDue(24, false, false)).toBe(true);
    expect(drawLoopFrameDue(39, false, true)).toBe(false);
  });

  it("in 3D ignores its own gap and follows the shared true-3D frame gate", () => {
    // Regression: the HUD used to run its own 8ms (~120fps) throttle over an
    // uncapped WebGL loop. Asked twice in one frame, the gate answers the same,
    // so the HUD draws on exactly the frames the terrain draws. Browsers give
    // every rAF callback of a frame the same document.timeline time.
    vi.stubGlobal("document", { timeline: { currentTime: 123_456 } });
    const first = drawLoopFrameDue(0, true, false);
    expect(drawLoopFrameDue(0, true, false)).toBe(first);
  });

  it("measures the slow-3D FPS prompt on display frames, before the gate skips any", () => {
    // The 30fps still-view cap must not read as a slow device: the FPS monitor
    // behind "3D is running slow" has to count every animation frame.
    const loop = readFileSync(new URL("./client-runtime-loop.ts", import.meta.url), "utf8");
    const recordAt = loop.indexOf("recordFpsFrame(nowMs);");
    const gateAt = loop.indexOf("drawLoopFrameDue(");
    expect(recordAt).toBeGreaterThan(-1);
    expect(gateAt).toBeGreaterThan(recordAt);
  });
});
