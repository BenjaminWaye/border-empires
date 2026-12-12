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
    // The Dread Tower throws the most rock and plays longest.
    const rocks = TIERS.map((tier) => run(tier, SOURCE).sim.particles().filter((p) => p.kind === "debris").length);
    expect(rocks[2]).toBeGreaterThan(Math.max(rocks[0]!, rocks[1]!));
    const durations = TIERS.map((tier) => {
      const { sim, output } = run(tier, SOURCE);
      return fxScriptDurationSec(sim, output);
    });
    expect(durations[2]).toBeGreaterThan(Math.max(durations[0]!, durations[1]!));
    // One impact per strike: the Siege Tower beam pops once, not a three-shell volley.
    const towerRings = run("SIEGE_TOWER", SOURCE).output.marks.filter((mark) => mark.kind === "ring");
    expect(towerRings.length).toBe(1);
  });

  it("starts the battery shot at the firing structure, lobs it in an arc and lands it on the target", () => {
    const { sim, output } = run("SIEGE_BATTERY", SOURCE);
    const first = sim.particles().reduce((a, b) => (b.delay < a.delay ? b : a));
    expect(Math.hypot(first.x - SOURCE.dx, first.z - SOURCE.dy)).toBeLessThan(1);
    // The shell is a ballistic glow: it leaves the muzzle climbing and falls under gravity.
    const shell = sim.particles().find((p) => p.kind === "fire" && p.gravity > 0 && !p.collides);
    expect(shell).toBeDefined();
    expect(shell!.vy).toBeGreaterThan(0);
    const impactRing = output.marks.find((mark) => mark.kind === "ring");
    expect(impactRing).toMatchObject({ x: 0, z: 0 });
  });

  for (const tier of ["SIEGE_TOWER", "DREAD_TOWER"] as const) {
    it(`${tier}: fires a straight beam along the source -> target line and pops on the target`, () => {
      const { sim, output } = run(tier, SOURCE);
      // Beam glows fly in a straight line with no gravity; their paths cross the beam's midpoint.
      const midX = SOURCE.dx / 2;
      const midZ = SOURCE.dy / 2;
      const beam = sim.particles().filter((p) => (p.kind === "fire" || p.kind === "spark") && p.gravity === 0);
      const crossing = beam.filter((p) => {
        const steps = 20;
        for (let i = 0; i <= steps; i += 1) {
          const t = (p.life * i) / steps;
          if (Math.hypot(p.x + p.vx * t - midX, p.z + p.vz * t - midZ) < 0.35) return true;
        }
        return false;
      });
      expect(crossing.length).toBeGreaterThan(40);
      // The beam is on (particles at the midpoint) well before the final pop as it cuts out.
      const ring = output.marks.filter((mark) => mark.kind === "ring" && mark.radius < 5).reduce((a, b) => (b.atSec > a.atSec ? b : a));
      expect(Math.min(...crossing.map((p) => p.delay))).toBeLessThan(ring.atSec - 0.5);
      // No shell: nothing ballistic leaves the tower.
      expect(sim.particles().some((p) => p.kind === "fire" && p.gravity > 0)).toBe(false);
      // The beam's ground point stays on the target tile.
      expect(Math.hypot(ring.x, ring.z)).toBeLessThan(0.6);
    });
  }

  it("brings an unknown tower's beam down steeply from above", () => {
    const { sim } = run("SIEGE_TOWER", undefined);
    const high = sim.particles().filter((p) => p.kind === "fire" && p.y > 4);
    expect(high.length).toBeGreaterThan(10);
    for (const p of high) expect(Math.hypot(p.x, p.z)).toBeLessThan(1.5);
  });

  it("measures the source the shortest way round the wrapped world", () => {
    expect(wrappedDelta(1, 398, 400)).toBe(-3);
    expect(wrappedDelta(398, 1, 400)).toBe(3);
    expect(siegeFireSourceFor({ x: 1, y: 5, fromX: 398, fromY: 7 }, 400, 300)).toEqual({ dx: -3, dy: 2 });
    expect(siegeFireSourceFor({ x: 1, y: 5 }, 400, 300)).toBeUndefined();
  });
});
