import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxMix, type FxDensity, type FxRandom } from "../fx-script.js";
import { emitAlongPath } from "../ability-recipes/fx-siphon.js";
import type { Vec3 } from "./fx-siege-fire-parts.js";

// Charge-up stages for the tower beam strikes (fx-siege-beam.ts), matched to
// the two tower models in client-map-3d-siege-tower-pieces.ts:
//
//   Siege Tower, a split-rail beam accelerator on a trunnion (the open
//   artillery model, client-siege-models/open-artillery-models.ts): its two
//   rails light up from the recessed emission chamber to the forked muzzle
//   and project a short way beyond it, arcs crackle across the open channel,
//   and charge packets accelerate down it (distance ~ t²) and out of the
//   fork, leaving streaks. On discharge the fork flares, the breech puffs
//   recoil smoke and the rails flicker out.
//   Dread Tower, a reactor pylon: the core swells, light spins up around its
//   four precessing rings, and a column of light shoots skyward out of the
//   core before the main beam fires.

const WHITE: Rgb = [1, 1, 1];

export type ChargeColors = { readonly core: Rgb; readonly bright: Rgb; readonly violet: Rgb; readonly deep: Rgb };

const add = (a: Vec3, b: Vec3, k: number): Vec3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });

export type RailSpec = {
  /** The forked muzzle, where the beam leaves the gun. */
  readonly muzzle: Vec3;
  /** Unit vector from the lens toward the target. */
  readonly dir: Vec3;
  /** Horizontal unit vector across the beam. */
  readonly side: Vec3;
  /** Channel length inside the gun, emission chamber to fork mouth. */
  readonly channelLen: number;
  /** How far the lit rails project beyond the fork toward the target. */
  readonly projectLen: number;
  /** Breech distance behind the fork (recoil smoke vents there). */
  readonly breechBack: number;
  /** Half the gap between the rails. */
  readonly halfGap: number;
  readonly chargeSec: number;
  /** When the slug discharges; the rails stay lit a little longer, flickering out. */
  readonly fireAt: number;
  /** 1 on the 3D map; smaller on the 2D map, whose round glows read larger. */
  readonly scale: number;
};

/** Siege Tower accelerator: rails, crackling arcs across the gap, and charge packets racing down it. */
export const emitRailCharge = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, c: ChargeColors, r: RailSpec): void => {
  const start = r.fireAt - r.chargeSec;
  const extendSec = 0.14;
  const chamber = add(r.muzzle, r.dir, -r.channelLen);
  const railLen = r.channelLen + r.projectLen;
  const rail = { lens: chamber, railLen };
  const outAt = r.fireAt + 0.4;
  const stations = Math.max(4, Math.round(rail.railLen / 0.07));
  const gen = 0.09;
  for (const sign of [-1, 1]) {
    for (let s = 0; s < stations; s += 1) {
      const f = (s + 0.5) / stations;
      const p = add(add(rail.lens, r.dir, f * rail.railLen), r.side, sign * r.halfGap);
      const on = start + f * extendSec;
      const gens = fxCount((outAt - on) / gen, density);
      for (let g = 0; g < gens; g += 1) {
        const at = on + ((outAt - on) * g) / gens;
        // After the discharge the rails sputter: fading, with links dropping out.
        // Past the fork the projected rails thin out toward their tips.
        const reach = f * railLen > r.channelLen ? 1 - (0.6 * (f * railLen - r.channelLen)) / Math.max(1e-3, r.projectLen) : 1;
        const fade = (at > r.fireAt ? 1 - (at - r.fireAt) / (outAt - r.fireAt) : 1) * reach;
        if (fade < 1 && rand() > fade + 0.2) continue;
        sim.emit({
          kind: "spark", x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, delay: at, life: gen * 2.2,
          size: 0.05 * r.scale * fxBetween(rand, 0.85, 1.15), color: rand() < 0.25 ? WHITE : c.bright, colorEnd: c.violet,
          alpha: fxBetween(rand, 0.65, 1) * Math.max(0.3, fade), collides: false
        });
      }
    }
  }
  // Dark rail underlay so the cyan rails hold their colour over bright ground.
  for (let s = 0, n = Math.max(2, Math.round(stations / 2)); s < n; s += 1) {
    const p = add(rail.lens, r.dir, ((s + 0.5) / n) * rail.railLen);
    sim.emit({ kind: "smoke", x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, delay: start + 0.05, life: outAt - start, size: (r.halfGap + 0.06) * r.scale * 1.6, color: c.deep, alpha: 0.4, collides: false });
  }
  // Arcs jumping the gap: a short zigzag of tiny glows from one rail to the other.
  for (let i = 0, n = fxCount(30, density); i < n; i += 1) {
    const f = fxBetween(rand, 0.05, 1);
    const at = fxBetween(rand, start + extendSec, r.fireAt + 0.3);
    const base = add(rail.lens, r.dir, f * rail.railLen);
    for (let k = 0; k <= 3; k += 1) {
      const across = -1 + (2 * k) / 3;
      const jitter = k === 0 || k === 3 ? 0 : fxBetween(rand, -0.6, 0.6) * r.halfGap;
      const p = add(add(add(base, r.side, across * r.halfGap), r.dir, jitter), { x: 0, y: 1, z: 0 }, jitter * 0.6);
      sim.emit({ kind: "spark", x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, delay: at, life: 0.08, size: 0.042 * r.scale, color: WHITE, colorEnd: c.violet, alpha: 1, collides: false });
    }
  }
  // Charge packets: bright motes that accelerate down the gap (distance ~ t²), streaking as they go.
  const packets = fxCount(7, density);
  for (let i = 0; i < packets; i += 1) {
    const travel = 0.24;
    const startSec = start + extendSec + ((r.chargeSec - extendSec - travel) * i) / Math.max(1, packets - 1);
    emitAlongPath(sim, {
      kind: "fire",
      at: (t) => add(rail.lens, r.dir, t * t * rail.railLen),
      startSec,
      durationSec: travel,
      segments: fxCount(6, density),
      size: 0.06 * r.scale,
      color: (t) => fxMix(c.bright, WHITE, t),
      alpha: 1
    });
  }
  // The fork mouth brightens as the charge builds, then flares as the slug leaves.
  const tip = r.muzzle;
  sim.emit({ kind: "fire", x: tip.x, y: tip.y, z: tip.z, vx: 0, vy: 0, vz: 0, delay: start + extendSec, life: r.chargeSec - extendSec + 0.05, size: 0.05 * r.scale, grow: 2.6, color: c.violet, colorEnd: WHITE, alpha: 0.9, collides: false });
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    const s = fxBetween(rand, 0.5, 2.2);
    sim.emit({
      kind: "fire", x: tip.x, y: tip.y, z: tip.z, vx: r.dir.x * s, vy: r.dir.y * s, vz: r.dir.z * s, delay: r.fireAt, life: fxBetween(rand, 0.12, 0.22),
      size: fxBetween(rand, 0.1, 0.16) * r.scale, grow: 1.8, drag: 6, color: i === 0 ? WHITE : c.core, colorEnd: c.violet, alpha: 0.9, collides: false
    });
  }
  // Recoil smoke vented from the breech, pushed back and up as the gun kicks.
  const breech = add(r.muzzle, r.dir, -r.breechBack);
  for (let i = 0, n = fxCount(6, density); i < n; i += 1) {
    const s = fxBetween(rand, 0.3, 0.8);
    sim.emit({
      kind: "smoke", x: breech.x, y: breech.y, z: breech.z,
      vx: -r.dir.x * s + r.side.x * fxBetween(rand, -0.5, 0.5), vy: fxBetween(rand, 0.15, 0.45), vz: -r.dir.z * s + r.side.z * fxBetween(rand, -0.5, 0.5),
      delay: r.fireAt + 0.02 + i * 0.02, life: fxBetween(rand, 1, 1.5), size: 0.07 * r.scale, grow: 3.2, drag: 2, gravity: -0.15,
      color: fxMix(c.deep, [0.45, 0.42, 0.5], 0.6), colorEnd: [0.6, 0.58, 0.64], alpha: 0.55
    });
  }
};

/** Tilts of the Dread Tower's four containment rings (client-map-3d-siege-tower-pieces.ts). */
const RING_TILTS = [0.3, 0.55, 0.85, 1.15] as const;

export type ReactorSpec = {
  readonly core: Vec3;
  readonly chargeSec: number;
  readonly fireAt: number;
  /** Height of the sky column above the core. */
  readonly skyHeight: number;
  /** Radii of the four rings' light, innermost first. */
  readonly ringRadii: readonly number[];
  readonly scale: number;
};

/** Dread Tower reactor: core swell, ring light spinning up, and the sky column shooting up out of the core. */
export const emitReactorCharge = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, c: ChargeColors, r: ReactorSpec): void => {
  const m = r.core;
  const start = r.fireAt - r.chargeSec;
  sim.emit({ kind: "smoke", x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0, delay: start, life: r.chargeSec + 0.15, size: 0.3 * r.scale, grow: 2.4, color: c.deep, alpha: 0.5, collides: false });
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    const at = start + (i / n) * r.chargeSec * 0.7;
    sim.emit({ kind: "fire", x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0, delay: at, life: r.fireAt - at + 0.1, size: 0.2 * r.scale, grow: 2.6, color: c.violet, colorEnd: c.core, alpha: 0.8, collides: false });
  }
  // Ring light: motes ride each tilted ring, accelerating (angle ~ t²), so the light visibly spins up.
  for (const [ri, radius] of r.ringRadii.entries()) {
    const tilt = RING_TILTS[ri % RING_TILTS.length]!;
    const spin = ri % 2 === 0 ? 1 : -1;
    for (let k = 0, n = fxCount(3, density); k < n; k += 1) {
      const phase = (k / n) * Math.PI * 2 + ri;
      const rad = radius;
      emitAlongPath(sim, {
        kind: "spark",
        at: (t) => {
          const theta = phase + spin * Math.PI * 2 * 2.2 * t * t;
          return { x: m.x + Math.cos(theta) * rad, y: m.y + Math.sin(theta) * rad * Math.sin(tilt), z: m.z + Math.sin(theta) * rad * Math.cos(tilt) };
        },
        startSec: start + 0.05,
        durationSec: r.chargeSec - 0.05,
        segments: fxCount(11, density),
        size: 0.06 * r.scale,
        color: (t) => fxMix(c.violet, c.core, t),
        alpha: 0.95
      });
    }
  }
  // Sky column: a fast stream of light shooting straight up out of the core, then a flare at its head.
  const skyAt = r.fireAt - 0.4;
  const speed = 30;
  const travel = r.skyHeight / speed;
  const n = fxCount(55, density);
  const window = 0.42;
  for (let i = 0; i < n; i += 1) {
    sim.emit({
      kind: "fire", x: m.x, y: m.y, z: m.z, vx: 0, vy: speed, vz: 0, delay: skyAt + (i / n) * window, life: travel,
      size: 0.1 * r.scale * fxBetween(rand, 0.85, 1.15), grow: 1.3, color: rand() < 0.15 ? WHITE : c.bright, colorEnd: c.violet, alpha: 0.9, collides: false
    });
  }
  for (let s = 0, stations = 9; s < stations; s += 1) {
    const f = (s + 0.5) / stations;
    // Dark underlay so the column keeps its violet over bright ground.
    sim.emit({ kind: "smoke", x: m.x, y: m.y + f * r.skyHeight, z: m.z, vx: 0, vy: 0, vz: 0, delay: skyAt + f * travel, life: 0.55, size: 0.24 * r.scale, grow: 1.2, color: c.deep, alpha: 0.5, collides: false });
    for (let g = 0; g < 3; g += 1) {
      sim.emit({
        kind: "spark", x: m.x, y: m.y + f * r.skyHeight, z: m.z, vx: 0, vy: 0, vz: 0, delay: skyAt + f * travel + g * 0.14, life: 0.3,
        size: 0.26 * r.scale, grow: 1.3, color: c.violet, colorEnd: c.deep, alpha: 0.55 * (1 - g * 0.25), collides: false
      });
    }
  }
  sim.emit({ kind: "fire", x: m.x, y: m.y + r.skyHeight, z: m.z, vx: 0, vy: 0, vz: 0, delay: skyAt + travel, life: 0.5, size: 0.22 * r.scale, grow: 3, color: c.bright, colorEnd: c.violet, alpha: 0.8, collides: false });
};
