import type { FxParticleKind, FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxRandom, type FxScript } from "../fx-script.js";

// Siphon cast on a target tile (siphonFxQueue). A siphon drains the tile's
// output to the caster's tower, so the cast is an implosion, not a blast:
//
//   1. the ground cracks: chunks of the tile are torn up and dragged inward
//      and upward toward a point above the tile, kicking up a ring of dust
//      that is sucked in after them;
//   2. motes stream out of the ground and spiral in and up, red as they leave
//      the victim's land and teal as they reach the drain (the bespoke layer in
//      client-map-3d-siphon-fx uses the same pair);
//   3. collapse: everything crushes into a dense knot that pulses once and
//      shoots up toward the caster as a teal stream, while the crushed husks
//      drop back onto the drained tile.
//
// The sim has no force fields, so the spiralling motes are keyframed: each
// mote is a chain of short overlapping glows, each one moving along the
// spiral's tangent for its slice of the path.

const COLLAPSE_SEC = 1.55;
const KNOT_Y = 1.6;

const RED: Rgb = fxHex("#ff2a6a");
const RED_DEEP: Rgb = fxHex("#8a0a2a");
const TEAL: Rgb = fxHex("#2ff0c8");
const TEAL_LIGHT: Rgb = fxHex("#9bfff0");
const GOLD: Rgb = fxHex("#ff9ad0");
const EARTH: Rgb = fxHex("#6b4a36");
const EARTH_DARK: Rgb = fxHex("#2a1712");
const HUSK: Rgb = fxHex("#5a4440");
const DUST: Rgb = fxHex("#5a1a2a");
const DUST_END: Rgb = fxHex("#2a1420");

type PathPoint = { readonly x: number; readonly y: number; readonly z: number };

type PathSpawn = {
  readonly kind: FxParticleKind;
  /** Position along the path at normalised time 0..1. */
  readonly at: (t: number) => PathPoint;
  readonly startSec: number;
  readonly durationSec: number;
  readonly segments: number;
  readonly size: number;
  readonly color: (t: number) => Rgb;
  readonly alpha?: number;
};

/** Emits one mote that follows a curved path, as a chain of short overlapping straight-line glows. */
export const emitAlongPath = (sim: FxParticleSim, path: PathSpawn): void => {
  const slice = path.durationSec / path.segments;
  for (let i = 0; i < path.segments; i += 1) {
    const t0 = i / path.segments;
    const t1 = (i + 1) / path.segments;
    const a = path.at(t0);
    const b = path.at(t1);
    sim.emit({
      kind: path.kind,
      x: a.x,
      y: a.y,
      z: a.z,
      vx: (b.x - a.x) / slice,
      vy: (b.y - a.y) / slice,
      vz: (b.z - a.z) / slice,
      delay: path.startSec + i * slice,
      // Overlap the next link so the chain reads as one continuous streak.
      life: slice * 2.6,
      size: path.size,
      color: path.color(t0),
      colorEnd: path.color(t1),
      alpha: path.alpha ?? 1,
      collides: false
    });
  }
};

const emitSpiralMotes = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(22, density); i < n; i += 1) {
    const theta0 = (i / n) * Math.PI * 2 + fxBetween(rand, -0.2, 0.2);
    const r0 = fxBetween(rand, 1.1, 1.8);
    const turns = fxBetween(rand, 0.7, 1.1);
    const startSec = fxBetween(rand, 0.05, 0.6);
    const durationSec = COLLAPSE_SEC - startSec;
    emitAlongPath(sim, {
      kind: "spark",
      at: (t) => {
        const ease = t * t * (3 - 2 * t);
        const radius = r0 * (1 - ease);
        const theta = theta0 + turns * Math.PI * 2 * ease;
        return { x: Math.cos(theta) * radius, y: 0.08 + (KNOT_Y - 0.08) * ease * ease, z: Math.sin(theta) * radius };
      },
      startSec,
      durationSec,
      segments: fxCount(10, density),
      size: fxBetween(rand, 0.08, 0.12),
      color: (t) => (t < 0.5 ? fxMix(RED, GOLD, t * 0.6) : fxMix(GOLD, TEAL, (t - 0.5) * 2)),
      alpha: 0.95
    });
  }
};

const emitTornGround = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Chunks ripped out of the tile, dragged in and up toward the knot, tumbling.
  for (let i = 0, n = fxCount(20, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const radius = fxBetween(rand, 0.5, 1.4);
    const x = Math.cos(theta) * radius;
    const z = Math.sin(theta) * radius;
    const delay = fxBetween(rand, 0.1, 0.75);
    const life = COLLAPSE_SEC - delay + 0.05;
    // A little sideways swirl on the way in.
    const swirl = 0.35;
    sim.emit({
      kind: "debris",
      x,
      y: 0.06,
      z,
      vx: (-x - z * swirl) / life,
      vy: (KNOT_Y - 0.06) / life,
      vz: (-z + x * swirl) / life,
      delay,
      life,
      size: fxBetween(rand, 0.07, 0.12),
      spin: fxBetween(rand, -10, 10),
      color: fxMix(EARTH, EARTH_DARK, rand()),
      colorEnd: RED_DEEP,
      collides: false
    });
  }
  // Dust ring: kicked up around the edge, then dragged inward along the ground.
  for (let i = 0, n = fxCount(12, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2 + fxBetween(rand, -0.2, 0.2);
    const radius = fxBetween(rand, 1.3, 1.8);
    const life = fxBetween(rand, 1.4, 1.9);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * radius,
      y: 0.1,
      z: Math.sin(theta) * radius,
      vx: -Math.cos(theta) * radius * 0.75,
      vy: 0.15,
      vz: -Math.sin(theta) * radius * 0.75,
      delay: fxBetween(rand, 0, 0.3),
      life,
      size: fxBetween(rand, 0.22, 0.3),
      grow: 1.8,
      drag: 0.4,
      color: DUST,
      colorEnd: DUST_END,
      alpha: 0.7
    });
  }
  // Red glow bleeding up through the cracks while the tile is drained.
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    sim.emit({
      kind: "smoke",
      x: fxBetween(rand, -0.35, 0.35),
      y: 0.06,
      z: fxBetween(rand, -0.35, 0.35),
      vx: 0,
      vy: 0.05,
      vz: 0,
      delay: 0.05 + i * 0.1,
      life: COLLAPSE_SEC + 0.4 - i * 0.1,
      size: 0.32,
      grow: 1.8,
      color: RED_DEEP,
      colorEnd: DUST_END,
      alpha: 0.6,
      collides: false
    });
  }
};

const emitCollapse = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // The knot: a dense teal core that swells as the drain fills it, then pops.
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: 0,
      y: KNOT_Y,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      delay: 0.6 + i * 0.12,
      life: COLLAPSE_SEC - 0.6 - i * 0.12 + 0.2,
      size: 0.14,
      grow: 3,
      color: RED_DEEP,
      colorEnd: TEAL,
      alpha: 0.5,
      collides: false
    });
  }
  // The drained essence shoots off upward toward the caster's tower.
  for (let i = 0, n = fxCount(26, density); i < n; i += 1) {
    sim.emit({
      kind: "spark",
      x: fxBetween(rand, -0.05, 0.05),
      y: KNOT_Y,
      z: fxBetween(rand, -0.05, 0.05),
      vx: fxBetween(rand, -0.35, 0.35),
      vy: fxBetween(rand, 4.5, 8),
      vz: fxBetween(rand, -0.35, 0.35),
      delay: COLLAPSE_SEC + i * 0.014,
      life: fxBetween(rand, 0.6, 0.9),
      size: fxBetween(rand, 0.1, 0.15),
      grow: 0.5,
      drag: 0.8,
      color: TEAL_LIGHT,
      colorEnd: TEAL,
      collides: false
    });
  }
  // Collapse flash: a short inward-feeling crush of glow at the knot.
  for (let i = 0, n = fxCount(3, density); i < n; i += 1) {
    sim.emit({ kind: "fire", x: 0, y: KNOT_Y, z: 0, vx: 0, vy: 0.6, vz: 0, delay: COLLAPSE_SEC + i * 0.04, life: 0.35, size: 0.45, grow: 0.25, color: TEAL_LIGHT, colorEnd: TEAL, alpha: 0.7, collides: false });
  }
  // A teal plume carries the stream's body up and away.
  for (let i = 0, n = fxCount(8, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.06, 0.06),
      y: KNOT_Y + 0.1,
      z: fxBetween(rand, -0.06, 0.06),
      vx: 0,
      vy: fxBetween(rand, 2.6, 3.6),
      vz: 0,
      delay: COLLAPSE_SEC + 0.03 + i * 0.05,
      life: fxBetween(rand, 0.6, 0.8),
      size: fxBetween(rand, 0.2, 0.26),
      grow: 0.4,
      drag: 0.6,
      color: TEAL,
      colorEnd: TEAL_LIGHT,
      alpha: 0.65,
      collides: false
    });
  }
  // Husks: the crushed, drained matter drops back onto the tile and bounces to rest.
  for (let i = 0, n = fxCount(12, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 0.4, 1.4);
    sim.emit({
      kind: "debris",
      x: 0,
      y: KNOT_Y,
      z: 0,
      vx: Math.cos(theta) * outward,
      vy: fxBetween(rand, 0.3, 1.4),
      vz: Math.sin(theta) * outward,
      delay: COLLAPSE_SEC + 0.02,
      life: fxBetween(rand, 1.8, 2.5),
      size: fxBetween(rand, 0.06, 0.1),
      gravity: 9,
      drag: 0.3,
      restitution: fxBetween(rand, 0.25, 0.4),
      friction: 0.4,
      spin: fxBetween(rand, -14, 14),
      color: fxMix(HUSK, EARTH_DARK, rand()),
      collides: true
    });
  }
  // A few spent embers drifting down after it.
  for (let i = 0, n = fxCount(10, density); i < n; i += 1) {
    sim.emit({
      kind: "spark",
      x: fxBetween(rand, -0.5, 0.5),
      y: KNOT_Y + fxBetween(rand, -0.2, 0.3),
      z: fxBetween(rand, -0.5, 0.5),
      vx: fxBetween(rand, -0.2, 0.2),
      vy: fxBetween(rand, -0.1, 0.3),
      vz: fxBetween(rand, -0.2, 0.2),
      delay: COLLAPSE_SEC + fxBetween(rand, 0.05, 0.4),
      life: fxBetween(rand, 1, 1.6),
      size: fxBetween(rand, 0.04, 0.06),
      gravity: 0.6,
      drag: 1.5,
      color: TEAL,
      colorEnd: RED_DEEP
    });
  }
};

export const SIPHON_FX: FxScript = (sim, rand, density) => {
  emitTornGround(sim, rand, density);
  emitSpiralMotes(sim, rand, density);
  emitCollapse(sim, rand, density);
  return {
    marks: [
            { kind: "flash", x: 0, z: 0, atSec: COLLAPSE_SEC, durationSec: 0.5, radius: 0.6, color: TEAL, alpha: 0.7 },
      { kind: "ring", x: 0, z: 0, atSec: COLLAPSE_SEC, durationSec: 0.7, radius: 1.6, color: TEAL, alpha: 0.7 }
    ]
  };
};
