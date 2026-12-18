import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxMix, type FxDensity, type FxGroundMark, type FxRandom, type FxScript } from "../fx-script.js";
import { WORLDBREAKER_CHARGE_SEC, WORLDBREAKER_FLIGHT_SEC, WORLDBREAKER_IMPACT_SEC } from "../../client-worldbreaker-shot/worldbreaker-shot-timeline.js";

// Worldbreaker Shot (Sovereign Siege Engine Strike) landing on its target
// (sovereignSiegeEngineStrikeFxQueue), second act of the shot: the engine's
// charge and firing play at the engine (fx-sovereign-siege-engine-charge.ts),
// both on worldbreaker-shot-timeline.ts. The heaviest hit in the game:
//
//   1. while the engine charges, a red targeting lance locks onto the tile,
//      flickering harder as the shot nears;
//   2. a searing white-hot shell falls out of the sky along it, trailing fire and smoke;
//   3. impact: a white flash, staggered shockwave rings racing across the
//      map, a towering fireball, blasts tearing up the whole 3x3 crater, a
//      ground-hugging dust skirt, a storm of bouncing sparks, and boulders
//      (some still burning) thrown 2-3 tiles that crash, bounce and tumble to rest;
//   4. aftermath: a dark smoke pillar climbs and spreads while embers drift
//      up out of the crater.

const IMPACT_SEC = WORLDBREAKER_IMPACT_SEC;
const LANCE_START_SEC = Math.min(0.5, WORLDBREAKER_CHARGE_SEC * 0.2);
const LANCE_TOP = 9;
const METEOR_FLIGHT_SEC = WORLDBREAKER_FLIGHT_SEC;
const METEOR_HEIGHT = 12;
const METEOR_SIDE = 3;

const HOT_WHITE: Rgb = [1, 0.97, 0.88];
const SIEGE_RED: Rgb = [1, 0.33, 0.2];
const FLAME: Rgb = [1, 0.62, 0.22];
const EMBER_END: Rgb = [0.4, 0.06, 0.02];
const ROCK: Rgb = [0.5, 0.44, 0.37];
const ROCK_DARK: Rgb = [0.24, 0.21, 0.18];
const SCORCHED: Rgb = [0.16, 0.12, 0.1];
const SMOKE_DARK: Rgb = [0.12, 0.11, 0.1];
const SMOKE_LIGHT: Rgb = [0.4, 0.38, 0.35];
const DUST: Rgb = [0.6, 0.53, 0.42];

const GRAVITY = 9;
const BOULDER_DRAG = 0.25;

const emitTargetingLance = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // A column of thin red motes that lights from the sky down to the tile,
  // flickering until the strike arrives.
  const n = fxCount(40, density);
  for (let i = 0; i < n; i += 1) {
    const f = i / Math.max(1, n - 1);
    const y = LANCE_TOP * (1 - f);
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.03, 0.03),
      y,
      z: fxBetween(rand, -0.03, 0.03),
      vx: 0,
      vy: 0,
      vz: 0,
      delay: LANCE_START_SEC + f * 0.3,
      life: IMPACT_SEC - (LANCE_START_SEC + f * 0.3) + fxBetween(rand, 0, 0.08),
      size: fxBetween(rand, 0.09, 0.13),
      grow: 0.6,
      color: fxMix(SIEGE_RED, HOT_WHITE, 0.15),
      colorEnd: fxMix(SIEGE_RED, EMBER_END, 0.3),
      alpha: 0.8,
      collides: false
    });
  }
  // Heat sparks spitting off the lance's foot while it locks on.
  for (let i = 0, m = fxCount(22, density); i < m; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 0.8, 1.8);
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.05,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.8, 1.6),
      vz: Math.sin(theta) * speed,
      delay: fxBetween(rand, LANCE_START_SEC + 0.3, IMPACT_SEC - 0.1),
      life: fxBetween(rand, 0.3, 0.5),
      size: 0.04,
      grow: 0.5,
      gravity: 6,
      drag: 1,
      restitution: 0.3,
      collides: true,
      color: HOT_WHITE,
      colorEnd: SIEGE_RED
    });
  }
};

const emitMeteor = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  const angle = fxBetween(rand, 0, Math.PI * 2);
  const startX = Math.cos(angle) * METEOR_SIDE;
  const startZ = Math.sin(angle) * METEOR_SIDE;
  const launchAt = IMPACT_SEC - METEOR_FLIGHT_SEC;
  const vx = -startX / METEOR_FLIGHT_SEC;
  const vy = -METEOR_HEIGHT / METEOR_FLIGHT_SEC;
  const vz = -startZ / METEOR_FLIGHT_SEC;
  sim.emit({ kind: "fire", x: startX, y: METEOR_HEIGHT, z: startZ, vx, vy, vz, delay: launchAt, life: METEOR_FLIGHT_SEC, size: 0.26, color: HOT_WHITE, colorEnd: FLAME, alpha: 1, collides: false });
  sim.emit({ kind: "fire", x: startX, y: METEOR_HEIGHT, z: startZ, vx, vy, vz, delay: launchAt, life: METEOR_FLIGHT_SEC, size: 0.5, color: FLAME, colorEnd: SIEGE_RED, alpha: 0.45, collides: false });
  // Fire and smoke shed along the path: each puff appears where the projectile
  // was at that moment and lingers behind it.
  const trail = fxCount(14, density);
  for (let i = 0; i < trail; i += 1) {
    const f = (i + 0.5) / trail;
    const t = METEOR_FLIGHT_SEC * f;
    const px = startX + vx * t;
    const py = METEOR_HEIGHT + vy * t;
    const pz = startZ + vz * t;
    sim.emit({
      kind: "fire",
      x: px,
      y: py,
      z: pz,
      vx: fxBetween(rand, -0.2, 0.2),
      vy: fxBetween(rand, -0.1, 0.3),
      vz: fxBetween(rand, -0.2, 0.2),
      delay: launchAt + t,
      life: fxBetween(rand, 0.22, 0.34),
      size: fxBetween(rand, 0.16, 0.22),
      grow: 0.4,
      drag: 2,
      color: FLAME,
      colorEnd: EMBER_END,
      alpha: 0.7,
      collides: false
    });
    sim.emit({
      kind: "smoke",
      x: px,
      y: py,
      z: pz,
      vx: fxBetween(rand, -0.08, 0.08),
      vy: 0.15,
      vz: fxBetween(rand, -0.08, 0.08),
      delay: launchAt + t + 0.03,
      life: fxBetween(rand, 0.9, 1.3),
      size: 0.12,
      grow: 3.2,
      drag: 1.4,
      color: SMOKE_DARK,
      colorEnd: SMOKE_LIGHT,
      alpha: 0.5,
      collides: false
    });
  }
};

const emitFireball = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Core blast: big hot blobs bursting outward and up.
  for (let i = 0, n = fxCount(14, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const out = fxBetween(rand, 0.6, 1.6);
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.12, 0.12),
      y: 0.15,
      z: fxBetween(rand, -0.12, 0.12),
      vx: Math.cos(theta) * out,
      vy: fxBetween(rand, 0.8, 2.2),
      vz: Math.sin(theta) * out,
      delay: IMPACT_SEC + i * 0.015,
      life: fxBetween(rand, 0.75, 1.15),
      size: fxBetween(rand, 0.42, 0.6),
      grow: 2.4,
      drag: 2.6,
      gravity: -1,
      color: i < 4 ? HOT_WHITE : FLAME,
      colorEnd: fxMix(SIEGE_RED, EMBER_END, 0.6),
      alpha: 0.7
    });
  }
  // Rising head: slower blobs that climb the pillar like a mushroom cap.
  for (let i = 0, n = fxCount(8, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.2, 0.2),
      y: 0.4,
      z: fxBetween(rand, -0.2, 0.2),
      vx: fxBetween(rand, -0.3, 0.3),
      vy: fxBetween(rand, 2.4, 3.4),
      vz: fxBetween(rand, -0.3, 0.3),
      delay: IMPACT_SEC + 0.06 + i * 0.03,
      life: fxBetween(rand, 1, 1.4),
      size: fxBetween(rand, 0.36, 0.5),
      grow: 2.2,
      drag: 1.8,
      gravity: -0.6,
      color: FLAME,
      colorEnd: EMBER_END,
      alpha: 0.6
    });
  }
};

const emitSparkStorm = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(64, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 3.4, 7.5);
    const up = fxBetween(rand, 0.25, 0.95);
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.1,
      z: 0,
      vx: Math.cos(theta) * speed * (1 - up * 0.5),
      vy: speed * up,
      vz: Math.sin(theta) * speed * (1 - up * 0.5),
      delay: IMPACT_SEC + fxBetween(rand, 0, 0.08),
      life: fxBetween(rand, 0.6, 1.3),
      size: fxBetween(rand, 0.05, 0.08),
      grow: 0.4,
      gravity: 8,
      drag: 1.1,
      restitution: 0.35,
      friction: 0.4,
      collides: true,
      color: HOT_WHITE,
      colorEnd: SIEGE_RED
    });
  }
};

/** Seconds a ballistic body launched upward at `vy` takes to come back to the ground (drag ignored). */
const airtime = (vy: number, y0: number): number => (vy + Math.sqrt(vy * vy + 2 * GRAVITY * y0)) / GRAVITY;

const emitBoulders = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Heavy chunks flung 2-3 tiles. A few are still burning: a fire particle
  // launched with the boulder's exact velocity, gravity and drag rides the
  // same arc and burns out just before the boulder lands.
  for (let i = 0, n = fxCount(24, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 1.3, 2.6);
    const vy = fxBetween(rand, 4, 6);
    const vx = Math.cos(theta) * outward;
    const vz = Math.sin(theta) * outward;
    const delay = IMPACT_SEC + fxBetween(rand, 0, 0.05);
    const y = 0.15;
    sim.emit({
      kind: "debris",
      x: Math.cos(theta) * 0.15,
      y,
      z: Math.sin(theta) * 0.15,
      vx,
      vy,
      vz,
      delay,
      life: fxBetween(rand, 2.8, 3.6),
      size: fxBetween(rand, 0.1, 0.18),
      gravity: GRAVITY,
      drag: BOULDER_DRAG,
      restitution: fxBetween(rand, 0.22, 0.4),
      friction: 0.4,
      spin: fxBetween(rand, -10, 10),
      color: fxMix(ROCK, rand() < 0.4 ? SCORCHED : ROCK_DARK, rand()),
      collides: true
    });
    if (i % 3 === 0) {
      sim.emit({
        kind: "fire",
        x: Math.cos(theta) * 0.15,
        y,
        z: Math.sin(theta) * 0.15,
        vx,
        vy,
        vz,
        delay,
        life: airtime(vy, y) * 0.85,
        size: 0.13,
        grow: 0.5,
        gravity: GRAVITY,
        drag: BOULDER_DRAG,
        color: FLAME,
        colorEnd: SIEGE_RED,
        alpha: 0.85,
        collides: false
      });
    }
  }
  // Gravel: smaller, faster, lower spray.
  for (let i = 0, n = fxCount(30, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 1.5, 3.4);
    sim.emit({
      kind: "debris",
      x: 0,
      y: 0.1,
      z: 0,
      vx: Math.cos(theta) * outward,
      vy: fxBetween(rand, 2.2, 4.4),
      vz: Math.sin(theta) * outward,
      delay: IMPACT_SEC + fxBetween(rand, 0, 0.06),
      life: fxBetween(rand, 2, 2.8),
      size: fxBetween(rand, 0.05, 0.08),
      gravity: GRAVITY,
      drag: 0.4,
      restitution: fxBetween(rand, 0.25, 0.45),
      friction: 0.35,
      spin: fxBetween(rand, -16, 16),
      color: fxMix(ROCK, ROCK_DARK, rand()),
      collides: true
    });
  }
};

const emitDustSkirt = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // The blast wave shoving dust out along the ground.
  for (let i = 0, n = fxCount(26, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2 + fxBetween(rand, -0.12, 0.12);
    const speed = fxBetween(rand, 3.6, 5.2);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.3,
      y: 0.12,
      z: Math.sin(theta) * 0.3,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.15, 0.5),
      vz: Math.sin(theta) * speed,
      delay: IMPACT_SEC + 0.03,
      life: fxBetween(rand, 1.8, 2.6),
      size: fxBetween(rand, 0.24, 0.32),
      grow: 3,
      drag: 2.4,
      gravity: -0.05,
      color: DUST,
      colorEnd: fxMix(DUST, SMOKE_LIGHT, 0.6),
      alpha: 0.72,
      collides: false
    });
  }
};

const emitSmokePillar = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(30, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const spread = fxBetween(rand, 0.1, 0.6);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * spread * 0.6,
      y: 0.2,
      z: Math.sin(theta) * spread * 0.6,
      vx: Math.cos(theta) * spread,
      vy: fxBetween(rand, 0.9, 2),
      vz: Math.sin(theta) * spread,
      delay: IMPACT_SEC + 0.1 + i * 0.03,
      life: fxBetween(rand, 2.8, 3.8),
      size: fxBetween(rand, 0.32, 0.44),
      grow: 3.2,
      drag: 0.7,
      gravity: -0.2,
      color: SMOKE_DARK,
      colorEnd: SMOKE_LIGHT,
      alpha: 0.8,
      collides: false
    });
  }
  // Embers drifting up out of the crater while the smoke climbs.
  for (let i = 0, n = fxCount(22, density); i < n; i += 1) {
    sim.emit({
      kind: "spark",
      x: fxBetween(rand, -0.4, 0.4),
      y: 0.08,
      z: fxBetween(rand, -0.4, 0.4),
      vx: fxBetween(rand, -0.25, 0.25),
      vy: fxBetween(rand, 0.4, 1.1),
      vz: fxBetween(rand, -0.25, 0.25),
      delay: IMPACT_SEC + 0.4 + fxBetween(rand, 0, 1.8),
      life: fxBetween(rand, 0.9, 1.6),
      size: fxBetween(rand, 0.035, 0.055),
      grow: 0.4,
      gravity: -0.3,
      drag: 0.8,
      color: FLAME,
      colorEnd: EMBER_END,
      collides: false
    });
  }
};

const MARKS: readonly FxGroundMark[] = [
  // Lock-on: the target glowing red, then a ring closing in on it as the engine fires.
  { kind: "flash", x: 0, z: 0, atSec: LANCE_START_SEC, durationSec: IMPACT_SEC - LANCE_START_SEC, radius: 0.6, color: SIEGE_RED, alpha: 0.5, sustain: 0.9 },
  { kind: "ring", x: 0, z: 0, atSec: WORLDBREAKER_CHARGE_SEC - 0.3, durationSec: METEOR_FLIGHT_SEC + 0.3, radius: 0.4, fromRadius: 2.2, color: SIEGE_RED, alpha: 0.8 },
  // Impact.
  { kind: "flash", x: 0, z: 0, atSec: IMPACT_SEC, durationSec: 0.45, radius: 3.2, color: HOT_WHITE, alpha: 0.9 },
  { kind: "flash", x: 0, z: 0, atSec: IMPACT_SEC + 0.05, durationSec: 1.6, radius: 2.2, color: FLAME, alpha: 0.75 },
  { kind: "ring", x: 0, z: 0, atSec: IMPACT_SEC, durationSec: 0.8, radius: 4, color: HOT_WHITE, alpha: 0.95 },
  { kind: "ring", x: 0, z: 0, atSec: IMPACT_SEC + 0.12, durationSec: 1.3, radius: 7, color: SIEGE_RED, alpha: 0.85 },
  { kind: "ring", x: 0, z: 0, atSec: IMPACT_SEC + 0.3, durationSec: 2, radius: 11, color: DUST, alpha: 0.6 },
  { kind: "ring", x: 0, z: 0, atSec: IMPACT_SEC + 0.5, durationSec: 2.8, radius: 18, color: DUST, alpha: 0.35, width: 1.2 }
];

/** The eight tiles round the target, each torn up a beat after the centre. */
const emitCraterBlasts = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dz === 0) continue;
      const at = IMPACT_SEC + fxBetween(rand, 0.04, 0.16);
      for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
        sim.emit({
          kind: "fire",
          x: dx + fxBetween(rand, -0.2, 0.2),
          y: 0.1,
          z: dz + fxBetween(rand, -0.2, 0.2),
          vx: dx * fxBetween(rand, 0.3, 0.9),
          vy: fxBetween(rand, 1, 2.4),
          vz: dz * fxBetween(rand, 0.3, 0.9),
          delay: at + i * 0.02,
          life: fxBetween(rand, 0.6, 1),
          size: fxBetween(rand, 0.3, 0.45),
          grow: 2,
          drag: 2.4,
          gravity: -0.8,
          color: i === 0 ? HOT_WHITE : FLAME,
          colorEnd: EMBER_END,
          alpha: 0.65
        });
      }
      for (let i = 0, n = fxCount(6, density); i < n; i += 1) {
        const theta = fxBetween(rand, 0, Math.PI * 2);
        sim.emit({
          kind: "debris",
          x: dx,
          y: 0.1,
          z: dz,
          vx: dx * 1.2 + Math.cos(theta) * fxBetween(rand, 0.4, 1.4),
          vy: fxBetween(rand, 3, 5),
          vz: dz * 1.2 + Math.sin(theta) * fxBetween(rand, 0.4, 1.4),
          delay: at,
          life: fxBetween(rand, 2.4, 3.2),
          size: fxBetween(rand, 0.08, 0.15),
          gravity: GRAVITY,
          drag: BOULDER_DRAG,
          restitution: fxBetween(rand, 0.22, 0.4),
          friction: 0.4,
          spin: fxBetween(rand, -10, 10),
          color: fxMix(ROCK, rand() < 0.5 ? SCORCHED : ROCK_DARK, rand()),
          collides: true
        });
      }
      sim.emit({
        kind: "smoke",
        x: dx,
        y: 0.15,
        z: dz,
        vx: dx * 0.6,
        vy: fxBetween(rand, 0.5, 1),
        vz: dz * 0.6,
        delay: at + 0.1,
        life: fxBetween(rand, 2.4, 3.2),
        size: 0.4,
        grow: 3,
        drag: 1,
        gravity: -0.15,
        color: SMOKE_DARK,
        colorEnd: SMOKE_LIGHT,
        alpha: 0.7,
        collides: false
      });
    }
  }
};

export const SOVEREIGN_SIEGE_ENGINE_STRIKE_FX: FxScript = (sim, rand, density) => {
  emitTargetingLance(sim, rand, density);
  emitMeteor(sim, rand, density);
  emitFireball(sim, rand, density);
  emitSparkStorm(sim, rand, density);
  emitBoulders(sim, rand, density);
  emitCraterBlasts(sim, rand, density);
  emitDustSkirt(sim, rand, density);
  emitSmokePillar(sim, rand, density);
  return { marks: MARKS };
};
