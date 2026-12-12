import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxRandom, type FxScript } from "../fx-script.js";

// Aether Purge / Aether Lance cast (aetherLanceFxQueue). The purge neutralises
// an enemy tile, so the cast reads as a strike from above:
//
//   1. charge: cyan motes are drawn in from around the tile and spiral up into
//      a point of light above it;
//   2. the lance: a white-hot spear of aether drives straight down and slams
//      into the tile, timed to the bespoke beam in client-map-3d-aether-purge-fx
//      (its CHARGE_END_MS);
//   3. impact: crystalline shards are blasted out and tumble, bounce and skid
//      to rest, cyan sparks ricochet, shockwave rings race outward;
//   4. aftermath: a cold aether frost-mist rolls out along the ground and a
//      few embers drift upward while the beam's afterglow fades.

const IMPACT_SEC = 0.72;
const LANCE_TOP = 6;
const LANCE_SPEED = 42;

const WHITE: Rgb = [1, 1, 1];
const CORE: Rgb = fxHex("#f3fdff");
const CYAN: Rgb = fxHex("#2fb8ff");
const CYAN_DEEP: Rgb = fxHex("#1f6dff");
const ICE: Rgb = fxHex("#9fe8ff");
const CRYSTAL: Rgb = fxHex("#a8ecff");
const CRYSTAL_DARK: Rgb = fxHex("#4a9fd8");
const GOLD: Rgb = fxHex("#f6d27a");
const MIST: Rgb = fxHex("#cdf3ff");
const MIST_END: Rgb = fxHex("#7fb6cc");

const emitCharge = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Motes drawn in from a ring around the tile toward the gathering point above it.
  const gatherY = 1.4;
  for (let i = 0, n = fxCount(30, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const radius = fxBetween(rand, 0.9, 1.5);
    const x = Math.cos(theta) * radius;
    const z = Math.sin(theta) * radius;
    const y = fxBetween(rand, 0.05, 0.4);
    const delay = fxBetween(rand, 0, 0.32);
    const life = IMPACT_SEC - delay - 0.04;
    // Aim at the gathering point with a sideways twist so the motes swirl in.
    const twist = 0.55;
    const dx = -x - z * twist;
    const dz = -z + x * twist;
    sim.emit({
      kind: "spark",
      x,
      y,
      z,
      vx: dx / life,
      vy: (gatherY - y) / life,
      vz: dz / life,
      delay,
      life,
      size: fxBetween(rand, 0.07, 0.11),
      grow: 0.6,
      color: i % 5 === 0 ? GOLD : ICE,
      colorEnd: CYAN,
      collides: false
    });
  }
  // The gathering point: a swelling cyan glow above the tile.
  for (let i = 0, n = fxCount(4, density); i < n; i += 1) {
    sim.emit({ kind: "fire", x: 0, y: gatherY, z: 0, vx: 0, vy: 0, vz: 0, delay: 0.25 + i * 0.08, life: IMPACT_SEC - 0.2 - i * 0.08 + 0.08, size: 0.12, grow: 3, color: CYAN, colorEnd: CORE, alpha: 0.7, collides: false });
  }
};

const emitLance = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // The spear: a stack of glows falling together at lance speed, each vanishing as it hits the ground.
  const segments = fxCount(28, density);
  const spacing = 0.14;
  const travel = LANCE_TOP / LANCE_SPEED;
  for (let i = 0; i < segments; i += 1) {
    const height = LANCE_TOP + i * spacing;
    const life = height / LANCE_SPEED;
    sim.emit({
      kind: "fire",
      x: 0,
      y: height,
      z: 0,
      vx: 0,
      vy: -LANCE_SPEED,
      vz: 0,
      delay: IMPACT_SEC - travel,
      life,
      size: i === 0 ? 0.36 : 0.26 - (0.12 * i) / segments,
      color: i < 3 ? WHITE : i < 8 ? CORE : ICE,
      colorEnd: CYAN_DEEP,
      alpha: 0.95,
      collides: false
    });
  }
  // The burnt-in column of light the lance leaves for a heartbeat after it lands.
  for (let i = 0, n = fxCount(16, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.02, 0.02),
      y: 0.15 + i * 0.2,
      z: fxBetween(rand, -0.02, 0.02),
      vx: 0,
      vy: 0.2,
      vz: 0,
      delay: IMPACT_SEC,
      life: 0.5 - i * 0.015,
      size: 0.24,
      grow: 0.3,
      color: CORE,
      colorEnd: CYAN_DEEP,
      alpha: 0.85,
      collides: false
    });
  }
};

const emitImpact = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Flash of aether at the point of impact.
  for (let i = 0, n = fxCount(6, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.06, 0.06),
      y: 0.15,
      z: fxBetween(rand, -0.06, 0.06),
      vx: fxBetween(rand, -0.6, 0.6),
      vy: fxBetween(rand, 0.3, 1.1),
      vz: fxBetween(rand, -0.6, 0.6),
      delay: IMPACT_SEC + i * 0.02,
      life: fxBetween(rand, 0.4, 0.65),
      size: fxBetween(rand, 0.26, 0.38),
      grow: 2.2,
      drag: 3,
      gravity: -0.6,
      color: i === 0 ? WHITE : ICE,
      colorEnd: CYAN_DEEP,
      alpha: 0.7
    });
  }
  // Crystal shards: thrown low and wide, tumbling, bouncing and skidding to rest.
  for (let i = 0, n = fxCount(22, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 1.4, 3.2);
    sim.emit({
      kind: "debris",
      x: Math.cos(theta) * 0.08,
      y: 0.1,
      z: Math.sin(theta) * 0.08,
      vx: Math.cos(theta) * outward,
      vy: fxBetween(rand, 1.8, 3.8),
      vz: Math.sin(theta) * outward,
      delay: IMPACT_SEC,
      life: fxBetween(rand, 2, 2.9),
      size: fxBetween(rand, 0.08, 0.13),
      gravity: 9,
      drag: 0.3,
      restitution: fxBetween(rand, 0.35, 0.5),
      friction: 0.3,
      spin: fxBetween(rand, -18, 18),
      color: fxMix(CRYSTAL, CRYSTAL_DARK, rand()),
      collides: true
    });
  }
  // Sparks: fast cyan streaks that ricochet off the ground.
  for (let i = 0, n = fxCount(30, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 2.8, 5.6);
    const up = fxBetween(rand, 0.25, 0.9);
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.08,
      z: 0,
      vx: Math.cos(theta) * speed * (1 - up * 0.5),
      vy: speed * up,
      vz: Math.sin(theta) * speed * (1 - up * 0.5),
      delay: IMPACT_SEC,
      life: fxBetween(rand, 0.5, 1),
      size: fxBetween(rand, 0.055, 0.085),
      grow: 0.4,
      gravity: 7,
      drag: 1.2,
      restitution: 0.35,
      friction: 0.4,
      collides: true,
      color: i % 6 === 0 ? GOLD : ICE,
      colorEnd: CYAN
    });
  }
};

const emitAftermath = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Frost mist: rolls outward along the ground, swelling and lingering.
  for (let i = 0, n = fxCount(12, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2 + fxBetween(rand, -0.25, 0.25);
    const speed = fxBetween(rand, 0.9, 1.6);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.15,
      y: 0.12,
      z: Math.sin(theta) * 0.15,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.05, 0.25),
      vz: Math.sin(theta) * speed,
      delay: IMPACT_SEC + 0.04 + i * 0.015,
      life: fxBetween(rand, 2, 2.8),
      size: fxBetween(rand, 0.2, 0.28),
      grow: 3,
      drag: 1.4,
      color: MIST,
      colorEnd: MIST_END,
      alpha: 0.55
    });
  }
  // Embers of aether drifting up out of the purged tile.
  for (let i = 0, n = fxCount(14, density); i < n; i += 1) {
    sim.emit({
      kind: "spark",
      x: fxBetween(rand, -0.45, 0.45),
      y: 0.1,
      z: fxBetween(rand, -0.45, 0.45),
      vx: fxBetween(rand, -0.15, 0.15),
      vy: fxBetween(rand, 0.4, 0.9),
      vz: fxBetween(rand, -0.15, 0.15),
      delay: IMPACT_SEC + 0.35 + fxBetween(rand, 0, 1.1),
      life: fxBetween(rand, 1, 1.6),
      size: fxBetween(rand, 0.04, 0.06),
      grow: 0.5,
      gravity: -0.3,
      drag: 0.6,
      color: ICE,
      colorEnd: CYAN_DEEP,
      collides: false
    });
  }
};

export const AETHER_LANCE_FX: FxScript = (sim, rand, density) => {
  emitCharge(sim, rand, density);
  emitLance(sim, rand, density);
  emitImpact(sim, rand, density);
  emitAftermath(sim, rand, density);
  return {
    marks: [
      { kind: "flash", x: 0, z: 0, atSec: 0.1, durationSec: IMPACT_SEC - 0.1, radius: 0.55, color: CYAN_DEEP, alpha: 0.35 },
      { kind: "flash", x: 0, z: 0, atSec: IMPACT_SEC, durationSec: 0.35, radius: 0.9, color: ICE, alpha: 0.95 },
      { kind: "ring", x: 0, z: 0, atSec: IMPACT_SEC, durationSec: 0.55, radius: 1.8, color: CYAN, alpha: 0.95 },
      { kind: "ring", x: 0, z: 0, atSec: IMPACT_SEC + 0.1, durationSec: 0.9, radius: 2.8, color: CYAN_DEEP }
    ]
  };
};
