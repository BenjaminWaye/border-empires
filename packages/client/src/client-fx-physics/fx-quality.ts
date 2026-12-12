import type { FxParticleSim } from "./fx-particle-sim.js";

// Adaptive quality for the physics map effects, so a busy siege battle stays
// playable on a low-end phone.
//
// Two guards, shared by every fx player on both renderers (3D
// client-map-3d-fx-script-layer/ and client-map-3d-bombard-fx/, 2D
// client-map-render-2d-fx-scripts/ and client-map-render-2d-bombard-fx/):
//
// 1. Quality, 0.35..1. The render loops report each frame (3D:
//    client-map-3d-fx-cast-overlays.ts, 2D: client-runtime-loop-2d-fx-pass.ts).
//    An EMA of frame gap / the loop's own paced gap tracks how late frames run;
//    sustained lateness steps quality down quickly, sustained headroom steps it
//    back up slowly, and a dead band between keeps it from oscillating.
//    fxDensityFor() multiplies new effects' particle counts by it. Weak
//    devices (few cores, little memory, touch-first) start lower.
// 2. A hard cap on live particles across all players. Past half the budget,
//    new effects thin with what is left; one that would still exceed it is
//    rescaled to fit, or plays with ground marks only when almost nothing is
//    left. Effects already playing are never cut, so nothing pops.
//
// Quality only affects effects spawned after it changes.

export const FX_QUALITY_MIN = 0.35;
export const FX_QUALITY_MAX = 1;
/** Where a weak device starts; it climbs if frames keep up. */
export const FX_QUALITY_LOW_END_START = 0.6;
/** Live particles allowed across every fx player at once. */
export const FX_MAX_LIVE_PARTICLES = 4000;
export const FX_MAX_LIVE_PARTICLES_LOW_END = 2000;
/** Once this share of the budget is live, new effects thin in proportion to what is left, so late casts in a battle still show. */
export const FX_BUDGET_PRESSURE_SHARE = 0.5;
/** Below this much budget a new effect keeps its ground marks but emits no particles. */
export const FX_MIN_ADMIT_PARTICLES = 60;
/** Paced gap assumed when a loop does not say: the true-3D gate's 30fps still cadence. */
export const FX_DEFAULT_PACE_MS = 1000 / 30;

/** EMA weight of each new frame (about the last 12 frames dominate). */
const EMA_ALPHA = 0.08;
/** Frames running this many times their paced gap are late: quality steps down. */
const SLOW_LOAD = 1.35;
/** Below this, there is headroom: quality steps back up. Between the two it holds. */
const FAST_LOAD = 1.1;
const STEP_DOWN = 0.15;
const STEP_UP = 0.05;
const DOWN_COOLDOWN_MS = 500;
const UP_COOLDOWN_MS = 2500;
/** Longer gaps are a hidden tab or a one-off stall, not load: ignored. */
const MAX_COUNTED_GAP_MS = 500;
/** One very late frame counts as at most this load, so a single hitch cannot crash quality. */
const MAX_FRAME_LOAD = 3;
/** A source whose effects have not stepped for this long (its renderer is not running) is not counted. */
export const FX_STALE_SOURCE_MS = 1000;
/** At most this many particle sources are tracked; a layer created past it replaces the oldest. */
const MAX_SOURCES = 32;

export type FxDeviceHint = {
  readonly hardwareConcurrency?: number | undefined;
  readonly deviceMemory?: number | undefined;
  readonly coarsePointer?: boolean | undefined;
  readonly mobileUserAgent?: boolean | undefined;
};

/** Few cores, little memory, or a touch-first / mobile device. Unknown values count as capable. */
export const isLowEndFxDevice = (hint: FxDeviceHint): boolean =>
  (hint.hardwareConcurrency !== undefined && hint.hardwareConcurrency > 0 && hint.hardwareConcurrency <= 4) ||
  (hint.deviceMemory !== undefined && hint.deviceMemory > 0 && hint.deviceMemory <= 4) ||
  hint.coarsePointer === true ||
  hint.mobileUserAgent === true;

/** What the browser says about the device; nothing outside a browser (tests, tools). */
export const readFxDeviceHint = (): FxDeviceHint => {
  if (typeof window === "undefined") return {};
  try {
    const nav = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
    return {
      hardwareConcurrency: nav?.hardwareConcurrency,
      deviceMemory: nav?.deviceMemory,
      coarsePointer: globalThis.matchMedia?.("(pointer: coarse)").matches ?? false,
      mobileUserAgent: /Mobi|Android|iPhone|iPad/i.test(nav?.userAgent ?? "")
    };
  } catch {
    return {};
  }
};

/** Live particles of one fx player at `nowMs`, counting only effects stepped recently. */
export type FxParticleSource = (nowMs: number) => number;

export type FxQualityStats = {
  readonly quality: number;
  readonly frameLoad: number;
  readonly thinnedEffects: number;
  readonly declinedEffects: number;
  readonly evictedSources: number;
};

export type FxQualityGovernor = {
  /** Call once per drawn frame. `paceMs` is the gap the loop aims for at its slowest cadence. */
  readonly recordFrame: (nowMs: number, paceMs?: number) => void;
  /** Particle multiplier for new effects, FX_QUALITY_MIN..FX_QUALITY_MAX. */
  readonly quality: () => number;
  /** Registers an fx player's live particle count; returns the unregister call. */
  readonly trackParticles: (source: FxParticleSource) => () => void;
  readonly liveParticles: (nowMs: number) => number;
  readonly particleCap: () => number;
  /**
   * Runs `fill(scale)` (which emits into the empty `sim`) so the new effect fits
   * the particle budget: thinner as the budget fills, rescaled to fit when it
   * still would not, particles dropped (fill's result, e.g. ground marks,
   * kept) when the budget is nearly spent. Returns fill's last result.
   */
  readonly fitToBudget: <T>(sim: FxParticleSim, nowMs: number, scale: number, fill: (scale: number) => T) => T;
  readonly stats: () => FxQualityStats;
};

export type FxQualityOptions = {
  readonly lowEndDevice: boolean;
};

const clampQuality = (q: number): number => Math.max(FX_QUALITY_MIN, Math.min(FX_QUALITY_MAX, q));

export const createFxQualityGovernor = (options: FxQualityOptions): FxQualityGovernor => {
  let quality = options.lowEndDevice ? FX_QUALITY_LOW_END_START : FX_QUALITY_MAX;
  const cap = options.lowEndDevice ? FX_MAX_LIVE_PARTICLES_LOW_END : FX_MAX_LIVE_PARTICLES;
  let lastFrameAt: number | undefined;
  let load = 1;
  let lastChangeAt = -Infinity;
  let thinned = 0;
  let declined = 0;
  let evictedSources = 0;
  const sources: FxParticleSource[] = [];

  const recordFrame = (nowMs: number, paceMs: number = FX_DEFAULT_PACE_MS): void => {
    const previous = lastFrameAt;
    lastFrameAt = nowMs;
    if (previous === undefined) return;
    const gap = nowMs - previous;
    // Same frame reported twice, a clock reset, or a hidden tab.
    if (!(gap > 0) || gap > MAX_COUNTED_GAP_MS) return;
    load += EMA_ALPHA * (Math.min(MAX_FRAME_LOAD, gap / Math.max(1, paceMs)) - load);
    if (load > SLOW_LOAD && nowMs - lastChangeAt >= DOWN_COOLDOWN_MS && quality > FX_QUALITY_MIN) {
      quality = clampQuality(quality - STEP_DOWN);
      lastChangeAt = nowMs;
    } else if (load < FAST_LOAD && nowMs - lastChangeAt >= UP_COOLDOWN_MS && quality < FX_QUALITY_MAX) {
      quality = clampQuality(quality + STEP_UP);
      lastChangeAt = nowMs;
    }
  };

  const trackParticles = (source: FxParticleSource): (() => void) => {
    if (sources.length >= MAX_SOURCES) {
      sources.shift();
      evictedSources += 1;
    }
    sources.push(source);
    return () => {
      const index = sources.indexOf(source);
      if (index >= 0) sources.splice(index, 1);
    };
  };

  const liveParticles = (nowMs: number): number => {
    let total = 0;
    for (const source of sources) total += source(nowMs);
    return total;
  };

  const fitToBudget = <T>(sim: FxParticleSim, nowMs: number, scale: number, fill: (scale: number) => T): T => {
    const left = cap - liveParticles(nowMs);
    const pressure = Math.max(0, Math.min(1, left / (cap * FX_BUDGET_PRESSURE_SHARE)));
    let result = fill(scale * pressure);
    const wanted = sim.count();
    if (wanted <= left) return result;
    thinned += 1;
    if (left >= FX_MIN_ADMIT_PARTICLES) {
      sim.clear();
      result = fill(scale * pressure * (left / wanted) * 0.9);
      if (sim.count() <= left) return result;
    }
    sim.clear();
    declined += 1;
    return result;
  };

  return {
    recordFrame,
    quality: () => quality,
    trackParticles,
    liveParticles,
    particleCap: () => cap,
    fitToBudget,
    stats: () => ({ quality, frameLoad: load, thinnedEffects: thinned, declinedEffects: declined, evictedSources })
  };
};

/** Live particles of a player's effects that stepped within FX_STALE_SOURCE_MS of `nowMs` (either clock direction). */
export const freshParticleCount = (entries: readonly { readonly sim: FxParticleSim; readonly lastStepAt: number }[], nowMs: number): number => {
  let total = 0;
  for (const entry of entries) if (Math.abs(nowMs - entry.lastStepAt) <= FX_STALE_SOURCE_MS) total += entry.sim.count();
  return total;
};

/** The gap a loop throttled to at least `minGapMs` actually draws at: whole display refreshes (60Hz assumed). */
export const fxPacedGapMs = (minGapMs: number, refreshMs: number = 1000 / 60): number => Math.max(1, Math.ceil(minGapMs / refreshMs - 1e-6)) * refreshMs;

let shared: FxQualityGovernor | undefined;

/** The governor every fx player and render loop shares. */
export const fxQualityGovernor = (): FxQualityGovernor => {
  shared ??= createFxQualityGovernor({ lowEndDevice: isLowEndFxDevice(readFxDeviceHint()) });
  return shared;
};

/** Test hook: replace the shared governor. */
export const setFxQualityGovernor = (governor: FxQualityGovernor): void => {
  shared = governor;
};
