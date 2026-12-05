import { describe, expect, it } from "vitest";
import { STILL_AFTER_MS, createFrameGate, createMapActivityProbe } from "./client-map-3d-frame-gate.js";

// Drives a gate with display-refresh frame times and counts drawn frames.
const drawnPerSecond = (refreshHz: number, moving: (t: number) => boolean, startMs = 0): number => {
  let now = startMs;
  const gate = createFrameGate(() => now);
  gate.setActivityProbe(() => moving(now));
  let drawn = 0;
  const frameMs = 1000 / refreshHz;
  for (let i = 0; i < refreshHz * 3; i += 1) {
    now = startMs + i * frameMs;
    if (gate.due() && now >= startMs + 2000) drawn += 1; // count the last second only
  }
  return drawn;
};

describe("true-3D frame gate", () => {
  it("caps a moving view near 60fps on high-refresh displays instead of drawing every refresh", () => {
    // Regression: the 3D renderLoop drew on every rAF tick (144/240 a second).
    for (const hz of [120, 144, 165, 240]) {
      const fps = drawnPerSecond(hz, () => true);
      expect(fps, `${hz}Hz`).toBeGreaterThanOrEqual(55);
      expect(fps, `${hz}Hz`).toBeLessThanOrEqual(61);
    }
  });

  it("keeps every frame of a 60Hz display (no halving from vsync jitter)", () => {
    let now = 0;
    const gate = createFrameGate(() => now);
    let drawn = 0;
    for (let i = 0; i < 120; i += 1) {
      now = i * (1000 / 60) + (i % 2 === 0 ? 0.4 : -0.4);
      if (gate.due()) drawn += 1;
    }
    expect(drawn).toBe(120);
  });

  it("drops to about 30fps once the view has been still", () => {
    for (const hz of [60, 144]) {
      const fps = drawnPerSecond(hz, (t) => t < 100);
      expect(fps, `${hz}Hz`).toBeGreaterThanOrEqual(28);
      expect(fps, `${hz}Hz`).toBeLessThanOrEqual(31);
    }
  });

  it("answers the first movement after stillness at once, not after a 30fps wait", () => {
    let now = 0;
    let moving = false;
    const gate = createFrameGate(() => now);
    gate.setActivityProbe(() => moving);
    const frameMs = 1000 / 144;
    let lastDrawnAt = 0;
    for (let i = 0; now < STILL_AFTER_MS + 500; i += 1) {
      now = i * frameMs;
      if (gate.due()) lastDrawnAt = now;
    }
    moving = true;
    let firstMovingDraw = Number.NaN;
    for (let i = 1; Number.isNaN(firstMovingDraw); i += 1) {
      now += frameMs;
      if (gate.due()) firstMovingDraw = now;
    }
    expect(firstMovingDraw - lastDrawnAt).toBeLessThanOrEqual(1000 / 60 + frameMs);
  });

  it("gives both loops the same answer within one frame", () => {
    let now = 0;
    const gate = createFrameGate(() => now);
    for (let i = 0; i < 50; i += 1) {
      now = i * (1000 / 144);
      expect(gate.due()).toBe(gate.due());
    }
  });

  it("restarts the cadence after a long gap instead of drawing a catch-up burst", () => {
    let now = 0;
    const gate = createFrameGate(() => now);
    expect(gate.due()).toBe(true);
    now = 5000;
    expect(gate.due()).toBe(true);
    now = 5000 + 1000 / 144;
    expect(gate.due()).toBe(false);
  });

  it("releases only its own probe", () => {
    let now = 0;
    const gate = createFrameGate(() => now);
    const releaseOld = gate.setActivityProbe(() => false);
    gate.setActivityProbe(() => false); // a restarted renderer installs its own
    releaseOld();
    // Still under the new (still) probe: drops to 30fps, not the no-probe 60.
    let drawn = 0;
    for (let i = 0; i < 180; i += 1) {
      now = 2000 + i * (1000 / 60);
      if (gate.due()) drawn += 1;
    }
    expect(drawn).toBeLessThanOrEqual(95);
  });
});

describe("map activity probe", () => {
  it("is moving on camera, hover and selection changes and still otherwise", () => {
    const state = { zoom: 30, camX: 0, camY: 0, camSubX: 0, camSubY: 0, hover: undefined as { x: number; y: number } | undefined, selected: undefined as { x: number; y: number } | undefined };
    const canvas = { width: 800, height: 600 };
    const probe = createMapActivityProbe(state, canvas, { camX: 0, camY: 0 });
    expect(probe()).toBe(true);
    expect(probe()).toBe(false);
    state.hover = { x: 3, y: 4 };
    expect(probe()).toBe(true);
    state.hover = { x: 3, y: 4 }; // same tile, new object
    expect(probe()).toBe(false);
    state.selected = { x: 1, y: 1 };
    expect(probe()).toBe(true);
    state.camSubY = 0.5;
    expect(probe()).toBe(true);
    canvas.width = 1024;
    expect(probe()).toBe(true);
    expect(probe()).toBe(false);
  });
});
