import { describe, expect, it } from "vitest";
import { createFxParticleSim, type FxParticle } from "../fx-particle-sim.js";
import { fxHex, fxScriptDurationSec } from "../fx-script.js";
import { AEGIS_LOCK_FX } from "./fx-aegis-lock.js";
import { AEGIS_DOME_HEIGHT, AEGIS_FIELD_RADIUS } from "./fx-aegis-lock-dome.js";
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

  it("aegis lock spreads to the 30-tile perimeter, then raises a flattened dome over it", () => {
    const sim = createFxParticleSim(5000);
    const output = AEGIS_LOCK_FX(sim, seeded(3), { scale: 1 });
    expect(sim.count()).toBeLessThan(1500);
    expect(fxScriptDurationSec(sim, output)).toBeLessThan(8);
    // The ground wave reaches the field's edge.
    expect(Math.max(...output.marks.filter((m) => m.kind === "ring").map((m) => m.radius))).toBeGreaterThanOrEqual(AEGIS_FIELD_RADIUS);
    const spawns = snapshot(sim.particles());
    expect(spawns.some((p) => Math.hypot(p.x, p.z) >= AEGIS_FIELD_RADIUS - 0.5 && p.delay > 1 && p.delay < 2)).toBe(true);
    // Streams climb to the apex of a flattened dome (well under the 30-tile radius).
    let peak = 0;
    let peakRadius = Infinity;
    for (let t = 0; t < 6; t += 1 / 60) {
      sim.step(1 / 60);
      for (const p of sim.particles()) {
        if (p.delay > 0 || p.kind !== "spark" || p.y < peak) continue;
        peak = p.y;
        peakRadius = Math.hypot(p.x, p.z);
      }
    }
    expect(peak).toBeGreaterThan(AEGIS_DOME_HEIGHT * 0.85);
    expect(peak).toBeLessThan(AEGIS_DOME_HEIGHT * 1.6);
    expect(peakRadius).toBeLessThan(3);
  });
});
