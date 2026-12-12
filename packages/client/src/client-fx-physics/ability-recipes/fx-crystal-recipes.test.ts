import { describe, expect, it } from "vitest";
import { createFxParticleSim, type FxParticle } from "../fx-particle-sim.js";
import { fxHex } from "../fx-script.js";
import { AEGIS_LOCK_FX } from "./fx-aegis-lock.js";
import { retortRecastFx } from "./fx-retort-recast.js";
import { SIPHON_FX } from "./fx-siphon.js";

const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
};

const snapshot = (particles: readonly FxParticle[]): FxParticle[] => particles.map((particle) => ({ ...particle }));

describe("crystal ability recipes", () => {
  it("retort recast rains fragments in the new resource's colours", () => {
    const colours = (resource: "GEMS" | "FARM"): string[] => {
      const sim = createFxParticleSim(5000);
      retortRecastFx(resource)(sim, seeded(1), { scale: 1 });
      return sim.particles().filter((p) => p.kind === "debris" && p.collides && p.size0 >= 0.08).map((p) => p.color.join(","));
    };
    expect(colours("GEMS")).toContain(fxHex("#71e9ff").join(","));
    expect(colours("FARM")).toContain(fxHex("#74f28a").join(","));
    expect(colours("FARM")).not.toContain(fxHex("#71e9ff").join(","));
  });

  it("siphon pulls its torn-up ground inward rather than blasting it out", () => {
    const sim = createFxParticleSim(5000);
    SIPHON_FX(sim, seeded(2), { scale: 1 });
    const torn = snapshot(sim.particles()).filter((p) => p.kind === "debris" && !p.collides);
    expect(torn.length).toBeGreaterThan(0);
    for (const chunk of torn) expect(chunk.x * chunk.vx + chunk.z * chunk.vz).toBeLessThan(0);
  });

  it("aegis lock shards settle onto the dome instead of flying past it", () => {
    const sim = createFxParticleSim(5000);
    AEGIS_LOCK_FX(sim, seeded(3), { scale: 1 });
    const shards = sim.particles().filter((p) => p.kind === "debris" && !p.collides);
    for (let t = 0; t < 1; t += 1 / 60) sim.step(1 / 60);
    for (const shard of shards) {
      expect(Math.hypot(shard.vx, shard.vy, shard.vz)).toBeLessThan(0.5);
      expect(shard.y).toBeGreaterThan(0.1);
    }
  });
});
