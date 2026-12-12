import { afterEach, describe, expect, it, vi } from "vitest";
import { InstancedMesh, Scene, type Object3D } from "three";
import type { ScorchMark } from "@border-empires/shared";
import { abilityFxScript, type AbilityFxId } from "./ability-recipes/ability-fx-scripts.js";
import { siegeFireFxScript, type SiegeFireTier } from "./siege-fire-recipes/fx-siege-fire.js";
import { createFxScriptLayer } from "../client-map-3d-fx-script-layer/client-map-3d-fx-script-layer.js";
import { createBombardFxLayer } from "../client-map-3d-bombard-fx/client-map-3d-bombard-fx.js";
import { createFxScripts2D } from "../client-map-render-2d-fx-scripts/client-map-render-2d-fx-scripts.js";
import { createBombardFx2D, type BombardTileOutcome2D } from "../client-map-render-2d-bombard-fx/client-map-render-2d-bombard-fx.js";
import { drawScorchMarks2D } from "../client-map-render-2d-scorch-marks/client-map-render-2d-scorch-marks.js";
import { createScorchSpriteCache, type ScorchSpriteCache } from "../client-map-render-2d-scorch-marks/scorch-blotch-sprites.js";
import { createFxQualityGovernor, setFxQualityGovernor, type FxQualityGovernor } from "./fx-quality.js";

// Worst-case fx cost report: a busy siege battle with every fx player full at
// once. Prints live particles, CPU ms per frame and 2D draw calls. Timing
// varies by machine, so nothing here asserts on milliseconds and the suite is
// skipped unless FX_BENCH=1:
//   FX_BENCH=1 pnpm --filter @border-empires/client exec vitest run src/client-fx-physics/fx-perf-bench.test.ts

const ABILITIES: readonly AbilityFxId[] = [
  "aetherLance", "surveySweep", "siphon", "retortRecast", "revealEmpire", "revealEmpireStats",
  "sovereignSiegeEngineStrike", "imperialExchangeLevy", "aegisLock", "astralDockLaunch", "unsettle"
];
const TIERS: readonly SiegeFireTier[] = ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"];
const BOMBARD_TILES: BombardTileOutcome2D[] = [];
for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) BOMBARD_TILES.push({ dx, dy, outcome: (dx + dy) % 2 === 0 ? "hit" : "miss" });

const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

type CountingCtx = { ctx: CanvasRenderingContext2D; calls: () => number; reset: () => void };
/** A canvas stand-in that only counts draw calls (fill, stroke, fillRect, drawImage, gradient builds). */
const countingCtx = (): CountingCtx => {
  let calls = 0;
  const draw = (): void => {
    calls += 1;
  };
  const noop = (): void => undefined;
  const ctx = {
    save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, setTransform: noop, beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop, arc: noop,
    fill: draw, stroke: draw, fillRect: draw, drawImage: draw,
    createRadialGradient: () => {
      calls += 1;
      return { addColorStop: noop };
    },
    globalAlpha: 1, globalCompositeOperation: "source-over", fillStyle: "", strokeStyle: "", lineWidth: 1
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls: () => calls, reset: () => void (calls = 0) };
};

const liveInstances = (root: Object3D): number => {
  let sum = 0;
  root.traverse((child) => {
    if (child instanceof InstancedMesh) sum += child.count;
  });
  return sum;
};

type Stats = { mean: number; p95: number; max: number };
const stats = (samples: number[]): Stats => {
  const sorted = [...samples].sort((a, b) => a - b);
  const mean = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
  return { mean: +mean.toFixed(3), p95: +(sorted[Math.floor(sorted.length * 0.95)] ?? 0).toFixed(3), max: +(sorted[sorted.length - 1] ?? 0).toFixed(3) };
};

const FRAME_MS = 1000 / 60;
/** Real elapsed time; performance.now() is stubbed to the simulated clock so every layer ages on it. */
const realMs = (): number => Number(process.hrtime.bigint()) / 1e6;
let clock = 1000;
const FRAMES = 300;
/** Casts land over the first half second of the battle. */
const castFrame = (i: number, n: number): number => Math.floor((i / n) * 30);

const bench3D = (label: string, governor: FxQualityGovernor): void => {
  setFxQualityGovernor(governor);
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  const scene = new Scene();
  const ability = createFxScriptLayer(scene, "ability", { random: seeded(1), reducedMotion: () => false, now: () => clock });
  const siege = createFxScriptLayer(scene, "siege", { random: seeded(2), reducedMotion: () => false, now: () => clock });
  const bombard = createBombardFxLayer(scene, undefined, { random: seeded(3), reducedMotion: () => false });
  const ms: number[] = [];
  let peak = 0;
  for (let f = 0; f < FRAMES; f += 1) {
    clock += FRAME_MS;
    const t0 = realMs();
    for (let i = 0; i < 16; i += 1) if (castFrame(i, 16) === f) ability.spawn(i, 0, 0, abilityFxScript(ABILITIES[i % ABILITIES.length]!));
    for (let i = 0; i < 16; i += 1) if (castFrame(i, 16) === f) siege.spawn(i, 4, 0, siegeFireFxScript(TIERS[i % 3]!, { source: { dx: -6, dy: 2 }, view: "3d" }));
    for (let i = 0; i < 12; i += 1) if (castFrame(i, 12) === f) bombard.spawn(i, 8, 0, BOMBARD_TILES);
    ability.update(clock);
    siege.update(clock);
    bombard.update(clock);
    ms.push(realMs() - t0);
    peak = Math.max(peak, liveInstances(scene));
  }
  console.log(`[fx-bench] 3D ${label}: peak live particles ${peak}; update ms/frame ${JSON.stringify(stats(ms))}; quality ${governor.quality().toFixed(2)}; ${JSON.stringify(governor.stats())}`);
  ability.dispose();
  siege.dispose();
  bombard.dispose();
};

const bench2D = (label: string, governor: FxQualityGovernor): void => {
  setFxQualityGovernor(governor);
  const fx = createFxScripts2D({ random: seeded(4), reducedMotion: () => false });
  const bombard = createBombardFx2D({ random: seeded(5), reducedMotion: () => false });
  const { ctx, calls, reset } = countingCtx();
  const tileCenter = (x: number, y: number): { sx: number; sy: number } => ({ sx: 200 + x * 32, sy: 200 + y * 32 });
  const ms: number[] = [];
  const drawCalls: number[] = [];
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  for (let f = 0; f < FRAMES; f += 1) {
    clock += FRAME_MS;
    const now = clock;
    reset();
    const t0 = realMs();
    // The 2D map shares one player between abilities and siege fire: 8 + 8 fill its 16 entries.
    for (let i = 0; i < 8; i += 1) if (castFrame(i, 8) === f) fx.play(i, 0, abilityFxScript(ABILITIES[i % ABILITIES.length]!), now);
    for (let i = 0; i < 8; i += 1) if (castFrame(i, 8) === f) fx.play(i, 4, siegeFireFxScript(TIERS[i % 3]!, { source: { dx: -6, dy: 2 }, view: "2d" }), now);
    const queue = { bombardFxQueue: [] as Array<{ x: number; y: number; tiles: BombardTileOutcome2D[] }> };
    for (let i = 0; i < 12; i += 1) if (castFrame(i, 12) === f) queue.bombardFxQueue.push({ x: i, y: 8, tiles: BOMBARD_TILES });
    bombard.drain(queue, now);
    bombard.draw({ ctx, tileCenter, size: 32, nowMs: now });
    fx.draw({ ctx, tileCenter, size: 32, nowMs: now });
    ms.push(realMs() - t0);
    drawCalls.push(calls());
  }
  console.log(`[fx-bench] 2D ${label}: draw calls/frame ${JSON.stringify(stats(drawCalls))}; sim+draw ms/frame ${JSON.stringify(stats(ms))}; quality ${governor.quality().toFixed(2)}`);
};

const benchScorch = (label: string, sprites: ScorchSpriteCache | undefined): void => {
  const nowMs = Date.UTC(2026, 0, 1);
  const marks: ScorchMark[] = [];
  for (let i = 0; i < 200; i += 1) marks.push({ x: i % 20, y: Math.floor(i / 20), occurredAt: nowMs - (i % 2 === 0 ? 60_000 : 3_600_000), source: i % 7 === 0 ? "siege_engine" : "bombard" });
  const { ctx, calls, reset } = countingCtx();
  const ms: number[] = [];
  let perFrame = 0;
  for (let f = 0; f < 120; f += 1) {
    reset();
    const t0 = realMs();
    drawScorchMarks2D(marks, { ctx, tileCenter: (x, y) => ({ sx: x * 32, sy: y * 32 }), size: 32, viewWidth: 800, viewHeight: 600, nowMs: nowMs + f * FRAME_MS, explored: () => true, ...(sprites ? { sprites } : {}) });
    ms.push(realMs() - t0);
    perFrame = calls();
  }
  console.log(`[fx-bench] 2D scorch ${label}, 200 on-screen burns (100 with embers): draw calls/frame ${perFrame}; ms/frame ${JSON.stringify(stats(ms.slice(10)))}${sprites ? `; cache ${JSON.stringify(sprites.stats())}` : ""}`);
};

describe.skipIf(!process.env.FX_BENCH)("fx worst-case benchmark (FX_BENCH=1)", () => {
  afterEach(() => vi.restoreAllMocks());
  it("reports particle counts, CPU ms and draw calls", () => {
    // Fast machine: every frame on time, so quality stays at the top.
    bench3D("desktop (quality 1)", createFxQualityGovernor({ lowEndDevice: false }));
    bench2D("desktop (quality 1)", createFxQualityGovernor({ lowEndDevice: false }));
    // Low-end phone: starts low, then a few seconds of ~16fps frames push quality to its floor.
    const phone = createFxQualityGovernor({ lowEndDevice: true });
    for (let t = 0; t < 4000; t += 60) phone.recordFrame(t);
    bench3D("low-end phone (struggling)", phone);
    bench2D("low-end phone (struggling)", phone);
    benchScorch("direct", undefined);
    // Sprite surfaces are counting contexts too: their one-off gradient builds land in the first frame only.
    benchScorch("sprite cache", createScorchSpriteCache((w, h) => ({ image: { width: w, height: h } as unknown as CanvasImageSource, ctx: countingCtx().ctx })));
    setFxQualityGovernor(createFxQualityGovernor({ lowEndDevice: false }));
    expect(true).toBe(true);
  });
});
