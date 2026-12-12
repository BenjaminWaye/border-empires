import { describe, expect, it } from "vitest";
import { createFxParticleSim, type FxParticleSim } from "./fx-particle-sim.js";
import { fxDensityFor } from "./fx-script.js";
import {
  FX_MAX_LIVE_PARTICLES,
  FX_MAX_LIVE_PARTICLES_LOW_END,
  FX_QUALITY_LOW_END_START,
  FX_QUALITY_MAX,
  FX_QUALITY_MIN,
  createFxQualityGovernor,
  freshParticleCount,
  fxPacedGapMs,
  isLowEndFxDevice,
  type FxQualityGovernor
} from "./fx-quality.js";

/** Feeds frames `gapMs` apart for `durationMs`, starting after `fromMs`; returns the last timestamp. */
const run = (governor: FxQualityGovernor, fromMs: number, durationMs: number, gapMs: number, paceMs?: number): number => {
  let t = fromMs;
  for (; t < fromMs + durationMs; t += gapMs) governor.recordFrame(t, paceMs);
  return t;
};

const emitN = (sim: FxParticleSim, n: number): void => {
  for (let i = 0; i < n; i += 1) sim.emit({ kind: "spark", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 0.1, color: [1, 1, 1] });
};
/** A stand-in effect: `base` particles at scale 1, at least 3 (like fxCount floors per family). */
const effect = (sim: FxParticleSim, base: number) => (scale: number): string => {
  emitN(sim, Math.max(3, Math.round(base * scale)));
  return "marks";
};

describe("fx quality governor", () => {
  it("holds full quality while frames keep their pace", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    run(governor, 0, 10_000, 1000 / 60);
    expect(governor.quality()).toBe(FX_QUALITY_MAX);
    expect(governor.stats().frameLoad).toBeLessThan(1);
  });

  it("steps quality down under sustained slow frames, never below the floor", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    // 20fps against a 30fps pace: 1.5x late.
    run(governor, 0, 1500, 50);
    const partial = governor.quality();
    expect(partial).toBeLessThan(FX_QUALITY_MAX);
    expect(partial).toBeGreaterThan(FX_QUALITY_MIN);
    run(governor, 1500, 20_000, 50);
    expect(governor.quality()).toBe(FX_QUALITY_MIN);
  });

  it("smooths with an EMA: one long hitch does not drop quality", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    let t = run(governor, 0, 2000, 1000 / 60);
    t += 400; // a 400 ms stall (GC, a big rebuild)
    governor.recordFrame(t);
    run(governor, t + 1000 / 60, 300, 1000 / 60);
    expect(governor.quality()).toBe(FX_QUALITY_MAX);
  });

  it("ignores hidden-tab gaps and repeated timestamps", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    governor.recordFrame(0);
    governor.recordFrame(60_000);
    governor.recordFrame(60_000);
    governor.recordFrame(59_000);
    expect(governor.stats().frameLoad).toBe(1);
  });

  it("has hysteresis: a load between the thresholds never changes quality, and recovery is slower than the drop", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    let t = run(governor, 0, 3000, 60);
    const dropped = governor.quality();
    expect(dropped).toBe(FX_QUALITY_MIN);
    // ~1.2x the pace: inside the dead band, so quality holds wherever it is.
    t = run(governor, t, 10_000, 40);
    expect(governor.quality()).toBe(dropped);
    // Back on pace: it climbs, but needs far longer than the drop took.
    t = run(governor, t, 3000, 1000 / 60);
    expect(governor.quality()).toBeLessThan(0.5);
    run(governor, t, 60_000, 1000 / 60);
    expect(governor.quality()).toBe(FX_QUALITY_MAX);
  });

  it("measures lateness against the loop's own pace (a 2D phone loop drawing every 50 ms is on time)", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    run(governor, 0, 10_000, 50, fxPacedGapMs(40));
    expect(governor.quality()).toBe(FX_QUALITY_MAX);
    expect(fxPacedGapMs(40)).toBeCloseTo(50, 5);
    expect(fxPacedGapMs(24)).toBeCloseTo(100 / 3, 5);
    expect(fxPacedGapMs(1000 / 30)).toBeCloseTo(1000 / 30, 5);
  });

  it("starts weak devices lower with a smaller particle cap", () => {
    const weak = createFxQualityGovernor({ lowEndDevice: true });
    expect(weak.quality()).toBe(FX_QUALITY_LOW_END_START);
    expect(weak.particleCap()).toBe(FX_MAX_LIVE_PARTICLES_LOW_END);
    expect(createFxQualityGovernor({ lowEndDevice: false }).particleCap()).toBe(FX_MAX_LIVE_PARTICLES);
  });

  it("reads the device hint: few cores, little memory, coarse pointer or a mobile browser", () => {
    expect(isLowEndFxDevice({})).toBe(false);
    expect(isLowEndFxDevice({ hardwareConcurrency: 8, deviceMemory: 8, coarsePointer: false, mobileUserAgent: false })).toBe(false);
    expect(isLowEndFxDevice({ hardwareConcurrency: 4 })).toBe(true);
    expect(isLowEndFxDevice({ deviceMemory: 2 })).toBe(true);
    expect(isLowEndFxDevice({ coarsePointer: true })).toBe(true);
    expect(isLowEndFxDevice({ mobileUserAgent: true })).toBe(true);
    // Browsers that hide the value report 0 or nothing: not evidence of a weak device.
    expect(isLowEndFxDevice({ hardwareConcurrency: 0 })).toBe(false);
  });

  it("feeds fxDensityFor alongside reduced motion and the busy-effects cut", () => {
    expect(fxDensityFor(0, () => false, () => 1).scale).toBe(1);
    expect(fxDensityFor(0, () => false, () => 0.5).scale).toBe(0.5);
    expect(fxDensityFor(5, () => true, () => 0.5).scale).toBeCloseTo(0.35 * 0.55 * 0.5, 6);
  });
});

describe("fx particle budget", () => {
  it("admits an effect unchanged while the budget is mostly free", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    const sim = createFxParticleSim(5000);
    expect(governor.fitToBudget(sim, 0, 1, effect(sim, 300))).toBe("marks");
    expect(sim.count()).toBe(300);
    expect(governor.stats().thinnedEffects).toBe(0);
  });

  it("thins new effects as the budget fills, and never exceeds the cap", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    const cap = governor.particleCap();
    const live: FxParticleSim[] = [];
    governor.trackParticles(() => live.reduce((sum, sim) => sum + sim.count(), 0));
    const sizes: number[] = [];
    for (let i = 0; i < 40; i += 1) {
      const sim = createFxParticleSim(5000);
      governor.fitToBudget(sim, 0, 1, effect(sim, 400));
      sizes.push(sim.count());
      live.push(sim);
      expect(governor.liveParticles(0)).toBeLessThanOrEqual(cap);
    }
    expect(sizes[0]).toBe(400);
    // Later casts still get something, just less.
    expect(sizes[12]!).toBeGreaterThan(0);
    expect(sizes[12]!).toBeLessThan(400);
    // Existing effects were never touched.
    expect(live[0]!.count()).toBe(400);
  });

  it("rescales an effect that would overflow, and plays only its marks when nothing is left", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: true });
    let used = governor.particleCap() - 200;
    governor.trackParticles(() => used);
    const sim = createFxParticleSim(5000);
    expect(governor.fitToBudget(sim, 0, 1, effect(sim, 5000))).toBe("marks");
    expect(sim.count()).toBeGreaterThan(0);
    expect(sim.count()).toBeLessThanOrEqual(200);
    expect(governor.stats().thinnedEffects).toBe(1);

    used = governor.particleCap() - 2;
    const starved = createFxParticleSim(5000);
    expect(governor.fitToBudget(starved, 0, 1, effect(starved, 300))).toBe("marks");
    expect(starved.count()).toBe(0);
    expect(governor.stats().declinedEffects).toBe(1);
  });

  it("stops counting a source once unregistered, and only counts effects stepped recently", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    const sim = createFxParticleSim(100);
    emitN(sim, 10);
    const entries = [{ sim, lastStepAt: 1000 }];
    const untrack = governor.trackParticles((nowMs) => freshParticleCount(entries, nowMs));
    expect(governor.liveParticles(1500)).toBe(10);
    // The other renderer is showing: these effects are frozen, not live.
    expect(governor.liveParticles(5000)).toBe(0);
    untrack();
    expect(governor.liveParticles(1500)).toBe(0);
  });

  it("bounds its source list and counts evictions", () => {
    const governor = createFxQualityGovernor({ lowEndDevice: false });
    for (let i = 0; i < 40; i += 1) governor.trackParticles(() => 1);
    expect(governor.liveParticles(0)).toBe(32);
    expect(governor.stats().evictedSources).toBe(8);
  });
});
