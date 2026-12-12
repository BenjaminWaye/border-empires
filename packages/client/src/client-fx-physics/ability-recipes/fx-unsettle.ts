import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxMix, type FxDensity, type FxGroundMark, type FxRandom, type FxScript } from "../fx-script.js";

// Unsettle landing on a tile (unsettleFxQueue): the settlement's hold on the
// ground is torn loose.
//
//   1. an amber warning flash, then glowing fissures race outward from the
//      centre across the tile;
//   2. the ground heaves along them: dirt clods, turf slabs and splintered
//      timber pop up one after another, tumble and fall back, each kicking
//      up a puff of dust;
//   3. a central upheaval throws the biggest chunks, then a low dust cloud
//      rolls out and settles while the last embers in the cracks die.

const CRACK_START_SEC = 0.12;
const CRACK_RUN_SEC = 0.45;
const HEAVE_SEC = 0.32;

const AMBER: Rgb = [1, 0.7, 0.28];
const WARN_RED: Rgb = [1, 0.33, 0.2];
const EMBER_END: Rgb = [0.35, 0.08, 0.02];
const DIRT: Rgb = [0.5, 0.37, 0.24];
const DIRT_DARK: Rgb = [0.28, 0.2, 0.13];
const TURF: Rgb = [0.34, 0.44, 0.2];
const TIMBER: Rgb = [0.55, 0.38, 0.22];
const DUST: Rgb = [0.6, 0.52, 0.4];
const DUST_LIGHT: Rgb = [0.55, 0.52, 0.47];

type Crack = { readonly theta: number; readonly length: number };

const planCracks = (rand: FxRandom): Crack[] => {
  const cracks: Crack[] = [];
  const n = 5;
  for (let i = 0; i < n; i += 1) cracks.push({ theta: (i / n) * Math.PI * 2 + fxBetween(rand, -0.35, 0.35), length: fxBetween(rand, 0.55, 0.85) });
  return cracks;
};

const emitFissures = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, cracks: readonly Crack[]): void => {
  // Each crack is a run of small glowing points lit one after another from
  // the centre outward, with a slight wander so it reads as a split, not a line.
  const per = fxCount(9, density);
  for (const crack of cracks) {
    let wobble = 0;
    for (let j = 0; j < per; j += 1) {
      const f = (j + 1) / per;
      wobble += fxBetween(rand, -0.18, 0.18);
      const theta = crack.theta + wobble * 0.35;
      const r = crack.length * f;
      const at = CRACK_START_SEC + CRACK_RUN_SEC * f;
      sim.emit({
        kind: "fire",
        x: Math.cos(theta) * r,
        y: 0.03,
        z: Math.sin(theta) * r,
        vx: 0,
        vy: 0.05,
        vz: 0,
        delay: at,
        life: fxBetween(rand, 0.9, 1.4),
        size: fxBetween(rand, 0.08, 0.11),
        grow: 0.5,
        color: AMBER,
        colorEnd: EMBER_END,
        alpha: 0.85,
        collides: false
      });
      // Grit spat out of the opening seam.
      if (j % 2 === 0) {
        sim.emit({
          kind: "spark",
          x: Math.cos(theta) * r,
          y: 0.04,
          z: Math.sin(theta) * r,
          vx: fxBetween(rand, -0.5, 0.5),
          vy: fxBetween(rand, 0.8, 1.6),
          vz: fxBetween(rand, -0.5, 0.5),
          delay: at,
          life: fxBetween(rand, 0.3, 0.5),
          size: 0.035,
          grow: 0.5,
          gravity: 6,
          drag: 1,
          restitution: 0.3,
          collides: true,
          color: AMBER,
          colorEnd: WARN_RED
        });
      }
    }
  }
};

const emitClod = (sim: FxParticleSim, rand: FxRandom, x: number, z: number, at: number, power: number, size: number, color: Rgb): void => {
  const outward = fxBetween(rand, 0.2, 0.8);
  const len = Math.hypot(x, z) || 1;
  sim.emit({
    kind: "debris",
    x,
    y: 0.06,
    z,
    vx: (x / len) * outward + fxBetween(rand, -0.25, 0.25),
    vy: fxBetween(rand, power * 0.7, power * 1.2),
    vz: (z / len) * outward + fxBetween(rand, -0.25, 0.25),
    delay: at,
    life: fxBetween(rand, 1.8, 2.5),
    size,
    gravity: 9,
    drag: 0.4,
    restitution: fxBetween(rand, 0.15, 0.3),
    friction: 0.55,
    spin: fxBetween(rand, -9, 9),
    color,
    collides: true
  });
};

const emitDustPuff = (sim: FxParticleSim, rand: FxRandom, x: number, z: number, at: number, size: number): void => {
  sim.emit({
    kind: "smoke",
    x,
    y: 0.06,
    z,
    vx: fxBetween(rand, -0.3, 0.3),
    vy: fxBetween(rand, 0.3, 0.7),
    vz: fxBetween(rand, -0.3, 0.3),
    delay: at,
    life: fxBetween(rand, 1.2, 1.8),
    size,
    grow: 2.6,
    drag: 2,
    gravity: -0.05,
    color: DUST,
    colorEnd: DUST_LIGHT,
    alpha: 0.6,
    collides: false
  });
};

const emitHeaves = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, cracks: readonly Crack[]): void => {
  // Ground bursting along the fissures: one pop shortly after the crack's
  // glow reaches each point.
  const per = fxCount(6, density);
  for (const crack of cracks) {
    for (let j = 0; j < per; j += 1) {
      const f = (j + 0.6) / per;
      const r = crack.length * f;
      const theta = crack.theta + fxBetween(rand, -0.2, 0.2);
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const at = CRACK_START_SEC + CRACK_RUN_SEC * f + fxBetween(rand, 0.05, 0.2);
      const roll = rand();
      if (roll < 0.25) emitClod(sim, rand, x, z, at, 2.2, fxBetween(rand, 0.09, 0.13), fxMix(TURF, DIRT_DARK, rand() * 0.5));
      else emitClod(sim, rand, x, z, at, 2.6, fxBetween(rand, 0.06, 0.09), fxMix(DIRT, DIRT_DARK, rand()));
      if (j % 2 === 0) emitDustPuff(sim, rand, x, z, at, fxBetween(rand, 0.14, 0.2));
    }
  }
};

const emitUpheaval = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  const at = HEAVE_SEC + CRACK_RUN_SEC * 0.6;
  // Central heave: the biggest slabs of earth thrown up from the middle.
  for (let i = 0, n = fxCount(10, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const r = fxBetween(rand, 0.05, 0.3);
    emitClod(sim, rand, Math.cos(theta) * r, Math.sin(theta) * r, at + fxBetween(rand, 0, 0.08), 3.6, fxBetween(rand, 0.1, 0.15), fxMix(DIRT, i % 3 === 0 ? TURF : DIRT_DARK, rand()));
  }
  // Uprooted timber: the settlement's posts and fencing splintering loose.
  for (let i = 0, n = fxCount(7, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const r = fxBetween(rand, 0.1, 0.4);
    emitClod(sim, rand, Math.cos(theta) * r, Math.sin(theta) * r, at + fxBetween(rand, 0, 0.12), 3.2, fxBetween(rand, 0.05, 0.08), fxMix(TIMBER, DIRT_DARK, rand() * 0.4));
  }
  // Fine dirt spray.
  for (let i = 0, n = fxCount(18, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 0.8, 2);
    sim.emit({
      kind: "debris",
      x: 0,
      y: 0.08,
      z: 0,
      vx: Math.cos(theta) * outward,
      vy: fxBetween(rand, 2, 3.4),
      vz: Math.sin(theta) * outward,
      delay: at + fxBetween(rand, 0, 0.06),
      life: fxBetween(rand, 1.4, 2),
      size: fxBetween(rand, 0.035, 0.055),
      gravity: 9,
      drag: 0.5,
      restitution: 0.25,
      friction: 0.5,
      spin: fxBetween(rand, -14, 14),
      color: fxMix(DIRT, DIRT_DARK, rand()),
      collides: true
    });
  }
  // Rolling dust cloud that spreads low across the tile and settles.
  for (let i = 0, n = fxCount(16, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2 + fxBetween(rand, -0.3, 0.3);
    const speed = fxBetween(rand, 0.8, 1.8);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.15,
      y: 0.08,
      z: Math.sin(theta) * 0.15,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.2, 0.6),
      vz: Math.sin(theta) * speed,
      delay: at + 0.05 + fxBetween(rand, 0, 0.2),
      life: fxBetween(rand, 1.8, 2.6),
      size: fxBetween(rand, 0.2, 0.28),
      grow: 2.8,
      drag: 1.8,
      gravity: 0.05,
      color: DUST,
      colorEnd: DUST_LIGHT,
      alpha: 0.65,
      collides: false
    });
  }
};

const MARKS: readonly FxGroundMark[] = [
  { kind: "flash", x: 0, z: 0, atSec: 0, durationSec: 0.3, radius: 0.7, color: AMBER, alpha: 0.75 },
  { kind: "flash", x: 0, z: 0, atSec: CRACK_START_SEC, durationSec: 1.4, radius: 0.85, color: WARN_RED, alpha: 0.3 },
  { kind: "ring", x: 0, z: 0, atSec: HEAVE_SEC + CRACK_RUN_SEC * 0.6, durationSec: 1.1, radius: 1.6, color: DUST, alpha: 0.6 }
];

export const UNSETTLE_FX: FxScript = (sim, rand, density) => {
  const cracks = planCracks(rand);
  emitFissures(sim, rand, density, cracks);
  emitHeaves(sim, rand, density, cracks);
  emitUpheaval(sim, rand, density);
  return { marks: MARKS };
};
