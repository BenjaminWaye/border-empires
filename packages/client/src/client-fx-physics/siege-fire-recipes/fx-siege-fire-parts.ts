import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxGroundMark, type FxRandom } from "../fx-script.js";

// Building blocks for the siege-structure firing effects (fx-siege-fire.ts):
// a muzzle blast at the firing structure, a ballistic shell arc with a smoke
// and ember trail, and the impact at the battle tile. Every part writes into
// one particle sim using spawn delays, in the script's local space (one unit
// = one tile, origin at the TARGET tile centre, +y up, ground at y = 0).

export type Vec3 = { readonly x: number; readonly y: number; readonly z: number };

/** Umbrite colours shared by every siege tier: the purple "siege palette". */
export const UMBRITE = {
  core: fxHex("#f6ecff"),
  flash: fxHex("#c79bff"),
  hot: fxHex("#7a3bff"),
  deep: fxHex("#3a1170"),
  smokeDark: [0.17, 0.13, 0.22] as Rgb,
  smokeLight: [0.46, 0.41, 0.52] as Rgb
} as const;

const ROCK: Rgb = [0.5, 0.45, 0.4];
const ROCK_DARK: Rgb = [0.24, 0.21, 0.2];
const DUST: Rgb = [0.6, 0.54, 0.46];

/** Shell flight that leaves `from` at `launchAt` and lands on (to.x, 0, to.z) after `flightSec` under `gravity`. */
export type ShellArc = {
  readonly from: Vec3;
  readonly v: Vec3;
  readonly gravity: number;
  readonly launchAt: number;
  readonly flightSec: number;
};

export const solveShellArc = (from: Vec3, toX: number, toZ: number, launchAt: number, flightSec: number, gravity: number): ShellArc => ({
  from,
  v: {
    x: (toX - from.x) / flightSec,
    y: (0.05 - from.y + 0.5 * gravity * flightSec * flightSec) / flightSec,
    z: (toZ - from.z) / flightSec
  },
  gravity,
  launchAt,
  flightSec
});

export const arcPointAt = (arc: ShellArc, t: number): Vec3 => ({
  x: arc.from.x + arc.v.x * t,
  y: arc.from.y + arc.v.y * t - 0.5 * arc.gravity * t * t,
  z: arc.from.z + arc.v.z * t
});

const unit = (v: Vec3): Vec3 => {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
};

const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

export type MuzzleBlastSpec = {
  /** Overall size: 1 = Siege Battery cannon. */
  readonly power: number;
  /** Fire the recoil smoke ring (skip for follow-up shots in a volley). */
  readonly smokeRing: boolean;
};

/**
 * Muzzle flash, a forward jet of fire, a recoil smoke ring blown out around
 * the barrel axis, ejected sparks that fall and bounce, and dust kicked up at
 * the structure's feet. Direction follows the shell's launch velocity.
 */
export const emitMuzzleBlast = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, arc: ShellArc, spec: MuzzleBlastSpec): FxGroundMark[] => {
  const { from: m, launchAt: at } = arc;
  const p = spec.power;
  const dir = unit(arc.v);
  // A side vector perpendicular to the barrel in the horizontal plane, and an "up" perpendicular to both.
  const flat = Math.hypot(dir.x, dir.z) > 1e-4;
  const side = flat ? unit({ x: -dir.z, y: 0, z: dir.x }) : { x: 1, y: 0, z: 0 };
  const up = unit(cross(side, dir));
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    const s = fxBetween(rand, 0.6, 2.2) * p;
    sim.emit({
      kind: "fire", x: m.x, y: m.y, z: m.z,
      vx: dir.x * s, vy: dir.y * s, vz: dir.z * s,
      delay: at, life: fxBetween(rand, 0.16, 0.3), size: fxBetween(rand, 0.22, 0.3) * Math.sqrt(p), grow: 2, drag: 5,
      color: i === 0 ? UMBRITE.core : UMBRITE.flash, colorEnd: UMBRITE.hot, alpha: i === 0 ? 0.9 : 0.7
    });
  }
  // Forward jet: a cone of fast flame tongues that die quickly.
  for (let i = 0, n = fxCount(14, density); i < n; i += 1) {
    const spread = 0.35;
    const a = fxBetween(rand, -spread, spread);
    const b = fxBetween(rand, -spread, spread);
    const s = fxBetween(rand, 3, 6) * Math.sqrt(p);
    sim.emit({
      kind: "fire", x: m.x, y: m.y, z: m.z,
      vx: (dir.x + side.x * a + up.x * b) * s, vy: (dir.y + up.y * b) * s, vz: (dir.z + side.z * a + up.z * b) * s,
      delay: at, life: fxBetween(rand, 0.16, 0.3), size: fxBetween(rand, 0.1, 0.16) * p, grow: 1.7, drag: 7,
      color: UMBRITE.flash, colorEnd: UMBRITE.deep, alpha: 0.85
    });
  }
  if (spec.smokeRing) {
    const ring = fxCount(16, density);
    for (let i = 0; i < ring; i += 1) {
      const theta = (i / ring) * Math.PI * 2 + fxBetween(rand, -0.1, 0.1);
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const out = fxBetween(rand, 1.4, 1.9) * Math.sqrt(p);
      sim.emit({
        kind: "smoke", x: m.x + dir.x * 0.15, y: m.y + dir.y * 0.15, z: m.z + dir.z * 0.15,
        vx: (side.x * c + up.x * s) * out + dir.x * 1.1, vy: up.y * s * out + dir.y * 1.1, vz: (side.z * c + up.z * s) * out + dir.z * 1.1,
        delay: at + 0.02, life: fxBetween(rand, 1.3, 1.9), size: 0.14 * p, grow: 3.6, drag: 3.2, gravity: -0.12,
        color: fxMix(UMBRITE.smokeLight, UMBRITE.flash, 0.3), colorEnd: fxMix(UMBRITE.smokeLight, [0.7, 0.68, 0.72], 0.5), alpha: 0.62
      });
    }
    // A fat forward puff that keeps billowing after the flash.
    for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
      const s = fxBetween(rand, 1.2, 2.4);
      sim.emit({
        kind: "smoke", x: m.x, y: m.y, z: m.z,
        vx: dir.x * s + fxBetween(rand, -0.2, 0.2), vy: dir.y * s + 0.2, vz: dir.z * s + fxBetween(rand, -0.2, 0.2),
        delay: at + 0.03 + i * 0.02, life: fxBetween(rand, 1.4, 2.1), size: 0.2 * p, grow: 3.2, drag: 2.4, gravity: -0.18,
        color: UMBRITE.smokeDark, colorEnd: UMBRITE.smokeLight, alpha: 0.6
      });
    }
  }
  // Ejected sparks: thrown forward and up out of the blast, they fall and skip on the ground.
  for (let i = 0, n = fxCount(14, density); i < n; i += 1) {
    const s = fxBetween(rand, 2, 4.5) * Math.sqrt(p);
    sim.emit({
      kind: "spark", x: m.x, y: m.y, z: m.z,
      vx: dir.x * s + side.x * fxBetween(rand, -1.6, 1.6), vy: dir.y * s + fxBetween(rand, 0.4, 2), vz: dir.z * s + side.z * fxBetween(rand, -1.6, 1.6),
      delay: at, life: fxBetween(rand, 0.5, 1.1), size: fxBetween(rand, 0.045, 0.07), grow: 0.4, gravity: 8, drag: 1,
      restitution: 0.35, friction: 0.35, collides: true, color: UMBRITE.core, colorEnd: UMBRITE.hot
    });
  }
  // Recoil dust: the ground around the structure jumps as the gun kicks.
  const sx = m.x - dir.x * 0.4;
  const sz = m.z - dir.z * 0.4;
  for (let i = 0, n = fxCount(8, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const s = fxBetween(rand, 0.6, 1.3) * Math.sqrt(p);
    sim.emit({
      kind: "smoke", x: sx, y: 0.06, z: sz,
      vx: Math.cos(theta) * s, vy: fxBetween(rand, 0.15, 0.45), vz: Math.sin(theta) * s,
      delay: at + 0.03, life: fxBetween(rand, 0.9, 1.4), size: 0.12 * p, grow: 2.6, drag: 2.6,
      color: DUST, colorEnd: fxMix(DUST, UMBRITE.smokeLight, 0.5), alpha: 0.45
    });
  }
  return [{ kind: "flash", x: sx, z: sz, atSec: at, durationSec: 0.2, radius: 0.45 * p, color: UMBRITE.hot, alpha: 0.45 }];
};

export type ShellSpec = {
  readonly size: number;
  /** Smoke puffs and embers along the arc (before density). */
  readonly trail: number;
};

/** The shell itself (a glowing core inside a softer halo) plus the smoke and ember trail it leaves along its arc. */
export const emitShell = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, arc: ShellArc, spec: ShellSpec): void => {
  const { from: m, v, gravity, launchAt, flightSec } = arc;
  const ballistic = { x: m.x, y: m.y, z: m.z, vx: v.x, vy: v.y, vz: v.z, gravity, delay: launchAt, life: flightSec, collides: false } as const;
  sim.emit({ ...ballistic, kind: "fire", size: spec.size, color: UMBRITE.core, colorEnd: UMBRITE.flash, alpha: 1 });
  sim.emit({ ...ballistic, kind: "fire", size: spec.size * 3, color: UMBRITE.hot, alpha: 0.5 });
  const puffs = fxCount(spec.trail, density);
  for (let i = 0; i < puffs; i += 1) {
    const t = ((i + 0.5) / puffs) * flightSec * 0.97;
    const at = arcPointAt(arc, t);
    sim.emit({
      kind: "smoke", x: at.x, y: at.y, z: at.z,
      vx: fxBetween(rand, -0.08, 0.08), vy: 0.1, vz: fxBetween(rand, -0.08, 0.08),
      delay: launchAt + t, life: fxBetween(rand, 0.9, 1.4), size: spec.size * 0.95, grow: 3.4, drag: 1.5,
      color: fxMix(UMBRITE.smokeLight, UMBRITE.flash, 0.35), colorEnd: UMBRITE.smokeLight, alpha: 0.5
    });
    if (rand() < 0.75) {
      sim.emit({
        kind: "spark", x: at.x, y: at.y, z: at.z,
        vx: fxBetween(rand, -0.5, 0.5) - v.x * 0.08, vy: fxBetween(rand, -0.2, 0.4), vz: fxBetween(rand, -0.5, 0.5) - v.z * 0.08,
        delay: launchAt + t, life: fxBetween(rand, 0.3, 0.6), size: spec.size * 0.4, grow: 0.3, gravity: 3, drag: 1.5,
        color: UMBRITE.flash, colorEnd: UMBRITE.deep
      });
    }
  }
};

export type ImpactSpec = {
  /** 1 = one Siege Battery shell. Scales throw speed, fireball and ring size. */
  readonly power: number;
  /** Rock chunks thrown (before density). */
  readonly rocks: number;
  /** Bounciness range of the thrown rock. */
  readonly bounce: readonly [number, number];
  /** Glowing Umbrite shards thrown with the rock (before density). */
  readonly shards: number;
  /** Smoke column puffs (before density) and how long they linger. */
  readonly smoke: number;
  readonly smokeLifeSec: number;
};

/** Fireball, sparks, rock and Umbrite shards that fly, bounce and tumble, a ground-hugging dust ring and a rising smoke column. */
export const emitImpact = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, x: number, z: number, at: number, spec: ImpactSpec): FxGroundMark[] => {
  const p = spec.power;
  const root = Math.sqrt(p);
  for (let i = 0, n = fxCount(7 * root, density); i < n; i += 1) {
    sim.emit({
      kind: "fire", x: x + fxBetween(rand, -0.1, 0.1) * p, y: 0.14, z: z + fxBetween(rand, -0.1, 0.1) * p,
      vx: fxBetween(rand, -0.7, 0.7) * root, vy: fxBetween(rand, 0.7, 1.6) * root, vz: fxBetween(rand, -0.7, 0.7) * root,
      delay: at + i * 0.018, life: fxBetween(rand, 0.45, 0.8), size: fxBetween(rand, 0.34, 0.48) * root, grow: 2.4, drag: 3, gravity: -0.8,
      color: i < 2 ? UMBRITE.core : fxMix(UMBRITE.flash, UMBRITE.hot, 0.5), colorEnd: fxMix(UMBRITE.hot, UMBRITE.deep, 0.7), alpha: 0.55
    });
  }
  for (let i = 0, n = fxCount(22 * root, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 2.8, 5.4) * root;
    const upward = fxBetween(rand, 0.35, 0.95);
    sim.emit({
      kind: "spark", x, y: 0.1, z,
      vx: Math.cos(theta) * speed * (1 - upward * 0.5), vy: speed * upward, vz: Math.sin(theta) * speed * (1 - upward * 0.5),
      delay: at, life: fxBetween(rand, 0.5, 1), size: fxBetween(rand, 0.055, 0.085), grow: 0.4, gravity: 7, drag: 1.1,
      restitution: 0.35, friction: 0.4, collides: true, color: UMBRITE.core, colorEnd: UMBRITE.hot
    });
  }
  for (let i = 0, n = fxCount(spec.rocks, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 0.8, 2.3) * root;
    sim.emit({
      kind: "debris", x: x + fxBetween(rand, -0.08, 0.08), y: 0.12, z: z + fxBetween(rand, -0.08, 0.08),
      vx: Math.cos(theta) * outward, vy: fxBetween(rand, 2.6, 4.4) * root, vz: Math.sin(theta) * outward,
      delay: at, life: fxBetween(rand, 2, 3), size: fxBetween(rand, 0.07, 0.15) * Math.min(1.4, root), gravity: 9, drag: 0.3,
      restitution: fxBetween(rand, spec.bounce[0], spec.bounce[1]), friction: 0.32, spin: fxBetween(rand, -15, 15),
      color: fxMix(ROCK, ROCK_DARK, rand()), collides: true
    });
  }
  // Umbrite shards: glowing crystal splinters that skip across the ground before they cool.
  for (let i = 0, n = spec.shards > 0 ? fxCount(spec.shards, density) : 0; i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 1.2, 2.8) * root;
    sim.emit({
      kind: "spark", x, y: 0.12, z,
      vx: Math.cos(theta) * outward, vy: fxBetween(rand, 2.2, 4) * root, vz: Math.sin(theta) * outward,
      delay: at, life: fxBetween(rand, 1.4, 2.2), size: fxBetween(rand, 0.06, 0.09), grow: 0.55, gravity: 9, drag: 0.3,
      restitution: 0.5, friction: 0.3, collides: true, color: UMBRITE.flash, colorEnd: UMBRITE.deep
    });
  }
  // Dust ring hugging the ground, pushed out by the blast.
  for (let i = 0, n = fxCount(10 * root, density); i < n; i += 1) {
    const theta = (i / Math.max(1, fxCount(10 * root, density))) * Math.PI * 2 + fxBetween(rand, -0.2, 0.2);
    const s = fxBetween(rand, 1.6, 2.6) * root;
    sim.emit({
      kind: "smoke", x, y: 0.08, z,
      vx: Math.cos(theta) * s, vy: fxBetween(rand, 0.05, 0.3), vz: Math.sin(theta) * s,
      delay: at + 0.02, life: fxBetween(rand, 1.1, 1.7), size: 0.14 * root, grow: 2.8, drag: 2.4,
      color: DUST, colorEnd: fxMix(DUST, UMBRITE.smokeLight, 0.6), alpha: 0.5
    });
  }
  for (let i = 0, n = fxCount(spec.smoke, density); i < n; i += 1) {
    sim.emit({
      kind: "smoke", x: x + fxBetween(rand, -0.18, 0.18) * root, y: 0.18, z: z + fxBetween(rand, -0.18, 0.18) * root,
      vx: fxBetween(rand, -0.25, 0.25), vy: fxBetween(rand, 0.35, 0.85) * root, vz: fxBetween(rand, -0.25, 0.25),
      delay: at + 0.08 + i * 0.05, life: fxBetween(rand, spec.smokeLifeSec * 0.7, spec.smokeLifeSec), size: fxBetween(rand, 0.22, 0.32) * root,
      grow: 3, drag: 1.1, gravity: -0.15, color: UMBRITE.smokeDark, colorEnd: fxMix(UMBRITE.smokeLight, UMBRITE.hot, 0.15), alpha: 0.75
    });
  }
  return [
    { kind: "flash", x, z, atSec: at, durationSec: 0.35, radius: 0.9 * Math.min(root, 1.3), color: UMBRITE.hot, alpha: 0.75 },
    { kind: "ring", x, z, atSec: at, durationSec: 0.7, radius: 2.2 * root, color: UMBRITE.hot, alpha: 0.8 }
  ];
};
