import { describe, expect, it } from "vitest";
import { createFxParticleSim } from "../fx-particle-sim.js";
import { fxScriptDurationSec } from "../fx-script.js";
import { siegeFireFxScript, siegeFireSourceFor, wrappedDelta, type SiegeFireSource, type SiegeFireTier } from "./fx-siege-fire.js";

const TIERS: SiegeFireTier[] = ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"];
const SOURCE: SiegeFireSource = { dx: -3, dy: 2 };

const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
};

const run = (tier: SiegeFireTier, source: SiegeFireSource | undefined, scale = 1) => {
  const sim = createFxParticleSim(5000);
  const output = siegeFireFxScript(tier, { source })(sim, seeded(11), { scale });
  return { sim, output };
};

describe("siege fire fx scripts", () => {
  for (const tier of TIERS) {
    for (const source of [SOURCE, undefined]) {
      const label = `${tier} (${source ? "from structure" : "impact only"})`;
      it(`${label}: emits a bounded particle count and finishes within 8 s`, () => {
        const { sim, output } = run(tier, source);
        expect(sim.count()).toBeGreaterThan(5);
        expect(sim.count()).toBeLessThan(1500);
        const duration = fxScriptDurationSec(sim, output);
        expect(duration).toBeGreaterThan(0.5);
        expect(duration).toBeLessThan(8);
        for (let t = 0; t < duration + 0.1; t += 1 / 30) sim.step(1 / 30);
        expect(sim.count()).toBe(0);
      });

      it(`${label}: thins at low density`, () => {
        expect(run(tier, source, 0.3).sim.count()).toBeLessThan(run(tier, source).sim.count());
      });
    }
  }

  it("escalates by tier", () => {
    // More thrown rock per tier, and the Dread Tower's payload plays longest.
    const rocks = TIERS.map((tier) => run(tier, SOURCE).sim.particles().filter((p) => p.kind === "debris").length);
    expect(rocks[1]).toBeGreaterThan(rocks[0]!);
    expect(rocks[2]).toBeGreaterThan(rocks[1]!);
    const durations = TIERS.map((tier) => {
      const { sim, output } = run(tier, SOURCE);
      return fxScriptDurationSec(sim, output);
    });
    expect(durations[2]).toBeGreaterThan(Math.max(durations[0]!, durations[1]!));
    // The Siege Tower fires a three-shell volley: three impact flashes.
    const volley = run("SIEGE_TOWER", SOURCE).output.marks.filter((mark) => mark.kind === "ring" && mark.radius < 3);
    expect(volley.length).toBe(3);
  });

  it("starts the shot at the firing structure and lands it on the target", () => {
    const { sim, output } = run("SIEGE_BATTERY", SOURCE);
    const first = sim.particles().reduce((a, b) => (b.delay < a.delay ? b : a));
    expect(Math.hypot(first.x - SOURCE.dx, first.z - SOURCE.dy)).toBeLessThan(1);
    const impactRing = output.marks.find((mark) => mark.kind === "ring");
    expect(impactRing).toMatchObject({ x: 0, z: 0 });
  });

  it("measures the source the shortest way round the wrapped world", () => {
    expect(wrappedDelta(1, 398, 400)).toBe(-3);
    expect(wrappedDelta(398, 1, 400)).toBe(3);
    expect(siegeFireSourceFor({ x: 1, y: 5, fromX: 398, fromY: 7 }, 400, 300)).toEqual({ dx: -3, dy: 2 });
    expect(siegeFireSourceFor({ x: 1, y: 5 }, 400, 300)).toBeUndefined();
  });
});
