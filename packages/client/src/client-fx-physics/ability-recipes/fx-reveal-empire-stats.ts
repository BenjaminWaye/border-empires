import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxRandom, type FxScript } from "../fx-script.js";

// Reveal Empire Stats cast (revealEmpireStatsFxQueue): an Aether Tower shot
// that reads a rival House's ledger. A lighter, quicker sibling of Reveal
// Empire (fx-reveal-empire.ts), in blue-violet. Physics recipe:
//
//   1. a sharp read-pulse: a small blue-white flash, a ring, and a violet
//      veil puff under the target;
//   2. scan bands: three rings of motes lift off the ground one after another
//      and widen as they rise, like lines of a dossier being read;
//   3. data motes fountain up, then air drag turns their fall into a slow
//      flutter, glinting between cyan, blue-violet and the odd gold figure;
//   4. a few small crystal chips hop out, bounce and settle.
//
// Cyan and gold glints match the existing stats layer
// (client-map-3d-reveal-empire-stats-fx/).

const BLUE_VIOLET = fxHex("#5a5cff");
const BLUE_PALE = fxHex("#b4bfff");
const INDIGO = fxHex("#2e2ba8");
/** Azure rather than true cyan: additive cyan turns mint-green over grass. */
const CYAN = fxHex("#4f9dff");
const GOLD = fxHex("#ffb52e");
const GOLD_PALE = fxHex("#ffdc7a");
const CHIP_TINTS: readonly Rgb[] = [fxHex("#a9b6ff"), fxHex("#7480e8"), fxHex("#dfe6ff"), fxHex("#8fd8ff")];

/** Seconds until the read-pulse fires. */
const PULSE_AT = 0.1;
const BAND_DELAYS: readonly number[] = [0.14, 0.34, 0.54];
const BAND_RADIUS = 0.6;

const emitPulse = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Bright core: a couple of quick additive blobs.
  for (let i = 0, n = fxCount(4, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: 0,
      y: 0.15,
      z: 0,
      vx: 0,
      vy: fxBetween(rand, 0.6, 1.2),
      vz: 0,
      delay: PULSE_AT + i * 0.03,
      life: fxBetween(rand, 0.35, 0.5),
      size: fxBetween(rand, 0.22, 0.3),
      grow: 1.9,
      drag: 3,
      color: i === 0 ? [1, 1, 1] : fxMix(BLUE_PALE, CYAN, 0.3),
      colorEnd: BLUE_VIOLET,
      alpha: 0.6
    });
  }
  // Veil: alpha-blended indigo puffs so the blue-violet holds its colour on grass.
  for (let i = 0, n = fxCount(6, density); i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    sim.emit({
      kind: "smoke",
      x: Math.cos(a) * 0.2,
      y: 0.08,
      z: Math.sin(a) * 0.2,
      vx: Math.cos(a) * 0.35,
      vy: fxBetween(rand, 0.15, 0.4),
      vz: Math.sin(a) * 0.35,
      delay: PULSE_AT + 0.02,
      life: fxBetween(rand, 1.1, 1.5),
      size: fxBetween(rand, 0.22, 0.28),
      grow: 2.2,
      drag: 1.4,
      color: INDIGO,
      colorEnd: fxMix(BLUE_VIOLET, BLUE_PALE, 0.5),
      alpha: 0.6
    });
  }
};

const emitScanBands = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (const [band, delay] of BAND_DELAYS.entries()) {
    const n = fxCount(18, density);
    const spin = band % 2 === 0 ? 0.6 : -0.6;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const tint = band === 1 ? CYAN : BLUE_PALE;
      sim.emit({
        kind: "spark",
        x: Math.cos(a) * BAND_RADIUS,
        y: 0.08,
        z: Math.sin(a) * BAND_RADIUS,
        // Widen and twist slightly as the band lifts.
        vx: Math.cos(a) * 0.45 - Math.sin(a) * spin,
        vy: 1.5 + band * 0.15,
        vz: Math.sin(a) * 0.45 + Math.cos(a) * spin,
        delay: PULSE_AT + delay,
        life: fxBetween(rand, 0.85, 1),
        size: 0.1,
        grow: 0.6,
        drag: 0.6,
        color: tint,
        colorEnd: BLUE_VIOLET,
        alpha: 0.9
      });
    }
  }
};

const emitDataMotes = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(80, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const out = fxBetween(rand, 0.4, 2);
    const pick = rand();
    const color = pick < 0.12 ? GOLD_PALE : pick < 0.5 ? CYAN : BLUE_PALE;
    const colorEnd = pick < 0.12 ? GOLD : BLUE_VIOLET;
    sim.emit({
      kind: "spark",
      x: fxBetween(rand, -0.1, 0.1),
      y: 0.15,
      z: fxBetween(rand, -0.1, 0.1),
      vx: Math.cos(theta) * out,
      vy: fxBetween(rand, 4.5, 7.5),
      vz: Math.sin(theta) * out,
      delay: PULSE_AT + fxBetween(rand, 0, 0.35),
      life: fxBetween(rand, 1.8, 2.8),
      size: fxBetween(rand, 0.065, 0.1),
      grow: 0.5,
      // Strong drag and light gravity: a slow terminal fall that reads as fluttering.
      gravity: 2.6,
      drag: 2.1,
      restitution: 0.25,
      friction: 0.5,
      collides: true,
      color,
      colorEnd,
      alpha: 0.85
    });
  }
};

const emitChips = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(14, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const out = fxBetween(rand, 0.5, 1.4);
    sim.emit({
      kind: "debris",
      x: fxBetween(rand, -0.06, 0.06),
      y: 0.1,
      z: fxBetween(rand, -0.06, 0.06),
      vx: Math.cos(theta) * out,
      vy: fxBetween(rand, 3, 4.8),
      vz: Math.sin(theta) * out,
      delay: PULSE_AT,
      life: fxBetween(rand, 1.8, 2.4),
      size: fxBetween(rand, 0.055, 0.08),
      gravity: 9,
      drag: 0.3,
      restitution: fxBetween(rand, 0.35, 0.5),
      friction: 0.3,
      spin: fxBetween(rand, -16, 16),
      color: CHIP_TINTS[i % CHIP_TINTS.length]!,
      collides: true
    });
  }
  // Low skittering glints racing out with the ring.
  for (let i = 0, n = fxCount(18, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 2.2, 3.8);
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.06,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.6, 1.6),
      vz: Math.sin(theta) * speed,
      delay: PULSE_AT,
      life: fxBetween(rand, 0.4, 0.65),
      size: fxBetween(rand, 0.055, 0.08),
      grow: 0.4,
      gravity: 8,
      drag: 1.6,
      restitution: 0.35,
      friction: 0.35,
      collides: true,
      color: BLUE_PALE,
      colorEnd: CYAN
    });
  }
};

export const REVEAL_EMPIRE_STATS_FX: FxScript = (sim, rand, density) => {
  emitPulse(sim, rand, density);
  emitScanBands(sim, rand, density);
  emitDataMotes(sim, rand, density);
  emitChips(sim, rand, density);
  return {
    marks: [
      { kind: "flash", x: 0, z: 0, atSec: PULSE_AT, durationSec: 0.25, radius: 0.75, color: BLUE_PALE, alpha: 0.85 },
      { kind: "ring", x: 0, z: 0, atSec: PULSE_AT + 0.02, durationSec: 0.6, radius: 2.1, color: BLUE_VIOLET, alpha: 0.95 },
      { kind: "ring", x: 0, z: 0, atSec: PULSE_AT + 0.16, durationSec: 0.7, radius: 2.6, color: BLUE_PALE, alpha: 0.45 }
    ]
  };
};
