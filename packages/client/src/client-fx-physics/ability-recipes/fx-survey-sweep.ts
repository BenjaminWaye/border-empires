import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxGroundMark, type FxRandom, type FxScript } from "../fx-script.js";

// Survey Sweep cast (surveySweepFxQueue): the Augury Office pings the ground
// for gems, titanium, umbrite and towns. Physics recipe:
//
//   1. a bright sonar "ping" at the tower's target: a cyan core flash and a
//      short glowing column;
//   2. a sequence of sonar rings rolls out across the ground. Each wave front
//      is scripted with delays proportional to distance, so as it passes it
//      kicks up a skirt of dust and skitters cyan sparks outward;
//   3. prospecting specks (gold glints and ore pebbles) jump up wherever the
//      first front passes, arc, fall back and bounce to rest;
//   4. a few "finds" answer the ping: a gold flash and a short rising flare
//      out in the swept area, then a thin mist settles.
//
// Colours match the existing sweep layer (client-map-3d-survey-sweep-fx/):
// cyan scan, gold prospecting.

const CYAN = fxHex("#5fe6ff");
const CYAN_PALE = fxHex("#c4f8ff");
const DEEP_CYAN = fxHex("#1a9fc4");
const GOLD = fxHex("#ffb321");
const GOLD_PALE = fxHex("#fff0b0");
const EMBER_GOLD = fxHex("#b86a10");
const DUST = fxHex("#b8a27c");
const DUST_LIGHT = fxHex("#ddd2bd");
const ORE: readonly Rgb[] = [fxHex("#8a7f72"), fxHex("#b39556"), fxHex("#6f8f9a"), fxHex("#5c534a")];

/** Sweep reach in tiles (the existing layer's wave expands to about four tiles). */
const SWEEP_RADIUS = 3.6;
/** Sonar pulses: when each ring starts and how long it takes to reach SWEEP_RADIUS. */
const PULSES: readonly { readonly at: number; readonly dur: number; readonly strength: number }[] = [
  { at: 0.12, dur: 1.25, strength: 1 },
  { at: 0.55, dur: 1.3, strength: 0.75 },
  { at: 1.0, dur: 1.35, strength: 0.5 }
];

/**
 * Seconds after a pulse starts until its ring reaches `r`. Ground rings grow
 * with ease-out (grow = 1 - (1 - t)²; fxMarkFrame), so the particle wave
 * front inverts the same curve to stay locked to the drawn ring.
 */
const frontTime = (r: number, dur: number): number => dur * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, r / SWEEP_RADIUS))));

/** Outward speed of an eased front at `r` (tiles/s); used to fling dust with the wave. */
const frontSpeed = (r: number, dur: number): number => (2 * SWEEP_RADIUS * Math.sqrt(Math.max(0.02, 1 - r / SWEEP_RADIUS))) / dur;

const emitPing = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Core glow: stacked additive blobs that bloom and lift slightly.
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.05, 0.05),
      y: 0.12,
      z: fxBetween(rand, -0.05, 0.05),
      vx: 0,
      vy: fxBetween(rand, 0.3, 0.9),
      vz: 0,
      delay: i * 0.03,
      life: fxBetween(rand, 0.45, 0.7),
      size: fxBetween(rand, 0.28, 0.38),
      grow: 1.9,
      drag: 2.5,
      color: fxMix(CYAN_PALE, CYAN, 0.25),
      colorEnd: DEEP_CYAN,
      alpha: 0.7
    });
  }
  // Ping column: a short stack of glow motes shot straight up that slow and fade.
  for (let i = 0, n = fxCount(10, density); i < n; i += 1) {
    sim.emit({
      kind: "spark",
      x: fxBetween(rand, -0.06, 0.06),
      y: 0.1,
      z: fxBetween(rand, -0.06, 0.06),
      vx: fxBetween(rand, -0.15, 0.15),
      vy: fxBetween(rand, 2.5, 5.5),
      vz: fxBetween(rand, -0.15, 0.15),
      delay: fxBetween(rand, 0, 0.12),
      life: fxBetween(rand, 0.5, 0.8),
      size: fxBetween(rand, 0.09, 0.14),
      grow: 0.5,
      drag: 3.2,
      color: CYAN_PALE,
      colorEnd: CYAN,
      alpha: 0.9
    });
  }
};

const emitWaveFront = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, pulse: (typeof PULSES)[number]): void => {
  // Dust skirt: kicked up and flung outward by the front, then it hangs and settles.
  for (let i = 0, n = fxCount(34 * pulse.strength, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const r = fxBetween(rand, 0.7, SWEEP_RADIUS * 0.95);
    const push = frontSpeed(r, pulse.dur) * fxBetween(rand, 0.25, 0.45);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * r,
      y: 0.06,
      z: Math.sin(theta) * r,
      vx: Math.cos(theta) * push,
      vy: fxBetween(rand, 0.35, 0.8),
      vz: Math.sin(theta) * push,
      delay: pulse.at + frontTime(r, pulse.dur),
      life: fxBetween(rand, 1.2, 1.8),
      size: fxBetween(rand, 0.18, 0.26),
      grow: 2.8,
      drag: 2.2,
      gravity: 0.35,
      color: DUST,
      colorEnd: fxMix(DUST_LIGHT, CYAN_PALE, 0.25),
      alpha: 0.72 * (0.55 + 0.45 * pulse.strength)
    });
  }
  // Skittering sparks riding the front: low, fast, they hop and slide along the ground.
  for (let i = 0, n = fxCount(44 * pulse.strength, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const r = fxBetween(rand, 0.4, SWEEP_RADIUS * 0.9);
    const push = frontSpeed(r, pulse.dur) * fxBetween(rand, 0.5, 0.9);
    sim.emit({
      kind: "spark",
      x: Math.cos(theta) * r,
      y: 0.05,
      z: Math.sin(theta) * r,
      vx: Math.cos(theta) * push,
      vy: fxBetween(rand, 0.8, 2.2),
      vz: Math.sin(theta) * push,
      delay: pulse.at + frontTime(r, pulse.dur),
      life: fxBetween(rand, 0.4, 0.75),
      size: fxBetween(rand, 0.065, 0.1),
      grow: 0.45,
      gravity: 8,
      drag: 1.4,
      restitution: 0.35,
      friction: 0.3,
      collides: true,
      color: fxMix(CYAN_PALE, CYAN, rand() * 0.5),
      colorEnd: DEEP_CYAN
    });
  }
};

const emitProspecting = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  const first = PULSES[0]!;
  // Gold glints: tossed up as the first front passes, fall back and bounce twice or thrice.
  for (let i = 0, n = fxCount(60, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const r = Math.sqrt(rand()) * SWEEP_RADIUS * 0.92;
    const out = fxBetween(rand, 0.2, 0.9);
    sim.emit({
      kind: "spark",
      x: Math.cos(theta) * r,
      y: 0.06,
      z: Math.sin(theta) * r,
      vx: Math.cos(theta) * out + fxBetween(rand, -0.3, 0.3),
      vy: fxBetween(rand, 2.4, 4.6),
      vz: Math.sin(theta) * out + fxBetween(rand, -0.3, 0.3),
      delay: first.at + frontTime(r, first.dur) + fxBetween(rand, 0, 0.08),
      life: fxBetween(rand, 1.3, 2.1),
      size: fxBetween(rand, 0.07, 0.1),
      grow: 0.6,
      gravity: 7.5,
      drag: 0.6,
      restitution: fxBetween(rand, 0.4, 0.55),
      friction: 0.25,
      collides: true,
      color: GOLD_PALE,
      colorEnd: fxMix(GOLD, EMBER_GOLD, 0.5)
    });
  }
  // Ore pebbles: lit tumbling chunks popped out of the soil, rolling to rest.
  for (let i = 0, n = fxCount(34, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const r = Math.sqrt(rand()) * SWEEP_RADIUS * 0.85;
    const out = fxBetween(rand, 0.3, 1.1);
    sim.emit({
      kind: "debris",
      x: Math.cos(theta) * r,
      y: 0.08,
      z: Math.sin(theta) * r,
      vx: Math.cos(theta) * out,
      vy: fxBetween(rand, 2, 3.6),
      vz: Math.sin(theta) * out,
      delay: first.at + frontTime(r, first.dur),
      life: fxBetween(rand, 2, 2.8),
      size: fxBetween(rand, 0.06, 0.1),
      gravity: 9,
      drag: 0.3,
      restitution: fxBetween(rand, 0.3, 0.45),
      friction: 0.35,
      spin: fxBetween(rand, -14, 14),
      color: ORE[Math.floor(rand() * ORE.length) % ORE.length]!,
      collides: true
    });
  }
};

/** Places the "finds" that answer the ping and scripts their flare; returns their ground flashes. */
const emitFinds = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): FxGroundMark[] => {
  const marks: FxGroundMark[] = [];
  const second = PULSES[1]!;
  const finds = Math.max(2, Math.round(4 * Math.min(1, density.scale + 0.25)));
  const startAngle = fxBetween(rand, 0, Math.PI * 2);
  for (let f = 0; f < finds; f += 1) {
    const theta = startAngle + (f / finds) * Math.PI * 2 + fxBetween(rand, -0.4, 0.4);
    const r = fxBetween(rand, 1.4, SWEEP_RADIUS * 0.85);
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const at = second.at + frontTime(r, second.dur) + 0.05;
    marks.push({ kind: "flash", x, z, atSec: at, durationSec: 0.7, radius: 0.42, color: GOLD, alpha: 0.75 });
    marks.push({ kind: "ring", x, z, atSec: at + 0.04, durationSec: 0.8, radius: 0.75, color: GOLD_PALE, alpha: 0.7 });
    // Flare: a gold glow that lifts off the find.
    for (let i = 0, n = fxCount(3, density); i < n; i += 1) {
      sim.emit({
        kind: "fire",
        x,
        y: 0.12,
        z,
        vx: 0,
        vy: fxBetween(rand, 0.6, 1.2),
        vz: 0,
        delay: at + i * 0.07,
        life: fxBetween(rand, 0.6, 0.9),
        size: fxBetween(rand, 0.2, 0.28),
        grow: 1.6,
        drag: 1.8,
        color: GOLD_PALE,
        colorEnd: EMBER_GOLD,
        alpha: 0.7
      });
    }
    // A small fountain of gold sparks that pours back onto the find.
    for (let i = 0, n = fxCount(9, density); i < n; i += 1) {
      const a = fxBetween(rand, 0, Math.PI * 2);
      const s = fxBetween(rand, 0.3, 0.9);
      sim.emit({
        kind: "spark",
        x,
        y: 0.1,
        z,
        vx: Math.cos(a) * s,
        vy: fxBetween(rand, 2.4, 3.8),
        vz: Math.sin(a) * s,
        delay: at + fxBetween(rand, 0, 0.12),
        life: fxBetween(rand, 0.9, 1.4),
        size: fxBetween(rand, 0.065, 0.09),
        grow: 0.5,
        gravity: 7,
        drag: 0.8,
        restitution: 0.4,
        friction: 0.3,
        collides: true,
        color: GOLD_PALE,
        colorEnd: GOLD
      });
    }
  }
  return marks;
};

/** Low cyan mist that the sweep leaves hanging over the surveyed ground. */
const emitMist = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(14, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const r = fxBetween(rand, 0.3, SWEEP_RADIUS * 0.8);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * r,
      y: 0.08,
      z: Math.sin(theta) * r,
      vx: Math.cos(theta) * 0.12,
      vy: fxBetween(rand, 0.05, 0.15),
      vz: Math.sin(theta) * 0.12,
      delay: 1.1 + fxBetween(rand, 0, 0.6),
      life: fxBetween(rand, 2, 2.8),
      size: fxBetween(rand, 0.25, 0.32),
      grow: 2.6,
      drag: 1,
      color: fxMix(CYAN_PALE, DUST_LIGHT, 0.4),
      colorEnd: DUST_LIGHT,
      alpha: 0.28
    });
  }
};

export const SURVEY_SWEEP_FX: FxScript = (sim, rand, density) => {
  emitPing(sim, rand, density);
  for (const pulse of PULSES) emitWaveFront(sim, rand, density, pulse);
  emitProspecting(sim, rand, density);
  const finds = emitFinds(sim, rand, density);
  emitMist(sim, rand, density);
  const rings: FxGroundMark[] = PULSES.flatMap((pulse, i) => [
    { kind: "ring" as const, x: 0, z: 0, atSec: pulse.at, durationSec: pulse.dur, radius: SWEEP_RADIUS, color: i === 1 ? GOLD : CYAN, alpha: 0.85 * pulse.strength + 0.1 },
    { kind: "ring" as const, x: 0, z: 0, atSec: pulse.at + 0.06, durationSec: pulse.dur * 0.9, radius: SWEEP_RADIUS * 0.82, color: CYAN_PALE, alpha: 0.35 * pulse.strength }
  ]);
  return {
    marks: [
      { kind: "flash", x: 0, z: 0, atSec: 0, durationSec: 0.45, radius: 0.85, color: CYAN_PALE, alpha: 0.9 },
      { kind: "flash", x: 0, z: 0, atSec: 0.05, durationSec: 1.1, radius: SWEEP_RADIUS * 0.55, color: DEEP_CYAN, alpha: 0.14 },
      ...rings,
      ...finds
    ]
  };
};
