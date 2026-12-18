import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxMix, type FxDensity, type FxGroundMark, type FxRandom, type FxScript } from "../fx-script.js";
import { WORLDBREAKER_CHARGE_SEC } from "../../client-worldbreaker-shot/worldbreaker-shot-timeline.js";

// Worldbreaker Shot, first act: the Sovereign Siege Engine charging and then
// firing, played on the engine's own tile. The target half (lance, shell,
// crater) is fx-sovereign-siege-engine-strike.ts; both follow
// worldbreaker-shot-timeline.ts.
//
//   1. charge: aether streams spiral in from all round and pour into the
//      bore, faster and brighter as it fills; a glow swells under the engine
//      and the ground around it starts to shed dust;
//   2. fire: a white flash, a beam of fire hurled straight up into the sky,
//      a muzzle-smoke ring and a shockwave racing out along the ground.

const FIRE_SEC = WORLDBREAKER_CHARGE_SEC;
const BORE_Y = 1.3;
const BEAM_SPEED = 26;

const AETHER: Rgb = [0.55, 0.85, 1];
const CORE: Rgb = [1, 0.97, 0.9];
const SIEGE_RED: Rgb = [1, 0.33, 0.2];
const FLAME: Rgb = [1, 0.62, 0.22];
const EMBER_END: Rgb = [0.4, 0.06, 0.02];
const SMOKE_DARK: Rgb = [0.14, 0.13, 0.12];
const SMOKE_LIGHT: Rgb = [0.45, 0.43, 0.4];
const DUST: Rgb = [0.6, 0.53, 0.42];

const emitChargeStreams = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Motes launched from a wide ring straight at the bore, timed to arrive
  // there; spawns bunch up towards the end so the charge visibly accelerates.
  for (let i = 0, n = fxCount(90, density); i < n; i += 1) {
    const f = Math.sqrt((i + 0.5) / n);
    const travel = fxBetween(rand, 0.35, 0.6) * (1 - f * 0.5);
    const arrive = 0.2 + f * (FIRE_SEC - 0.25);
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const radius = fxBetween(rand, 1.4, 2.4);
    const sx = Math.cos(theta) * radius;
    const sz = Math.sin(theta) * radius;
    const sy = fxBetween(rand, 0.1, 2.4);
    sim.emit({
      kind: "fire",
      x: sx,
      y: sy,
      z: sz,
      vx: -sx / travel,
      vy: (BORE_Y - sy) / travel,
      vz: -sz / travel,
      delay: Math.max(0, arrive - travel),
      life: travel,
      size: fxBetween(rand, 0.06, 0.1) * (0.8 + f * 0.6),
      grow: 0.4,
      color: fxMix(AETHER, CORE, f * 0.6),
      colorEnd: CORE,
      alpha: 0.55 + f * 0.4,
      collides: false
    });
  }
  // The bore itself glowing hotter as it fills.
  for (let i = 0, n = fxCount(16, density); i < n; i += 1) {
    const f = i / Math.max(1, n - 1);
    sim.emit({
      kind: "fire",
      x: 0,
      y: BORE_Y,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      delay: 0.15 + f * (FIRE_SEC - 0.35),
      life: 0.35,
      size: 0.18 + f * 0.4,
      grow: 1.4,
      color: fxMix(AETHER, CORE, f),
      colorEnd: AETHER,
      alpha: 0.35 + f * 0.5,
      collides: false
    });
  }
  // Dust shaken loose from the ground as the charge peaks.
  for (let i = 0, n = fxCount(18, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const radius = fxBetween(rand, 0.5, 1.6);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * radius,
      y: 0.05,
      z: Math.sin(theta) * radius,
      vx: Math.cos(theta) * 0.2,
      vy: fxBetween(rand, 0.25, 0.6),
      vz: Math.sin(theta) * 0.2,
      delay: fxBetween(rand, FIRE_SEC * 0.45, FIRE_SEC),
      life: fxBetween(rand, 1, 1.6),
      size: fxBetween(rand, 0.12, 0.18),
      grow: 2.2,
      drag: 1.6,
      color: DUST,
      colorEnd: SMOKE_LIGHT,
      alpha: 0.45,
      collides: false
    });
  }
};

const emitFiring = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // The shot itself: a dense column of white-hot fire hurled into the sky.
  for (let i = 0, n = fxCount(36, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.06, 0.06),
      y: BORE_Y,
      z: fxBetween(rand, -0.06, 0.06),
      vx: fxBetween(rand, -0.2, 0.2),
      vy: BEAM_SPEED * fxBetween(rand, 0.85, 1.05),
      vz: fxBetween(rand, -0.2, 0.2),
      delay: FIRE_SEC + i * 0.006,
      life: fxBetween(rand, 0.35, 0.55),
      size: fxBetween(rand, 0.22, 0.34),
      grow: 0.3,
      color: CORE,
      colorEnd: i % 3 === 0 ? SIEGE_RED : FLAME,
      alpha: 0.95,
      collides: false
    });
  }
  // Muzzle blast: fire bursting sideways out of the bore.
  for (let i = 0, n = fxCount(20, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 2, 4);
    sim.emit({
      kind: "fire",
      x: 0,
      y: BORE_Y,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.5, 2.5),
      vz: Math.sin(theta) * speed,
      delay: FIRE_SEC,
      life: fxBetween(rand, 0.4, 0.7),
      size: fxBetween(rand, 0.3, 0.45),
      grow: 1.8,
      drag: 3,
      color: FLAME,
      colorEnd: EMBER_END,
      alpha: 0.75,
      collides: false
    });
  }
  // Muzzle smoke rolling out in a ring and climbing.
  for (let i = 0, n = fxCount(22, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2;
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.2,
      y: BORE_Y,
      z: Math.sin(theta) * 0.2,
      vx: Math.cos(theta) * fxBetween(rand, 1.6, 2.4),
      vy: fxBetween(rand, 0.4, 1.2),
      vz: Math.sin(theta) * fxBetween(rand, 1.6, 2.4),
      delay: FIRE_SEC + 0.04,
      life: fxBetween(rand, 2, 2.8),
      size: fxBetween(rand, 0.26, 0.36),
      grow: 3,
      drag: 1.6,
      gravity: -0.15,
      color: SMOKE_DARK,
      colorEnd: SMOKE_LIGHT,
      alpha: 0.7,
      collides: false
    });
  }
  // Sparks spat off the barrel by the recoil.
  for (let i = 0, n = fxCount(30, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 2.5, 5);
    sim.emit({
      kind: "spark",
      x: 0,
      y: BORE_Y,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 1, 4),
      vz: Math.sin(theta) * speed,
      delay: FIRE_SEC + fxBetween(rand, 0, 0.06),
      life: fxBetween(rand, 0.6, 1.1),
      size: 0.05,
      grow: 0.4,
      gravity: 8,
      drag: 1,
      restitution: 0.35,
      collides: true,
      color: CORE,
      colorEnd: SIEGE_RED
    });
  }
};

const MARKS: readonly FxGroundMark[] = [
  // The glow under the engine swelling through the charge.
  { kind: "flash", x: 0, z: 0, atSec: 0.1, durationSec: FIRE_SEC - 0.1, radius: 1.6, color: AETHER, alpha: 0.45, sustain: 0.85 },
  { kind: "ring", x: 0, z: 0, atSec: 0.2, durationSec: FIRE_SEC - 0.2, radius: 0.4, fromRadius: 2.2, color: AETHER, alpha: 0.5 },
  { kind: "ring", x: 0, z: 0, atSec: FIRE_SEC * 0.5, durationSec: FIRE_SEC * 0.5, radius: 0.3, fromRadius: 1.8, color: CORE, alpha: 0.6 },
  // Firing.
  { kind: "flash", x: 0, z: 0, atSec: FIRE_SEC, durationSec: 0.4, radius: 2.6, color: CORE, alpha: 0.9 },
  { kind: "ring", x: 0, z: 0, atSec: FIRE_SEC, durationSec: 0.9, radius: 4.5, color: CORE, alpha: 0.85 },
  { kind: "ring", x: 0, z: 0, atSec: FIRE_SEC + 0.1, durationSec: 1.4, radius: 6, color: DUST, alpha: 0.55 }
];

export const SOVEREIGN_SIEGE_ENGINE_CHARGE_FX: FxScript = (sim, rand, density) => {
  emitChargeStreams(sim, rand, density);
  emitFiring(sim, rand, density);
  return { marks: MARKS };
};
