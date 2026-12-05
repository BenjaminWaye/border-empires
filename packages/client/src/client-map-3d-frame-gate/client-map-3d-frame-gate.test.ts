import { describe, expect, it } from "vitest";
import { STILL_AFTER_MS, createFrameGate, createMapActivityProbe, refreshesPerDraw } from "./client-map-3d-frame-gate.js";

type Run = { drawTimes: number[]; gate: ReturnType<typeof createFrameGate> };

// Drives a gate with display-refresh frame times; returns when it drew.
const run = (refreshHz: number, seconds: number, moving: (t: number) => boolean, jitterMs = 0): Run => {
  let now = 0;
  const gate = createFrameGate(() => now);
  gate.setActivityProbe(() => moving(now));
  const drawTimes: number[] = [];
  const frameMs = 1000 / refreshHz;
  for (let i = 0; i < refreshHz * seconds; i += 1) {
    now = i * frameMs + (i % 2 === 0 ? jitterMs : -jitterMs);
    if (gate.due()) drawTimes.push(now);
  }
  return { drawTimes, gate };
};

const lastSecondGaps = (drawTimes: number[], endMs: number): number[] => {
  const recent = drawTimes.filter((t) => t >= endMs - 1000);
  return recent.slice(1).map((t, i) => t - recent[i]!);
};

describe("true-3D frame gate", () => {
  it("draws every Nth refresh: at least the target rate, never above twice it", () => {
    expect(refreshesPerDraw(1000 / 60, 60)).toBe(1);
    expect(refreshesPerDraw(1000 / 90, 60)).toBe(1);
    expect(refreshesPerDraw(1000 / 118, 60)).toBe(2); // a 120Hz display measured slightly slow
    expect(refreshesPerDraw(1000 / 144, 60)).toBe(2);
    expect(refreshesPerDraw(1000 / 240, 60)).toBe(4);
    expect(refreshesPerDraw(1000 / 144, 30)).toBe(4);
    expect(refreshesPerDraw(1000 / 60, 30)).toBe(2);
    expect(refreshesPerDraw(1000 / 30, 60)).toBe(1); // a slow device never waits longer
  });

  it("caps a moving view on high-refresh displays with evenly spaced frames", () => {
    // Regression: the 3D renderLoop drew on every rAF tick (144/240 a second);
    // a fixed ms schedule instead would alternate gaps and judder a pan.
    for (const [hz, fps] of [[120, 60], [144, 72], [165, 82.5], [240, 60], [90, 90], [75, 75]] as const) {
      const { drawTimes } = run(hz, 3, () => true);
      const gaps = lastSecondGaps(drawTimes, 3000);
      const expectedGap = 1000 / fps;
      for (const gap of gaps) expect(gap, `${hz}Hz`).toBeCloseTo(expectedGap, 1);
    }
  });

  it("keeps every frame of a 60Hz display despite frame time jitter", () => {
    const { drawTimes } = run(60, 2, () => true, 0.4);
    expect(drawTimes.length).toBe(120);
  });

  it("drops to about 30fps, evenly, once the view has been still", () => {
    for (const hz of [60, 144, 240]) {
      const { drawTimes } = run(hz, 3, (t) => t < 100);
      const gaps = lastSecondGaps(drawTimes, 3000);
      expect(gaps.length + 1, `${hz}Hz`).toBeGreaterThanOrEqual(30);
      expect(gaps.length + 1, `${hz}Hz`).toBeLessThanOrEqual(37);
      expect(Math.max(...gaps) - Math.min(...gaps), `${hz}Hz`).toBeLessThan(1);
    }
  });

  it("answers the first movement after stillness within one moving frame", () => {
    let now = 0;
    let moving = false;
    const gate = createFrameGate(() => now);
    gate.setActivityProbe(() => moving);
    const frameMs = 1000 / 144;
    let i = 0;
    for (; now < STILL_AFTER_MS + 500; i += 1) {
      now = i * frameMs;
      gate.due();
    }
    moving = true;
    let waited = 0;
    for (; ; i += 1) {
      now = i * frameMs;
      waited += 1;
      if (gate.due()) break;
    }
    expect(waited).toBeLessThanOrEqual(2); // 144Hz moving = every 2nd refresh
  });

  it("gives both loops the same answer within one frame", () => {
    let now = 0;
    const gate = createFrameGate(() => now);
    for (let i = 0; i < 50; i += 1) {
      now = i * (1000 / 144);
      expect(gate.due()).toBe(gate.due());
    }
  });

  it("does not burst after a long gap (hidden tab), and the gap does not skew the refresh rate", () => {
    let now = 0;
    const gate = createFrameGate(() => now);
    const frameMs = 1000 / 144;
    for (let i = 0; i < 100; i += 1) { now = i * frameMs; gate.due(); }
    now += 5000;
    expect(gate.due()).toBe(true);
    now += frameMs;
    expect(gate.due()).toBe(false);
    now += frameMs;
    expect(gate.due()).toBe(true);
  });

  it("draws every frame where the browser has no shared frame clock", () => {
    // Otherwise the HUD and terrain loops would each see a different time and
    // whichever asked first would take every draw.
    const gate = createFrameGate(() => undefined);
    for (let i = 0; i < 10; i += 1) expect(gate.due()).toBe(true);
  });

  it("releases only its own probe", () => {
    let now = 0;
    const gate = createFrameGate(() => now);
    const releaseOld = gate.setActivityProbe(() => false);
    gate.setActivityProbe(() => false); // a restarted renderer installs its own
    releaseOld();
    // Still under the new (still) probe: about 30fps on 60Hz, not every frame.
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
