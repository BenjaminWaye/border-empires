import { describe, expect, it } from "vitest";
import { createFxParticleSim } from "../fx-particle-sim.js";
import { fxScriptDurationSec } from "../fx-script.js";
import { abilityFxScript, type AbilityFxId } from "./ability-fx-scripts.js";

const IDS: AbilityFxId[] = [
  "aetherLance", "surveySweep", "siphon", "retortRecast", "revealEmpire", "revealEmpireStats",
  "sovereignSiegeEngineStrike", "imperialExchangeLevy", "aegisLock", "astralDockLaunch", "unsettle"
];

const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
};

describe("ability fx scripts", () => {
  for (const id of IDS) {
    it(`${id}: emits physics particles, stays bounded and finishes within 8 s`, () => {
      const sim = createFxParticleSim(5000);
      const output = abilityFxScript(id, { targetResource: "UMBRITE" })(sim, seeded(7), { scale: 1 });
      expect(sim.count()).toBeGreaterThan(5);
      expect(sim.count()).toBeLessThan(1500);
      const duration = fxScriptDurationSec(sim, output);
      expect(duration).toBeGreaterThan(0.3);
      expect(duration).toBeLessThan(8);
      for (let t = 0; t < duration + 0.1; t += 1 / 30) sim.step(1 / 30);
      expect(sim.count()).toBe(0);
    });

    it(`${id}: thins at low density`, () => {
      const full = createFxParticleSim(5000);
      const thin = createFxParticleSim(5000);
      abilityFxScript(id)(full, seeded(3), { scale: 1 });
      abilityFxScript(id)(thin, seeded(3), { scale: 0.3 });
      expect(thin.count()).toBeLessThan(full.count());
    });
  }
});
