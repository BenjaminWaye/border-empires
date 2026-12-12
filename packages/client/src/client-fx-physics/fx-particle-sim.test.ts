import { describe, expect, it } from "vitest";
import { createFxParticleSim, isVisible, particleVisual, type FxParticleSpawn } from "./fx-particle-sim.js";

const base: FxParticleSpawn = { kind: "debris", x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, life: 10, size: 0.05, color: [1, 1, 1] };

const run = (sim: ReturnType<typeof createFxParticleSim>, seconds: number): void => {
  for (let t = 0; t < seconds; t += 1 / 60) sim.step(1 / 60);
};

describe("fx particle sim", () => {
  it("accelerates particles downward under gravity", () => {
    const sim = createFxParticleSim(8);
    sim.emit({ ...base, y: 5, gravity: 10, collides: false });
    run(sim, 0.5);
    const p = sim.particles()[0]!;
    expect(p.vy).toBeCloseTo(-5, 0);
    expect(p.y).toBeLessThan(5 - 1);
  });

  it("bounces debris off the ground, losing height each bounce, then comes to rest on it", () => {
    const sim = createFxParticleSim(8);
    sim.emit({ ...base, y: 1, gravity: 9, restitution: 0.5, friction: 0.2, vx: 1 });
    let lowest = Infinity;
    let peakAfterFirstBounce = -Infinity;
    let bounced = false;
    for (let i = 0; i < 240; i += 1) {
      sim.step(1 / 60);
      const p = sim.particles()[0]!;
      lowest = Math.min(lowest, p.y);
      if (p.vy > 0) bounced = true;
      if (bounced) peakAfterFirstBounce = Math.max(peakAfterFirstBounce, p.y);
    }
    const p = sim.particles()[0]!;
    expect(bounced).toBe(true);
    expect(lowest).toBeGreaterThanOrEqual(base.size - 1e-9);
    expect(peakAfterFirstBounce).toBeLessThan(0.5);
    expect(p.resting).toBe(true);
    expect(p.y).toBeCloseTo(base.size, 6);
    expect(Math.abs(p.vx)).toBeLessThan(0.01);
  });

  it("lets non-colliding particles fall through the ground", () => {
    const sim = createFxParticleSim(8);
    sim.emit({ ...base, kind: "fire", y: 0.2, gravity: 9 });
    run(sim, 1);
    expect(sim.particles()[0]!.y).toBeLessThan(0);
  });

  it("holds a delayed particle hidden and still until its delay elapses", () => {
    const sim = createFxParticleSim(8);
    sim.emit({ ...base, vx: 1, delay: 0.5, collides: false });
    run(sim, 0.4);
    const p = sim.particles()[0]!;
    expect(isVisible(p)).toBe(false);
    expect(p.x).toBe(0);
    run(sim, 0.3);
    expect(isVisible(p)).toBe(true);
    expect(p.x).toBeGreaterThan(0.1);
  });

  it("removes particles once their life is over", () => {
    const sim = createFxParticleSim(8);
    sim.emit({ ...base, life: 0.2 });
    sim.emit({ ...base, life: 2 });
    run(sim, 0.5);
    expect(sim.count()).toBe(1);
  });

  it("drops the oldest particle when over capacity", () => {
    const sim = createFxParticleSim(2);
    sim.emit({ ...base, x: 1 });
    sim.emit({ ...base, x: 2 });
    sim.emit({ ...base, x: 3 });
    expect(sim.particles().map((p) => p.x)).toEqual([2, 3]);
  });

  it("clamps a huge frame gap instead of flinging particles across the map", () => {
    const sim = createFxParticleSim(2);
    sim.emit({ ...base, vx: 1, collides: false, life: 100 });
    sim.step(60);
    expect(sim.particles()[0]!.x).toBeLessThan(0.2);
  });

  it("grows, fades out and shifts colour over its life", () => {
    const sim = createFxParticleSim(2);
    sim.emit({ ...base, life: 1, size: 0.1, grow: 3, color: [1, 0, 0], colorEnd: [0, 0, 1], alpha: 0.8 });
    run(sim, 0.5);
    const mid = particleVisual(sim.particles()[0]!);
    expect(mid.radius).toBeGreaterThan(0.1);
    expect(mid.opacity).toBeCloseTo(0.8, 5);
    expect(mid.r).toBeLessThan(1);
    expect(mid.b).toBeGreaterThan(0);
    run(sim, 0.45);
    expect(particleVisual(sim.particles()[0]!).opacity).toBeLessThan(0.2);
  });
});
