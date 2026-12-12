import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxRandom, type FxScript } from "../fx-script.js";

// Reveal Empire cast (revealEmpireFxQueue): the Augury Office tears the veil
// off a rival House's territory. Physics recipe:
//
//   1. gathering: violet motes are drawn in from a wide circle and converge
//      on the target in a tightening spiral;
//   2. the veil breaks: a white-violet detonation, a ground eye opens (an
//      almond of light with a gold iris and a dark pupil) and stares for a
//      moment before closing;
//   3. glittering crystal shards fountain high, tumble, fall back and skitter
//      to rest, while a cloud of glitter drifts down slowly on air drag;
//   4. a twisting wisp column rises from the spot and thins out.
//
// Violet carries "seeing into a rival"; gold accents tie it to the existing
// reveal layer (client-map-3d-reveal-empire-fx/).

const VIOLET = fxHex("#8a2cff");
const VIOLET_PALE = fxHex("#c79bff");
const VIOLET_DEEP = fxHex("#4a12a0");
const MAGENTA = fxHex("#c33cff");
const GOLD = fxHex("#ff9f1a");
const GOLD_PALE = fxHex("#ffd36b");
const PUPIL = fxHex("#1c0b33");
const WISP = fxHex("#8a6bc9");
const WISP_END = fxHex("#cdbde8");
const SHARD_TINTS: readonly Rgb[] = [fxHex("#c9a7ff"), fxHex("#9b6dea"), fxHex("#efe2ff"), fxHex("#7c4fd6")];

/** Seconds of gathering before the veil breaks. */
const BURST_AT = 0.42;
/** The eye: half-length and half-height (tiles) of the almond, and how long it stays open. */
const EYE_HALF_LENGTH = 1.4;
const EYE_HALF_HEIGHT = 0.6;
const EYE_OPEN_SEC = 1.1;
/** The eye opens once the burst glow has died down enough to see it. */
const EYE_AT = BURST_AT + 0.22;

const emitGathering = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(44, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const r = fxBetween(rand, 1.6, 2.6);
    const start = fxBetween(rand, 0, 0.12);
    const travel = BURST_AT - start;
    const y = fxBetween(rand, 0.2, 1.1);
    // Aim at the centre with a sideways swirl; drag-free so the mote lands on time.
    const swirl = fxBetween(rand, 0.8, 1.6);
    const vx = (-Math.cos(theta) * r) / travel - Math.sin(theta) * swirl;
    const vz = (-Math.sin(theta) * r) / travel + Math.cos(theta) * swirl;
    sim.emit({
      kind: "spark",
      x: Math.cos(theta) * r,
      y,
      z: Math.sin(theta) * r,
      vx,
      vy: (0.2 - y) / travel,
      vz,
      delay: start,
      life: travel,
      size: fxBetween(rand, 0.09, 0.13),
      grow: 1.2,
      color: MAGENTA,
      colorEnd: VIOLET,
      alpha: 0.75
    });
  }
};

/** Violet veil puffs drawn inward with the motes (alpha-blended, so the colour holds on green ground). */
const emitVeil = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(8, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2 + fxBetween(rand, -0.3, 0.3);
    const r = fxBetween(rand, 0.7, 1);
    const start = fxBetween(rand, 0, 0.1);
    const travel = BURST_AT - start;
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * r,
      y: 0.1,
      z: Math.sin(theta) * r,
      vx: (-Math.cos(theta) * r * 0.85) / travel,
      vy: 0,
      vz: (-Math.sin(theta) * r * 0.85) / travel,
      delay: start,
      life: travel + 0.1,
      size: fxBetween(rand, 0.24, 0.3),
      grow: 0.7,
      color: VIOLET_DEEP,
      colorEnd: VIOLET,
      alpha: 0.55
    });
  }
};

const emitBurstCore = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(7, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.08, 0.08),
      y: 0.18,
      z: fxBetween(rand, -0.08, 0.08),
      vx: fxBetween(rand, -0.4, 0.4),
      vy: fxBetween(rand, 0.8, 1.8),
      vz: fxBetween(rand, -0.4, 0.4),
      delay: BURST_AT + i * 0.025,
      life: fxBetween(rand, 0.4, 0.6),
      size: fxBetween(rand, 0.24, 0.32),
      grow: 2.1,
      drag: 2.8,
      gravity: -0.6,
      color: i === 0 ? [1, 1, 1] : fxMix(VIOLET_PALE, VIOLET, 0.4),
      colorEnd: VIOLET_DEEP,
      alpha: i === 0 ? 0.7 : 0.5
    });
  }
};

/** Point on the almond outline: the upper and lower lids are sine arcs meeting at the corners. */
const almond = (t: number): { readonly x: number; readonly z: number } => {
  // t in [0, 2): 0..1 upper lid left→right, 1..2 lower lid right→left.
  const upper = t < 1;
  const u = upper ? t : t - 1;
  const x = upper ? -EYE_HALF_LENGTH + 2 * EYE_HALF_LENGTH * u : EYE_HALF_LENGTH - 2 * EYE_HALF_LENGTH * u;
  const z = Math.sin(u * Math.PI) * EYE_HALF_HEIGHT * (upper ? -1 : 1);
  return { x, z };
};

const emitEye = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  const open = EYE_AT;
  // Lids: glow beads that trace the almond and drift shut toward the centre line.
  for (let i = 0, n = fxCount(40, density); i < n; i += 1) {
    const t = (i / n) * 2;
    const p = almond(t);
    sim.emit({
      kind: "spark",
      x: p.x,
      y: 0.06,
      z: p.z,
      vx: 0,
      vy: 0,
      // Lids close at the end: each bead drifts toward the eye's midline.
      vz: (-p.z / EYE_OPEN_SEC) * 0.55,
      delay: open + Math.abs(p.x) * 0.06,
      life: EYE_OPEN_SEC,
      size: fxBetween(rand, 0.09, 0.12),
      grow: 0.8,
      color: fxMix(VIOLET_PALE, MAGENTA, 0.5),
      colorEnd: VIOLET,
      alpha: 0.7
    });
  }
  // Iris: a gold ring of glow that spins a quarter-turn while the eye is open.
  for (let i = 0, n = fxCount(16, density); i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const r = 0.38;
    sim.emit({
      kind: "spark",
      x: Math.cos(a) * r,
      y: 0.07,
      z: Math.sin(a) * r,
      vx: -Math.sin(a) * 0.5,
      vy: 0,
      vz: Math.cos(a) * 0.5,
      delay: open + 0.05,
      life: EYE_OPEN_SEC * 0.9,
      size: 0.11,
      grow: 0.7,
      color: GOLD_PALE,
      colorEnd: GOLD,
      alpha: 0.95
    });
  }
  // Socket: a violet veil under the eye (alpha-blended, so it stays violet on green ground).
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    const x = ((i / Math.max(1, n - 1)) * 2 - 1) * EYE_HALF_LENGTH * 0.55;
    sim.emit({ kind: "smoke", x, y: 0.04, z: 0, vx: 0, vy: 0, vz: 0, delay: open, life: EYE_OPEN_SEC, size: 0.42, grow: 0.8, color: VIOLET_DEEP, colorEnd: VIOLET, alpha: 0.6 });
  }
  // Pupil: a dark alpha disc in the middle of the iris (alpha-blended, so it reads over the glow).
  sim.emit({ kind: "smoke", x: 0, y: 0.09, z: 0, vx: 0, vy: 0, vz: 0, delay: open + 0.08, life: EYE_OPEN_SEC * 0.85, size: 0.22, grow: 0.6, color: PUPIL, alpha: 0.9 });
};

const emitShards = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Crystal shards: lit tumbling chunks thrown high that fall, bounce and skitter.
  for (let i = 0, n = fxCount(26, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const out = fxBetween(rand, 0.5, 1.6);
    sim.emit({
      kind: "debris",
      x: fxBetween(rand, -0.08, 0.08),
      y: 0.15,
      z: fxBetween(rand, -0.08, 0.08),
      vx: Math.cos(theta) * out,
      vy: fxBetween(rand, 5, 7.5),
      vz: Math.sin(theta) * out,
      delay: BURST_AT + fxBetween(rand, 0, 0.06),
      life: fxBetween(rand, 2.6, 3.4),
      size: fxBetween(rand, 0.06, 0.1),
      gravity: 8.5,
      drag: 0.35,
      restitution: fxBetween(rand, 0.35, 0.5),
      friction: 0.3,
      spin: fxBetween(rand, -18, 18),
      color: SHARD_TINTS[i % SHARD_TINTS.length]!,
      collides: true
    });
  }
  // Glitter: a high fountain that air drag turns into a slow, drifting fall.
  for (let i = 0, n = fxCount(80, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const out = fxBetween(rand, 0.6, 2.6);
    const gold = rand() < 0.15;
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.2,
      z: 0,
      vx: Math.cos(theta) * out,
      vy: fxBetween(rand, 6, 10),
      vz: Math.sin(theta) * out,
      delay: BURST_AT + fxBetween(rand, 0, 0.15),
      life: fxBetween(rand, 2.2, 3.4),
      size: fxBetween(rand, 0.08, 0.12),
      grow: 0.55,
      gravity: 3.2,
      drag: 1.7,
      restitution: 0.3,
      friction: 0.5,
      collides: true,
      color: gold ? GOLD_PALE : fxMix(VIOLET_PALE, MAGENTA, rand() * 0.6),
      colorEnd: gold ? GOLD : VIOLET,
      alpha: 0.85
    });
  }
  // Ground splash: fast low sparks racing out with the shockwave, hopping as they go.
  for (let i = 0, n = fxCount(28, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 3, 5.5);
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.08,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.8, 2),
      vz: Math.sin(theta) * speed,
      delay: BURST_AT,
      life: fxBetween(rand, 0.5, 0.8),
      size: fxBetween(rand, 0.06, 0.09),
      grow: 0.4,
      gravity: 8,
      drag: 1.6,
      restitution: 0.35,
      friction: 0.35,
      collides: true,
      color: VIOLET_PALE,
      colorEnd: VIOLET
    });
  }
};

const emitWispColumn = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Glowing wisps spiral up out of the spot.
  for (let i = 0, n = fxCount(22, density); i < n; i += 1) {
    const a = i * 0.9 + fxBetween(rand, -0.3, 0.3);
    const r = fxBetween(rand, 0.08, 0.22);
    sim.emit({
      kind: "fire",
      x: Math.cos(a) * r,
      y: 0.2,
      z: Math.sin(a) * r,
      vx: -Math.sin(a) * 0.7,
      vy: fxBetween(rand, 1.8, 3),
      vz: Math.cos(a) * 0.7,
      delay: BURST_AT + 0.25 + i * 0.07,
      life: fxBetween(rand, 1.3, 1.9),
      size: fxBetween(rand, 0.12, 0.18),
      grow: 1.6,
      drag: 0.9,
      gravity: -0.4,
      color: fxMix(MAGENTA, VIOLET_PALE, rand() * 0.5),
      colorEnd: VIOLET_DEEP,
      alpha: 0.55
    });
  }
  // Soft violet haze that rises behind the wisps and spreads.
  for (let i = 0, n = fxCount(12, density); i < n; i += 1) {
    sim.emit({
      kind: "smoke",
      x: fxBetween(rand, -0.15, 0.15),
      y: 0.2,
      z: fxBetween(rand, -0.15, 0.15),
      vx: fxBetween(rand, -0.2, 0.2),
      vy: fxBetween(rand, 0.6, 1.1),
      vz: fxBetween(rand, -0.2, 0.2),
      delay: BURST_AT + 0.15 + i * 0.09,
      life: fxBetween(rand, 2.2, 3),
      size: fxBetween(rand, 0.22, 0.3),
      grow: 3,
      drag: 1,
      gravity: -0.2,
      color: WISP,
      colorEnd: WISP_END,
      alpha: 0.5
    });
  }
};

export const REVEAL_EMPIRE_FX: FxScript = (sim, rand, density) => {
  emitGathering(sim, rand, density);
  emitVeil(sim, rand, density);
  emitBurstCore(sim, rand, density);
  emitEye(sim, rand, density);
  emitShards(sim, rand, density);
  emitWispColumn(sim, rand, density);
  return {
    marks: [
      { kind: "flash", x: 0, z: 0, atSec: BURST_AT, durationSec: 0.28, radius: 1.1, color: VIOLET_PALE, alpha: 0.8 },
      { kind: "ring", x: 0, z: 0, atSec: BURST_AT + 0.02, durationSec: 0.75, radius: 2.8, color: MAGENTA, alpha: 0.95 },
      { kind: "ring", x: 0, z: 0, atSec: BURST_AT + 0.14, durationSec: 0.95, radius: 3.6, color: GOLD, alpha: 0.45 },
      { kind: "flash", x: 0, z: 0, atSec: EYE_AT, durationSec: EYE_OPEN_SEC, radius: EYE_HALF_LENGTH * 0.75, color: VIOLET_DEEP, alpha: 0.4 }
    ]
  };
};
