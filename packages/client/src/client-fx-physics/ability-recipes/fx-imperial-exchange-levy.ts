import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxMix, type FxDensity, type FxGroundMark, type FxRandom, type FxScript } from "../fx-script.js";

// Imperial Exchange Levy fired from the monument (imperialExchangeLevyFxQueue).
// The empire's tribute pouring into the treasury, scripted as one timeline:
//
//   1. a golden flash and a pillar of light shooting up from the monument;
//   2. a fountain of spinning gold coins and cut gem shards erupts, arcs
//      out, rains back down and rings off the ground in bouncing, sliding
//      heaps;
//   3. a second shower of coins tumbles in from above as the levy is
//      collected, while golden glints twinkle and drift in the air.

const ERUPT_SEC = 0.12;
const RAIN_SEC = 0.75;

const GOLD: Rgb = [1, 0.84, 0.34];
const GOLD_DEEP: Rgb = [0.95, 0.66, 0.16];
const COIN_BRIGHT: Rgb = [1, 0.92, 0.5];
const GOLD_PALE: Rgb = [1, 0.95, 0.72];
const WHITE: Rgb = [1, 1, 1];
const GEMS: readonly Rgb[] = [
  [0.25, 0.9, 0.55],
  [0.95, 0.22, 0.35],
  [0.3, 0.55, 1],
  [0.75, 0.4, 1]
];

const coin = (rand: FxRandom): Rgb => fxMix(COIN_BRIGHT, GOLD_DEEP, rand() * 0.6);

const emitLightPillar = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(28, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.1, 0.1),
      y: 0.15,
      z: fxBetween(rand, -0.1, 0.1),
      vx: fxBetween(rand, -0.15, 0.15),
      vy: fxBetween(rand, 4, 8),
      vz: fxBetween(rand, -0.15, 0.15),
      delay: i * 0.02,
      life: fxBetween(rand, 0.5, 0.9),
      size: fxBetween(rand, 0.2, 0.3),
      grow: 0.5,
      drag: 1.2,
      color: i % 3 === 0 ? WHITE : GOLD_PALE,
      colorEnd: GOLD_DEEP,
      alpha: 0.7,
      collides: false
    });
  }
  // A swelling golden glow at the base.
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: 0,
      y: 0.2,
      z: 0,
      vx: 0,
      vy: fxBetween(rand, 0.3, 0.7),
      vz: 0,
      delay: i * 0.05,
      life: 0.7,
      size: 0.32,
      grow: 2,
      drag: 2,
      color: GOLD_PALE,
      colorEnd: GOLD_DEEP,
      alpha: 0.55
    });
  }
};

const emitCoinFountain = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Coins: flat-ish bright chunks spinning fast, bouncing lively and sliding
  // a little before they settle.
  for (let i = 0, n = fxCount(46, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 0.4, 1.7);
    const launch = {
      x: fxBetween(rand, -0.08, 0.08),
      y: 0.2,
      z: fxBetween(rand, -0.08, 0.08),
      vx: Math.cos(theta) * outward,
      vy: fxBetween(rand, 3.6, 6.2),
      vz: Math.sin(theta) * outward,
      delay: ERUPT_SEC + fxBetween(rand, 0, 0.35),
      gravity: 9,
      drag: 0.35,
      restitution: fxBetween(rand, 0.45, 0.6),
      friction: 0.25,
      collides: true
    };
    sim.emit({
      ...launch,
      kind: "debris",
      life: fxBetween(rand, 2.6, 3.4),
      size: fxBetween(rand, 0.06, 0.085),
      spin: fxBetween(rand, 14, 24) * (rand() < 0.5 ? -1 : 1),
      color: coin(rand)
    });
    // Every third coin carries a glint: a spark with the coin's exact physics
    // rides the same arc and bounces, so the coin seems to catch the light.
    if (i % 3 === 0) {
      sim.emit({ ...launch, kind: "spark", life: fxBetween(rand, 1, 1.6), size: 0.04, grow: 0.5, color: WHITE, colorEnd: GOLD, alpha: 0.85 });
    }
  }
  // Gem shards: fewer, harder, more colourful, a little heavier.
  for (let i = 0, n = fxCount(16, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 0.6, 1.9);
    sim.emit({
      kind: "debris",
      x: 0,
      y: 0.2,
      z: 0,
      vx: Math.cos(theta) * outward,
      vy: fxBetween(rand, 3, 5),
      vz: Math.sin(theta) * outward,
      delay: ERUPT_SEC + fxBetween(rand, 0.02, 0.3),
      life: fxBetween(rand, 2.4, 3.2),
      size: fxBetween(rand, 0.06, 0.085),
      gravity: 9,
      drag: 0.3,
      restitution: fxBetween(rand, 0.3, 0.45),
      friction: 0.35,
      spin: fxBetween(rand, -18, 18),
      color: GEMS[i % GEMS.length]!,
      collides: true
    });
  }
};

const emitGlints = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Bright sparkles thrown up with the fountain; floaty, they hang and twinkle.
  for (let i = 0, n = fxCount(40, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const outward = fxBetween(rand, 0.5, 2.2);
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.25,
      z: 0,
      vx: Math.cos(theta) * outward,
      vy: fxBetween(rand, 2, 4.5),
      vz: Math.sin(theta) * outward,
      delay: ERUPT_SEC + fxBetween(rand, 0, 0.4),
      life: fxBetween(rand, 1, 1.8),
      size: fxBetween(rand, 0.04, 0.065),
      grow: 0.3,
      gravity: 2.4,
      drag: 1.6,
      restitution: 0.3,
      collides: true,
      color: GOLD_PALE,
      colorEnd: GOLD_DEEP
    });
  }
  // Late glints winking over the heap as the coins settle.
  for (let i = 0, n = fxCount(18, density); i < n; i += 1) {
    sim.emit({
      kind: "spark",
      x: fxBetween(rand, -1, 1),
      y: fxBetween(rand, 0.05, 0.3),
      z: fxBetween(rand, -1, 1),
      vx: 0,
      vy: fxBetween(rand, 0.1, 0.4),
      vz: 0,
      delay: fxBetween(rand, 1.2, 2.8),
      life: fxBetween(rand, 0.35, 0.6),
      size: fxBetween(rand, 0.05, 0.08),
      grow: 0.2,
      drag: 1,
      color: WHITE,
      colorEnd: GOLD,
      collides: false
    });
  }
};

const emitCoinRain = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // The levy coming in: coins dropping from overhead across the monument's
  // surroundings, each with a faint golden streak above it.
  for (let i = 0, n = fxCount(34, density); i < n; i += 1) {
    const r = Math.sqrt(rand()) * 1.3;
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const delay = RAIN_SEC + fxBetween(rand, 0, 0.9);
    const vy = fxBetween(rand, -2.5, -1);
    sim.emit({
      kind: "debris",
      x,
      y: fxBetween(rand, 3, 4.2),
      z,
      vx: fxBetween(rand, -0.3, 0.3),
      vy,
      vz: fxBetween(rand, -0.3, 0.3),
      delay,
      life: fxBetween(rand, 2.4, 3),
      size: fxBetween(rand, 0.045, 0.07),
      gravity: 9,
      drag: 0.3,
      restitution: fxBetween(rand, 0.45, 0.6),
      friction: 0.25,
      spin: fxBetween(rand, 12, 22) * (rand() < 0.5 ? -1 : 1),
      color: coin(rand),
      collides: true
    });
    if (i % 2 === 0) {
      sim.emit({
        kind: "spark",
        x,
        y: 3.6,
        z,
        vx: 0,
        vy: vy - 1,
        vz: 0,
        delay,
        life: 0.5,
        size: 0.05,
        grow: 0.4,
        gravity: 9,
        drag: 0.3,
        color: GOLD_PALE,
        colorEnd: GOLD_DEEP,
        alpha: 0.6,
        collides: false
      });
    }
  }
};

const emitGoldDust = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Warm shimmering haze kicked up around the base, lingering.
  for (let i = 0, n = fxCount(12, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 0.6, 1.4);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.2,
      y: 0.1,
      z: Math.sin(theta) * 0.2,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.2, 0.6),
      vz: Math.sin(theta) * speed,
      delay: ERUPT_SEC + i * 0.04,
      life: fxBetween(rand, 1.8, 2.6),
      size: fxBetween(rand, 0.2, 0.28),
      grow: 2.6,
      drag: 1.6,
      gravity: -0.1,
      color: [0.95, 0.82, 0.5],
      colorEnd: [0.85, 0.78, 0.62],
      alpha: 0.32,
      collides: false
    });
  }
};

const MARKS: readonly FxGroundMark[] = [
  { kind: "flash", x: 0, z: 0, atSec: 0, durationSec: 0.45, radius: 1.1, color: GOLD_PALE, alpha: 0.9 },
  { kind: "ring", x: 0, z: 0, atSec: ERUPT_SEC, durationSec: 0.9, radius: 2.2, color: GOLD, alpha: 0.85 },
  { kind: "ring", x: 0, z: 0, atSec: RAIN_SEC + 0.3, durationSec: 1.2, radius: 1.6, color: GOLD_DEEP, alpha: 0.5 },
  { kind: "flash", x: 0, z: 0, atSec: RAIN_SEC, durationSec: 1.8, radius: 1.4, color: GOLD, alpha: 0.35 }
];

export const IMPERIAL_EXCHANGE_LEVY_FX: FxScript = (sim, rand, density) => {
  emitLightPillar(sim, rand, density);
  emitCoinFountain(sim, rand, density);
  emitGlints(sim, rand, density);
  emitCoinRain(sim, rand, density);
  emitGoldDust(sim, rand, density);
  return { marks: MARKS };
};
