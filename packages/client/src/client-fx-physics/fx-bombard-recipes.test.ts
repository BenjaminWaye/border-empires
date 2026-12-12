import { describe, expect, it } from "vitest";
import { createFxParticleSim, type FxParticleKind } from "./fx-particle-sim.js";
import { BOMBARD_SCRIPT_MAX_SEC, hexToRgb, scriptBombardTile } from "./fx-bombard-recipes.js";

const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
};

const kinds = (sim: ReturnType<typeof createFxParticleSim>): Record<FxParticleKind, number> => {
  const counts: Record<FxParticleKind, number> = { debris: 0, spark: 0, fire: 0, smoke: 0 };
  for (const p of sim.particles()) counts[p.kind] += 1;
  return counts;
};

describe("bombard recipes", () => {
  it("scripts a hit as shell, fireball, sparks, bouncing debris and smoke", () => {
    const sim = createFxParticleSim(1000);
    scriptBombardTile(sim, seeded(1), 0, 0, "hit");
    const counts = kinds(sim);
    expect(counts.debris).toBeGreaterThanOrEqual(8);
    expect(counts.spark).toBeGreaterThanOrEqual(10);
    expect(counts.fire).toBeGreaterThanOrEqual(4);
    expect(counts.smoke).toBeGreaterThanOrEqual(8);
    expect(sim.particles().filter((p) => p.kind === "debris").every((p) => p.collides && p.vy > 0)).toBe(true);
  });

  it("scripts a miss as a dirt geyser with no sparks", () => {
    const sim = createFxParticleSim(1000);
    scriptBombardTile(sim, seeded(2), 0, 0, "miss");
    const counts = kinds(sim);
    expect(counts.spark).toBe(0);
    expect(counts.debris).toBeGreaterThan(0);
    // Only the incoming shell glows on a miss.
    expect(counts.fire).toBe(1);
  });

  it("debris launched by an impact lands back on the ground near the tile", () => {
    const sim = createFxParticleSim(1000);
    const { impactDelaySec } = scriptBombardTile(sim, seeded(3), 0, 0, "hit");
    for (let t = 0; t < impactDelaySec + 1.2; t += 1 / 60) sim.step(1 / 60);
    const debris = sim.particles().filter((p) => p.kind === "debris");
    expect(debris.length).toBeGreaterThan(0);
    for (const p of debris) {
      expect(p.y).toBeLessThan(0.2);
      expect(Math.hypot(p.x, p.z)).toBeLessThan(2.5);
    }
  });

  it("thins every family at low density but never removes one", () => {
    const full = createFxParticleSim(1000);
    const thin = createFxParticleSim(1000);
    scriptBombardTile(full, seeded(4), 0, 0, "hit");
    scriptBombardTile(thin, seeded(4), 0, 0, "hit", undefined, { scale: 0.3 });
    expect(thin.count()).toBeLessThan(full.count() / 2);
    for (const value of Object.values(kinds(thin))) expect(value).toBeGreaterThan(0);
  });

  it("every scripted particle is gone by BOMBARD_SCRIPT_MAX_SEC", () => {
    const sim = createFxParticleSim(1000);
    for (let i = 0; i < 9; i += 1) scriptBombardTile(sim, seeded(10 + i), i % 3, Math.floor(i / 3), i % 2 ? "hit" : "miss");
    for (let t = 0; t < BOMBARD_SCRIPT_MAX_SEC + 0.05; t += 1 / 60) sim.step(1 / 60);
    expect(sim.count()).toBe(0);
  });

  it("parses hex palette colours", () => {
    expect(hexToRgb("#ff0080")).toEqual([1, 0, 128 / 255]);
  });
});
