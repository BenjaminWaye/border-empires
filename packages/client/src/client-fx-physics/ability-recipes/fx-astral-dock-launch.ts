import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxMix, type FxDensity, type FxGroundMark, type FxRandom, type FxScript } from "../fx-script.js";

// Astral Dock launch (astralDockLaunchFxQueue): a ship lifting off skyward.
//
//   1. ignition: vents hiss steam and the drive spits sparks onto the pad
//      while a pale glow builds under the dock;
//   2. lift-off: a launch flash and shockwave, a skirt of dust and gravel
//      blasted outward along the ground, exhaust sparks skittering across
//      the pad;
//   3. the ship's drive climbs, accelerating, shedding a white-cyan exhaust
//      plume and leaving a pale contrail column that lingers and spreads.

const LIFTOFF_SEC = 0.5;
const ASCENT_SEC = 1.15;
const SHIP_START_Y = 0.35;
const SHIP_V0 = 0.6;
const SHIP_ACCEL = 9;

const CORE: Rgb = [0.92, 0.99, 1];
const CYAN: Rgb = [0.47, 0.91, 1];
const ASTRAL: Rgb = [0.88, 0.83, 1];
const VIOLET: Rgb = [0.45, 0.32, 0.85];
const STEAM: Rgb = [0.85, 0.88, 0.92];
const CONTRAIL: Rgb = [0.78, 0.8, 0.86];
const DUST: Rgb = [0.62, 0.56, 0.47];
const GRAVEL: Rgb = [0.5, 0.46, 0.4];
const GRAVEL_DARK: Rgb = [0.28, 0.26, 0.24];

/** Height of the ship `t` seconds after lift-off. */
const shipY = (t: number): number => SHIP_START_Y + SHIP_V0 * t + 0.5 * SHIP_ACCEL * t * t;
const shipVy = (t: number): number => SHIP_V0 + SHIP_ACCEL * t;

const emitIgnition = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Steam venting sideways from under the dock.
  for (let i = 0, n = fxCount(10, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 0.6, 1.2);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.25,
      y: 0.08,
      z: Math.sin(theta) * 0.25,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.3, 0.7),
      vz: Math.sin(theta) * speed,
      delay: fxBetween(rand, 0, LIFTOFF_SEC - 0.1),
      life: fxBetween(rand, 0.9, 1.4),
      size: fxBetween(rand, 0.12, 0.18),
      grow: 2.6,
      drag: 2,
      gravity: -0.2,
      color: STEAM,
      colorEnd: CONTRAIL,
      alpha: 0.5,
      collides: false
    });
  }
  // The drive coughing sparks onto the pad.
  for (let i = 0, n = fxCount(14, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 1, 2.2);
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.2,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.4, 1.4),
      vz: Math.sin(theta) * speed,
      delay: fxBetween(rand, 0.1, LIFTOFF_SEC),
      life: fxBetween(rand, 0.35, 0.6),
      size: 0.04,
      grow: 0.5,
      gravity: 6,
      drag: 1,
      restitution: 0.35,
      friction: 0.3,
      collides: true,
      color: CORE,
      colorEnd: CYAN
    });
  }
  // Glow building beneath the hull.
  for (let i = 0, n = fxCount(4, density); i < n; i += 1) {
    sim.emit({ kind: "fire", x: 0, y: 0.18, z: 0, vx: 0, vy: 0, vz: 0, delay: 0.1 + i * 0.08, life: LIFTOFF_SEC - i * 0.08, size: 0.18 + i * 0.05, grow: 1.4, color: CYAN, colorEnd: CORE, alpha: 0.5, collides: false });
  }
};

const emitShipAndPlume = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // The ship's drive: a bright core with a soft halo, rising on the exact
  // same accelerating curve the exhaust below is shed along.
  for (const [size, color, alpha] of [[0.2, CORE, 1], [0.42, CYAN, 0.6]] as const) {
    sim.emit({ kind: "fire", x: 0, y: SHIP_START_Y, z: 0, vx: 0, vy: SHIP_V0, vz: 0, gravity: -SHIP_ACCEL, delay: LIFTOFF_SEC, life: ASCENT_SEC, size, color, colorEnd: ASTRAL, alpha, collides: false });
  }
  // Exhaust: each burst appears at the drive's position at that instant and
  // is blown downward, so the plume stretches out under the climbing ship.
  const plume = fxCount(60, density);
  for (let i = 0; i < plume; i += 1) {
    const t = ASCENT_SEC * (i / plume) * (i / plume) * 0.9 + fxBetween(rand, 0, 0.02);
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.04, 0.04),
      y: shipY(t) - 0.12,
      z: fxBetween(rand, -0.04, 0.04),
      vx: fxBetween(rand, -0.35, 0.35),
      vy: shipVy(t) * 0.2 - fxBetween(rand, 2, 3.4),
      vz: fxBetween(rand, -0.35, 0.35),
      delay: LIFTOFF_SEC + t,
      life: fxBetween(rand, 0.3, 0.5),
      size: fxBetween(rand, 0.15, 0.24),
      grow: 1.8,
      drag: 3,
      color: i % 4 === 0 ? CORE : CYAN,
      colorEnd: VIOLET,
      alpha: 0.7,
      collides: false
    });
  }
  // Contrail: pale puffs left hanging along the climb, drifting and swelling.
  const trail = fxCount(28, density);
  for (let i = 0; i < trail; i += 1) {
    const t = ASCENT_SEC * 0.85 * (i / trail);
    sim.emit({
      kind: "smoke",
      x: fxBetween(rand, -0.06, 0.06),
      y: shipY(t) - 0.2,
      z: fxBetween(rand, -0.06, 0.06),
      vx: fxBetween(rand, -0.25, 0.25),
      vy: fxBetween(rand, -0.1, 0.15),
      vz: fxBetween(rand, -0.25, 0.25),
      delay: LIFTOFF_SEC + t + 0.05,
      life: fxBetween(rand, 2.2, 3),
      size: fxBetween(rand, 0.18, 0.26),
      grow: 3.4,
      drag: 1.5,
      color: CONTRAIL,
      colorEnd: fxMix(CONTRAIL, ASTRAL, 0.5),
      alpha: 0.55,
      collides: false
    });
  }
};

const emitLiftoffBlast = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Dust skirt shoved outward along the ground by the drive wash.
  for (let i = 0, n = fxCount(30, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2 + fxBetween(rand, -0.3, 0.3);
    const speed = fxBetween(rand, 1.6, 3.8);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.25,
      y: 0.1,
      z: Math.sin(theta) * 0.25,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.1, 0.4),
      vz: Math.sin(theta) * speed,
      delay: LIFTOFF_SEC + fxBetween(rand, 0, 0.25),
      life: fxBetween(rand, 1.6, 2.4),
      size: fxBetween(rand, 0.16, 0.24),
      grow: 3,
      drag: 2.2,
      gravity: -0.05,
      color: DUST,
      colorEnd: fxMix(DUST, CONTRAIL, 0.5),
      alpha: 0.6,
      collides: false
    });
  }
  // Launch cloud: heavy pale billows rolling out of the pad and hanging there.
  for (let i = 0, n = fxCount(12, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 0.5, 1.2);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.2,
      y: 0.15,
      z: Math.sin(theta) * 0.2,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.3, 0.8),
      vz: Math.sin(theta) * speed,
      delay: LIFTOFF_SEC + 0.1 + i * 0.05,
      life: fxBetween(rand, 2.2, 3),
      size: fxBetween(rand, 0.24, 0.32),
      grow: 3,
      drag: 1.2,
      gravity: -0.1,
      color: STEAM,
      colorEnd: CONTRAIL,
      alpha: 0.55,
      collides: false
    });
  }
  // Gravel kicked low and fast off the pad.
  for (let i = 0, n = fxCount(20, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 1.6, 3);
    sim.emit({
      kind: "debris",
      x: Math.cos(theta) * 0.2,
      y: 0.08,
      z: Math.sin(theta) * 0.2,
      vx: Math.cos(theta) * outward,
      vy: fxBetween(rand, 1.2, 2.6),
      vz: Math.sin(theta) * outward,
      delay: LIFTOFF_SEC + fxBetween(rand, 0, 0.1),
      life: fxBetween(rand, 1.6, 2.2),
      size: fxBetween(rand, 0.05, 0.08),
      gravity: 9,
      drag: 0.4,
      restitution: fxBetween(rand, 0.25, 0.4),
      friction: 0.35,
      spin: fxBetween(rand, -14, 14),
      color: fxMix(GRAVEL, GRAVEL_DARK, rand()),
      collides: true
    });
  }
  // Exhaust sparks skittering across the pad.
  for (let i = 0, n = fxCount(34, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 2.5, 5);
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.12,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.3, 1.6),
      vz: Math.sin(theta) * speed,
      delay: LIFTOFF_SEC + fxBetween(rand, 0, 0.35),
      life: fxBetween(rand, 0.5, 0.9),
      size: fxBetween(rand, 0.04, 0.06),
      grow: 0.4,
      gravity: 7,
      drag: 1.4,
      restitution: 0.35,
      friction: 0.3,
      collides: true,
      color: CORE,
      colorEnd: VIOLET
    });
  }
  // Flash of the drive lighting at full burn.
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    sim.emit({
      kind: "fire",
      x: 0,
      y: 0.15,
      z: 0,
      vx: Math.cos(theta) * 0.9,
      vy: fxBetween(rand, 0.2, 0.6),
      vz: Math.sin(theta) * 0.9,
      delay: LIFTOFF_SEC + i * 0.02,
      life: fxBetween(rand, 0.4, 0.6),
      size: fxBetween(rand, 0.28, 0.36),
      grow: 2,
      drag: 3,
      color: CORE,
      colorEnd: VIOLET,
      alpha: 0.6
    });
  }
};

const MARKS: readonly FxGroundMark[] = [
  { kind: "flash", x: 0, z: 0, atSec: 0.08, durationSec: LIFTOFF_SEC, radius: 0.45, color: CYAN, alpha: 0.45 },
  { kind: "flash", x: 0, z: 0, atSec: LIFTOFF_SEC, durationSec: 0.45, radius: 1.3, color: CORE, alpha: 0.85 },
  { kind: "ring", x: 0, z: 0, atSec: LIFTOFF_SEC, durationSec: 0.8, radius: 2.4, color: CYAN, alpha: 0.85 },
  { kind: "ring", x: 0, z: 0, atSec: LIFTOFF_SEC + 0.15, durationSec: 1.2, radius: 3.2, color: ASTRAL, alpha: 0.5 }
];

export const ASTRAL_DOCK_LAUNCH_FX: FxScript = (sim, rand, density) => {
  emitIgnition(sim, rand, density);
  emitLiftoffBlast(sim, rand, density);
  emitShipAndPlume(sim, rand, density);
  return { marks: MARKS };
};
